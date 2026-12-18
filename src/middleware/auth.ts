import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, count, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  gyms,
  permissions,
  rolePermissions,
  roles,
  userAvatars,
  userSessions,
  users,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  createSignedSessionToken,
  extractRequestIp,
  isSameOriginOrXhr,
  verifySignedSessionToken,
} from '../lib/security.ts';
import type { AuthUser, NotificationPrefs, UserRoleKey } from '../types/auth.ts';

export const SESSION_COOKIE_NAME = 'gm_session';
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
const REMEMBER_ME_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthRequest extends Request {
  authUser?: AuthUser;
  sessionId?: string;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export async function loadAuthUserById(userId: number): Promise<AuthUser | null> {
  const rows = await db
    .select({
      user: users,
      role: roles,
      gym: gyms,
      avatarId: userAvatars.id,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(gyms, eq(users.gymId, gyms.id))
    .leftJoin(userAvatars, eq(users.id, userAvatars.userId))
    .where(eq(users.id, userId))
    .limit(1);

  if (rows.length === 0) return null;
  const { user, role, gym, avatarId } = rows[0];
  if (!user.isActive) return null;

  const permRows = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, role.id));

  let notificationPrefs: NotificationPrefs = {
    emailAlerts: true,
    expiryReminders: true,
    bookingAlerts: true,
    systemUpdates: true,
  };
  if (user.notificationPrefs) {
    try {
      notificationPrefs = { ...notificationPrefs, ...JSON.parse(user.notificationPrefs) };
    } catch {
      // keep defaults
    }
  }

  let branchesCount = user.gymId ? 1 : 0;
  if (role.key === 'gym_owner') {
    const [bRow] = await db
      .select({ total: count() })
      .from(gyms)
      .where(
        user.gymId
          ? or(eq(gyms.ownerUserId, user.id), eq(gyms.id, user.gymId))
          : eq(gyms.ownerUserId, user.id),
      );
    branchesCount = Math.max(Number(bRow?.total || 0), user.gymId ? 1 : 0);
  }

  return {
    id: user.id,
    uid: user.uid,
    roleId: user.roleId,
    roleKey: role.key as UserRoleKey,
    roleNameAr: role.nameAr,
    roleNameEn: role.nameEn,
    gymId: user.gymId ?? null,
    gymName: gym?.name ?? null,
    gymStatus: gym?.status ?? null,
    gymCity: gym?.city ?? null,
    gymAddress: gym?.address ?? null,
    gymPhone: gym?.phone ?? null,
    gymEmail: gym?.email ?? null,
    gymLogoUrl: gym?.logoUrl ?? null,
    gymInviteCode: gym?.inviteCode ?? null,
    branchesCount,
    fullName: user.fullName,
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl || (avatarId ? `/api/account/avatar/${user.id}` : null),
    hasUploadedAvatar: Boolean(avatarId),
    preferredLang: user.preferredLang === 'en' ? 'en' : 'ar',
    themePreference: user.themePreference === 'light' ? 'light' : 'dark',
    notificationPrefs,
    isDemo: user.isDemo,
    createdAt: user.createdAt ? user.createdAt.toISOString() : null,
    permissions: permRows.map((p) => p.key),
  };
}

export async function createUserSessionCookie(
  req: Request,
  res: Response,
  userId: number,
  tokenVersion: number,
  rememberMe = false,
): Promise<{ sessionId: string; token: string; expiresAt: Date }> {
  const sessionId = crypto.randomUUID();
  const ttl = rememberMe ? REMEMBER_ME_DURATION_MS : SESSION_DURATION_MS;
  const expiresAt = new Date(Date.now() + ttl);

  await db.insert(userSessions).values({
    id: sessionId,
    userId,
    tokenVersion,
    userAgent: (req.headers['user-agent'] || '').slice(0, 250),
    ipAddress: extractRequestIp(req),
    rememberMe,
    expiresAt,
  });

  const signed = createSignedSessionToken({
    sid: sessionId,
    uid: userId,
    tv: tokenVersion,
    exp: expiresAt.getTime(),
  });

  const maxAgeSec = Math.floor(ttl / 1000);
  const cookieAttrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(signed)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    `Max-Age=${maxAgeSec}`,
  ];
  res.setHeader('Set-Cookie', cookieAttrs.join('; '));

  return { sessionId, token: signed, expiresAt };
}

export function clearUserSessionCookie(res: Response): void {
  const cookieAttrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', cookieAttrs.join('; '));
}

export async function resolveAuthFromRequest(
  req: AuthRequest,
): Promise<{ user: AuthUser | null; sessionId?: string; usedCookie: boolean }> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) {
      // 1) Check if it's our signed session token
      const verifiedSession = verifySignedSessionToken(bearer);
      if (verifiedSession) {
        const [sessionRow] = await db
          .select()
          .from(userSessions)
          .where(
            and(
              eq(userSessions.id, verifiedSession.sid),
              eq(userSessions.userId, verifiedSession.uid),
              isNull(userSessions.revokedAt),
              gt(userSessions.expiresAt, new Date()),
            ),
          )
          .limit(1);

        if (sessionRow && sessionRow.tokenVersion === verifiedSession.tv) {
          const authUser = await loadAuthUserById(verifiedSession.uid);
          if (authUser) {
            return { user: authUser, sessionId: sessionRow.id, usedCookie: false };
          }
        }
      }

      // 2) Otherwise verify as Firebase ID Token
      try {
        const decoded = await adminAuth.verifyIdToken(bearer);
        const [byUid] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.uid, decoded.uid))
          .limit(1);

        if (byUid) {
          const authUser = await loadAuthUserById(byUid.id);
          return { user: authUser, usedCookie: false };
        }
        if (decoded.email) {
          const [byEmail] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, decoded.email.toLowerCase()))
            .limit(1);
          if (byEmail) {
            await db
              .update(users)
              .set({ uid: decoded.uid, emailVerified: Boolean(decoded.email_verified) })
              .where(eq(users.id, byEmail.id));
            const authUser = await loadAuthUserById(byEmail.id);
            return { user: authUser, usedCookie: false };
          }
        }
      } catch {
        // invalid bearer token
      }
    }
  }

  // 3) Check HttpOnly session cookie
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verifiedSession = verifySignedSessionToken(cookieToken);
    if (verifiedSession) {
      const [sessionRow] = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.id, verifiedSession.sid),
            eq(userSessions.userId, verifiedSession.uid),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (sessionRow) {
        const [userRow] = await db
          .select({ tokenVersion: users.tokenVersion })
          .from(users)
          .where(eq(users.id, verifiedSession.uid))
          .limit(1);

        if (userRow && userRow.tokenVersion === verifiedSession.tv && userRow.tokenVersion === sessionRow.tokenVersion) {
          const authUser = await loadAuthUserById(verifiedSession.uid);
          if (authUser) {
            return { user: authUser, sessionId: sessionRow.id, usedCookie: true };
          }
        }
      }
    }
  }

  return { user: null, usedCookie: false };
}

export const attachOptionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { user, sessionId } = await resolveAuthFromRequest(req);
    if (user) {
      req.authUser = user;
      req.sessionId = sessionId;
    }
    next();
  } catch (error) {
    console.error('Optional auth resolution failed:', error);
    next();
  }
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { user, sessionId, usedCookie } = await resolveAuthFromRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: Please sign in.' });
      return;
    }

    const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    if (usedCookie && isMutation && !isSameOriginOrXhr(req)) {
      res.status(403).json({ error: 'Forbidden: Cross-origin cookie mutation blocked.' });
      return;
    }

    req.authUser = user;
    req.sessionId = sessionId;
    next();
  } catch (error) {
    console.error('Auth middleware failure:', error);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
};

export function requireRole(...allowedRoles: UserRoleKey[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.roleKey)) {
      res.status(403).json({ error: 'Forbidden: Insufficient role privileges.' });
      return;
    }
    next();
  };
}

export function requirePermission(permissionKey: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (
      req.authUser.roleKey !== 'super_admin' &&
      !req.authUser.permissions.includes(permissionKey)
    ) {
      res.status(403).json({ error: `Forbidden: Missing permission (${permissionKey}).` });
      return;
    }
    next();
  };
}

export const requireGymScope = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!req.authUser.gymId) {
    res.status(403).json({ error: 'Forbidden: Account is not bound to a gym tenant.' });
    return;
  }
  next();
};

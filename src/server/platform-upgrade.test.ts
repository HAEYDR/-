import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { eq, inArray } from 'drizzle-orm';
import { createPool, db } from '../db/index.ts';
import {
  auditLogs,
  gymMembers,
  gymMembershipPlans,
  gymPaymentMethods,
  gyms,
  notificationReads,
  notifications,
  platformPlans,
  userSessions,
  users,
} from '../db/schema.ts';
import { ensurePlatformSeedData } from '../db/seed.ts';
import { attachOptionalAuth } from '../middleware/auth.ts';
import authRoutes from './routes/auth.ts';
import gymOwnerRoutes from './routes/gym-owner.ts';
import notificationsSupportRoutes from './routes/notifications-support.ts';
import platformBillingRoutes from './routes/platform-billing.ts';
import publicRoutes from './routes/public.ts';
import superAdminRoutes from './routes/super-admin.ts';

let server: http.Server;
let baseUrl = '';

const createdUserIds: number[] = [];
const createdGymIds: number[] = [];
const createdPlanIds: number[] = [];
const createdNotificationIds: number[] = [];

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const resp = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  const text = await resp.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: resp.status, data: data as T };
}

before(async () => {
  await ensurePlatformSeedData();
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', attachOptionalAuth);
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/super-admin', superAdminRoutes);
  app.use('/api/platform-billing', platformBillingRoutes);
  app.use('/api/gym', gymOwnerRoutes);
  app.use('/api', notificationsSupportRoutes);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  try {
    if (createdNotificationIds.length > 0) {
      await db.delete(notificationReads).where(inArray(notificationReads.notificationId, createdNotificationIds));
      await db.delete(notifications).where(inArray(notifications.id, createdNotificationIds));
    }
    if (createdGymIds.length > 0) {
      await db.delete(notifications).where(inArray(notifications.gymId, createdGymIds));
      await db.delete(auditLogs).where(inArray(auditLogs.gymId, createdGymIds));
      await db.delete(gymMembers).where(inArray(gymMembers.gymId, createdGymIds));
      await db.delete(gymMembershipPlans).where(inArray(gymMembershipPlans.gymId, createdGymIds));
      await db.delete(gymPaymentMethods).where(inArray(gymPaymentMethods.gymId, createdGymIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(userSessions).where(inArray(userSessions.userId, createdUserIds));
      await db.delete(notificationReads).where(inArray(notificationReads.userId, createdUserIds));
    }
    if (createdGymIds.length > 0) {
      // Clear ownerUserId FK before deleting users/gyms
      await db.update(gyms).set({ ownerUserId: null, reviewedByUserId: null }).where(inArray(gyms.id, createdGymIds));
      await db.delete(users).where(inArray(users.gymId, createdGymIds));
      await db.delete(gyms).where(inArray(gyms.id, createdGymIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    if (createdPlanIds.length > 0) {
      await db.delete(platformPlans).where(inArray(platformPlans.id, createdPlanIds));
    }
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await createPool().end();
  }
});

test('end-to-end platform owner, multi-tenant gym approval, plans CRUD, invite flow, and broadcasts', async () => {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  // 1. Public landing returns dynamic plans and preserved pricing
  const landing = await apiJson<{
    platformName: string;
    pricing: { monthlyPriceIqd: number; annualPriceIqd: number; merchantName: string };
    plans: Array<{ planKey: string; priceIqd: number; durationDays: number }>;
  }>('/api/public/landing');
  assert.equal(landing.status, 200);
  assert.equal(landing.data.pricing.monthlyPriceIqd, 25000);
  assert.equal(landing.data.pricing.annualPriceIqd, 250000);
  assert.ok(Array.isArray(landing.data.plans) && landing.data.plans.length >= 2);

  // 2. Platform owner status check & bootstrap
  const ownerStatus = await apiJson<{ hasSuperAdmin: boolean }>('/api/auth/platform-owner-status');
  assert.equal(ownerStatus.status, 200);
  assert.equal(ownerStatus.data.hasSuperAdmin, false);

  const boot = await apiJson<{ user: { id: number; roleKey: string }; token: string }>(
    '/api/auth/platform-owner-bootstrap',
    {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'مالك التجربة المؤقت',
        email: `e2e-superadmin-${unique}@example.com`,
        password: 'StrongPassword#2026',
      }),
    },
  );
  assert.equal(boot.status, 201);
  assert.equal(boot.data.user.roleKey, 'super_admin');
  const superToken = boot.data.token;
  createdUserIds.push(boot.data.user.id);

  // Second bootstrap attempt must fail with 403
  const dupBoot = await apiJson('/api/auth/platform-owner-bootstrap', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'مخترق',
      email: `e2e-attacker-${unique}@example.com`,
      password: 'StrongPassword#2026',
    }),
  });
  assert.equal(dupBoot.status, 403);

  // 3. Super admin overview & plans CRUD
  const overview = await apiJson<{
    kpis: { totalGyms: number };
    plans: Array<{ id: number; planKey: string }>;
    monthlyAnalytics: Array<{ monthKey: string; revenueIqd: number }>;
    admins: Array<{ id: number; roleKey: string }>;
  }>('/api/super-admin/overview', { token: superToken });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.monthlyAnalytics.length, 6);
  assert.ok(overview.data.plans.some((p) => p.planKey === 'monthly'));
  assert.ok(!overview.data.admins.some((a) => a.roleKey === 'super_admin'));

  const newPlan = await apiJson<{ plan: { id: number; priceIqd: number } }>(
    '/api/super-admin/plans',
    {
      method: 'POST',
      token: superToken,
      body: JSON.stringify({
        nameAr: 'خطة اختبار ربع سنوية',
        nameEn: 'Quarterly Test Plan',
        durationDays: 90,
        priceIqd: 65000,
      }),
    },
  );
  assert.equal(newPlan.status, 201);
  createdPlanIds.push(newPlan.data.plan.id);

  const patchedPlan = await apiJson<{ plan: { priceIqd: number } }>(
    `/api/super-admin/plans/${newPlan.data.plan.id}`,
    {
      method: 'PATCH',
      token: superToken,
      body: JSON.stringify({ priceIqd: 70000 }),
    },
  );
  assert.equal(patchedPlan.status, 200);
  assert.equal(patchedPlan.data.plan.priceIqd, 70000);

  // 4. Register temporary gym -> test approval / reject reason / suspend / reactivate
  const gymReg = await apiJson<{
    user: { id: number; gymId: number; roleKey: string };
    token: string;
    gym: { id: number; inviteCode: string; status: string };
  }>('/api/auth/register-gym', {
    method: 'POST',
    body: JSON.stringify({
      gymName: `صالة اختبار ${unique}`,
      city: 'بغداد',
      address: 'الكرادة',
      ownerName: 'صاحب صالة مؤقت',
      email: `e2e-owner-${unique}@example.com`,
      phone: `0770${String(Math.floor(1000000 + Math.random() * 8999999))}`,
      password: 'GymOwner#2026',
      termsAccepted: true,
    }),
  });
  assert.equal(gymReg.status, 201);
  assert.equal(gymReg.data.user.roleKey, 'gym_owner');
  const gymId = gymReg.data.gym.id;
  const ownerId = gymReg.data.user.id;
  const ownerToken = gymReg.data.token;
  const inviteCode = gymReg.data.gym.inviteCode;
  createdGymIds.push(gymId);
  createdUserIds.push(ownerId);

  // Non-super-admin must get 403 on super-admin routes
  const forbidden = await apiJson('/api/super-admin/overview', { token: ownerToken });
  assert.equal(forbidden.status, 403);

  // Rejecting without a reason must fail 400
  const badReject = await apiJson(`/api/super-admin/gyms/${gymId}/status`, {
    method: 'PATCH',
    token: superToken,
    body: JSON.stringify({ status: 'rejected', rejectionReason: '' }),
  });
  assert.equal(badReject.status, 400);

  // Suspend blocks new member invites
  const suspendRes = await apiJson<{ gym: { status: string } }>(
    `/api/super-admin/gyms/${gymId}/status`,
    {
      method: 'PATCH',
      token: superToken,
      body: JSON.stringify({ status: 'suspended' }),
    },
  );
  assert.equal(suspendRes.status, 200);
  assert.equal(suspendRes.data.gym.status, 'suspended');

  const blockedInvite = await apiJson(`/api/auth/gym-invite/${encodeURIComponent(inviteCode)}`);
  assert.equal(blockedInvite.status, 403);

  // Reactivate gym -> active
  const activateRes = await apiJson<{ gym: { status: string } }>(
    `/api/super-admin/gyms/${gymId}/status`,
    {
      method: 'PATCH',
      token: superToken,
      body: JSON.stringify({ status: 'active' }),
    },
  );
  assert.equal(activateRes.status, 200);
  assert.equal(activateRes.data.gym.status, 'active');

  // 5. Register member via invite code
  const memberReg = await apiJson<{ user: { id: number; gymId: number; roleKey: string }; token: string }>(
    '/api/auth/register-member',
    {
      method: 'POST',
      body: JSON.stringify({
        inviteCode,
        fullName: 'عضو اختبار مؤقت',
        phone: `0780${String(Math.floor(1000000 + Math.random() * 8999999))}`,
        email: `e2e-member-${unique}@example.com`,
        password: 'MemberPass#2026',
        termsAccepted: true,
      }),
    },
  );
  assert.equal(memberReg.status, 201);
  assert.equal(memberReg.data.user.roleKey, 'member');
  assert.equal(memberReg.data.user.gymId, gymId);
  const memberToken = memberReg.data.token;
  createdUserIds.push(memberReg.data.user.id);

  // 6. Gym owner notification broadcast -> member receives unread & marks read
  const broadcast = await apiJson<{ notification: { id: number } }>(
    '/api/gym/notifications/broadcast',
    {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        title: 'تنبيه صيانة مؤقت',
        message: 'رسالة اختبار للتأكد من وصول إشعارات الصالة للأعضاء.',
        type: 'info',
        audience: 'all_members',
      }),
    },
  );
  assert.equal(broadcast.status, 201);
  createdNotificationIds.push(broadcast.data.notification.id);

  const memberNotifs = await apiJson<{
    notifications: Array<{ id: number; title: string; isRead: boolean }>;
    unreadCount: number;
  }>('/api/notifications', { token: memberToken });
  assert.equal(memberNotifs.status, 200);
  const delivered = memberNotifs.data.notifications.find((n) => n.id === broadcast.data.notification.id);
  assert.ok(delivered, 'Broadcast notification must be visible to gym member');
  assert.equal(delivered.isRead, false);

  const markRead = await apiJson(`/api/notifications/${broadcast.data.notification.id}/read`, {
    method: 'PATCH',
    token: memberToken,
  });
  assert.equal(markRead.status, 200);

  const afterRead = await apiJson<{
    notifications: Array<{ id: number; isRead: boolean }>;
  }>('/api/notifications', { token: memberToken });
  assert.equal(afterRead.status, 200);
  const updatedNotif = afterRead.data.notifications.find((n) => n.id === broadcast.data.notification.id);
  assert.equal(updatedNotif?.isRead, true);

  // 7. Delete temp platform plan cleanly
  const delPlan = await apiJson(`/api/super-admin/plans/${newPlan.data.plan.id}`, {
    method: 'DELETE',
    token: superToken,
  });
  assert.equal(delPlan.status, 200);
});

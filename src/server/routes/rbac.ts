import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { permissions, rolePermissions, roles } from '../../db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({
    roleKey: req.authUser!.roleKey,
    permissions: req.authUser!.permissions,
  });
});

router.get('/matrix', requireAuth, requirePermission('platform:manage'), async (_req, res) => {
  try {
    const allRoles = await db.select().from(roles).orderBy(roles.id);
    const allPerms = await db.select().from(permissions).orderBy(permissions.id);
    const mappings = await db
      .select({
        roleId: rolePermissions.roleId,
        permissionKey: permissions.key,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id));

    res.json({ roles: allRoles, permissions: allPerms, mappings });
  } catch (error) {
    console.error('RBAC matrix error:', error);
    res.status(500).json({ error: 'Failed to load RBAC matrix.' });
  }
});

export default router;

import { and, asc, eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import { hoaColumns, homeMembers, homes, uploadedFiles, users } from '../db/schema';
import { HttpError, requireAdmin } from '../auth/guards';
import { hashPassword } from '../auth/password';
import { deleteStoredFileByKey } from '../storage/files';
import type { AdminHomeDTO, AdminUserDTO, HomeMembershipSummary } from '../../shared/types';

const DEFAULT_COLUMNS = [
  { name: 'Water Index', dataType: 'number' as const, unit: 'm³', isPayable: false, sortOrder: 0 },
  { name: 'Electricity Index', dataType: 'number' as const, unit: 'kWh', isPayable: false, sortOrder: 1 },
  { name: 'HOA Maintenance', dataType: 'currency' as const, unit: null, isPayable: true, sortOrder: 2 },
  { name: 'Water Fee', dataType: 'currency' as const, unit: null, isPayable: true, sortOrder: 3 },
  { name: 'Electricity Fee', dataType: 'currency' as const, unit: null, isPayable: true, sortOrder: 4 },
  { name: 'Repair Fund', dataType: 'currency' as const, unit: null, isPayable: true, sortOrder: 5 },
];

export const adminRoutes = new Elysia({ prefix: '/admin' })
  .get('/users', async ({ request }) => {
    await requireAdmin(request);

    const allUsers = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        isAdmin: users.isAdmin,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.createdAt));

    const memberships = await db
      .select({
        userId: homeMembers.userId,
        homeId: homeMembers.homeId,
        homeName: homes.name,
        role: homeMembers.role,
      })
      .from(homeMembers)
      .innerJoin(homes, eq(homeMembers.homeId, homes.id));

    const byUser = new Map<string, HomeMembershipSummary[]>();
    for (const m of memberships) {
      const list = byUser.get(m.userId) ?? [];
      list.push({ homeId: m.homeId, homeName: m.homeName, role: m.role });
      byUser.set(m.userId, list);
    }

    const result: AdminUserDTO[] = allUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      isAdmin: u.isAdmin,
      createdAt: u.createdAt.toISOString(),
      memberships: byUser.get(u.id) ?? [],
    }));

    return { users: result };
  })
  .post(
    '/users',
    async ({ request, body, set }) => {
      await requireAdmin(request);

      const email = body.email.trim().toLowerCase();
      const name = body.name.trim();
      const password = body.password;

      if (!email || !name || !password) {
        throw new HttpError(400, 'Name, email, and password are required');
      }
      if (password.length < 4) {
        throw new HttpError(400, 'Password must be at least 4 characters');
      }

      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing.length > 0) {
        throw new HttpError(409, 'An account with this email already exists');
      }

      const passwordHash = await hashPassword(password);
      const [created] = await db
        .insert(users)
        .values({
          email,
          name,
          passwordHash,
          isAdmin: body.isAdmin ?? false,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          isAdmin: users.isAdmin,
          createdAt: users.createdAt,
        });

      set.status = 201;
      return {
        user: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          memberships: [],
        },
      };
    },
    {
      body: t.Object({
        name: t.String(),
        email: t.String(),
        password: t.String(),
        isAdmin: t.Optional(t.Boolean()),
      }),
    },
  )
  .patch(
    '/users/:userId',
    async ({ request, params, body }) => {
      const actor = await requireAdmin(request);
      const { userId } = params;

      const existingRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const target = existingRows[0];
      if (!target) {
        throw new HttpError(404, 'User not found');
      }

      if (actor.id === userId && body.isAdmin === false) {
        throw new HttpError(400, 'You cannot remove your own admin privileges');
      }

      const updates: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (body.name !== undefined) {
        const trimmed = body.name.trim();
        if (!trimmed) throw new HttpError(400, 'Name cannot be empty');
        updates.name = trimmed;
      }
      if (body.email !== undefined) {
        const email = body.email.trim().toLowerCase();
        if (!email) throw new HttpError(400, 'Email cannot be empty');
        if (email !== target.email) {
          const dup = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
          if (dup.length > 0) throw new HttpError(409, 'An account with this email already exists');
        }
        updates.email = email;
      }
      if (body.password !== undefined && body.password.length > 0) {
        if (body.password.length < 4) {
          throw new HttpError(400, 'Password must be at least 4 characters');
        }
        updates.passwordHash = await hashPassword(body.password);
      }
      if (body.isAdmin !== undefined) {
        updates.isAdmin = body.isAdmin;
      }

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          isAdmin: users.isAdmin,
          createdAt: users.createdAt,
        });

      return {
        user: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        email: t.Optional(t.String()),
        password: t.Optional(t.String()),
        isAdmin: t.Optional(t.Boolean()),
      }),
    },
  )
  .delete('/users/:userId', async ({ request, params }) => {
    const actor = await requireAdmin(request);
    const { userId } = params;

    if (actor.id === userId) {
      throw new HttpError(400, 'You cannot delete your own account');
    }

    const deleted = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });

    if (deleted.length === 0) {
      throw new HttpError(404, 'User not found');
    }

    return { ok: true };
  })
  .get('/homes', async ({ request }) => {
    await requireAdmin(request);

    const allHomes = await db.select().from(homes).orderBy(asc(homes.createdAt));
    const allMembers = await db
      .select({
        id: homeMembers.id,
        homeId: homeMembers.homeId,
        userId: homeMembers.userId,
        email: users.email,
        name: users.name,
        role: homeMembers.role,
        createdAt: homeMembers.createdAt,
      })
      .from(homeMembers)
      .innerJoin(users, eq(homeMembers.userId, users.id))
      .orderBy(asc(homeMembers.createdAt));

    const membersByHome = new Map<string, AdminHomeDTO['members']>();
    for (const m of allMembers) {
      const list = membersByHome.get(m.homeId) ?? [];
      list.push({
        id: m.id,
        userId: m.userId,
        email: m.email,
        name: m.name,
        role: m.role,
        createdAt: m.createdAt.toISOString(),
      });
      membersByHome.set(m.homeId, list);
    }

    const result: AdminHomeDTO[] = allHomes.map((h) => ({
      id: h.id,
      name: h.name,
      address: h.address,
      currency: h.currency,
      createdAt: h.createdAt.toISOString(),
      members: membersByHome.get(h.id) ?? [],
    }));

    return { homes: result };
  })
  .post(
    '/homes',
    async ({ request, body, set }) => {
      const actor = await requireAdmin(request);
      const name = body.name.trim();
      if (!name) {
        throw new HttpError(400, 'Home name is required');
      }

      const [home] = await db
        .insert(homes)
        .values({
          name,
          address: body.address?.trim() || null,
          currency: (body.currency?.trim() || 'EUR').toUpperCase().slice(0, 8),
          createdBy: actor.id,
        })
        .returning();

      if (body.seedDefaultColumns) {
        await db.insert(hoaColumns).values(
          DEFAULT_COLUMNS.map((c) => ({
            homeId: home.id,
            name: c.name,
            dataType: c.dataType,
            unit: c.unit,
            isPayable: c.isPayable,
            sortOrder: c.sortOrder,
          })),
        );
      }

      set.status = 201;
      return {
        home: {
          id: home.id,
          name: home.name,
          address: home.address,
          currency: home.currency,
          createdAt: home.createdAt.toISOString(),
          members: [],
        },
      };
    },
    {
      body: t.Object({
        name: t.String(),
        address: t.Optional(t.Union([t.String(), t.Null()])),
        currency: t.Optional(t.String()),
        seedDefaultColumns: t.Optional(t.Boolean()),
      }),
    },
  )
  .patch(
    '/homes/:homeId',
    async ({ request, params, body }) => {
      await requireAdmin(request);
      const { homeId } = params;

      const updates: Partial<typeof homes.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (body.name !== undefined) {
        const name = body.name.trim();
        if (!name) throw new HttpError(400, 'Home name cannot be empty');
        updates.name = name;
      }
      if (body.address !== undefined) {
        updates.address = body.address?.trim() || null;
      }
      if (body.currency !== undefined) {
        const currency = body.currency.trim().toUpperCase().slice(0, 8);
        if (!currency) throw new HttpError(400, 'Currency cannot be empty');
        updates.currency = currency;
      }

      const [updated] = await db
        .update(homes)
        .set(updates)
        .where(eq(homes.id, homeId))
        .returning();

      if (!updated) {
        throw new HttpError(404, 'Home not found');
      }

      return {
        home: {
          id: updated.id,
          name: updated.name,
          address: updated.address,
          currency: updated.currency,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        address: t.Optional(t.Union([t.String(), t.Null()])),
        currency: t.Optional(t.String()),
      }),
    },
  )
  .delete('/homes/:homeId', async ({ request, params }) => {
    await requireAdmin(request);
    const { homeId } = params;

    const files = await db
      .select({ storageKey: uploadedFiles.storageKey })
      .from(uploadedFiles)
      .where(eq(uploadedFiles.homeId, homeId));

    const deleted = await db
      .delete(homes)
      .where(eq(homes.id, homeId))
      .returning({ id: homes.id });

    if (deleted.length === 0) {
      throw new HttpError(404, 'Home not found');
    }

    await Promise.all(files.map((f) => deleteStoredFileByKey(f.storageKey)));
    return { ok: true };
  })
  .post(
    '/homes/:homeId/members',
    async ({ request, params, body, set }) => {
      await requireAdmin(request);
      const { homeId } = params;

      const [home] = await db.select({ id: homes.id }).from(homes).where(eq(homes.id, homeId)).limit(1);
      if (!home) throw new HttpError(404, 'Home not found');

      const [targetUser] = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.id, body.userId))
        .limit(1);
      if (!targetUser) throw new HttpError(404, 'User not found');

      const existing = await db
        .select()
        .from(homeMembers)
        .where(and(eq(homeMembers.homeId, homeId), eq(homeMembers.userId, body.userId)))
        .limit(1);

      if (existing[0]) {
        const [updated] = await db
          .update(homeMembers)
          .set({ role: body.role })
          .where(eq(homeMembers.id, existing[0].id))
          .returning();

        return {
          member: {
            id: updated.id,
            userId: targetUser.id,
            email: targetUser.email,
            name: targetUser.name,
            role: updated.role,
            createdAt: updated.createdAt.toISOString(),
          },
        };
      }

      const [created] = await db
        .insert(homeMembers)
        .values({
          homeId,
          userId: body.userId,
          role: body.role,
        })
        .returning();

      set.status = 201;
      return {
        member: {
          id: created.id,
          userId: targetUser.id,
          email: targetUser.email,
          name: targetUser.name,
          role: created.role,
          createdAt: created.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        userId: t.String(),
        role: t.Union([t.Literal('user'), t.Literal('guest')]),
      }),
    },
  )
  .patch(
    '/homes/:homeId/members/:userId',
    async ({ request, params, body }) => {
      await requireAdmin(request);
      const { homeId, userId } = params;

      const [updated] = await db
        .update(homeMembers)
        .set({ role: body.role })
        .where(and(eq(homeMembers.homeId, homeId), eq(homeMembers.userId, userId)))
        .returning();

      if (!updated) {
        throw new HttpError(404, 'Membership not found');
      }

      return {
        member: {
          id: updated.id,
          homeId: updated.homeId,
          userId: updated.userId,
          role: updated.role,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        role: t.Union([t.Literal('user'), t.Literal('guest')]),
      }),
    },
  )
  .delete('/homes/:homeId/members/:userId', async ({ request, params }) => {
    await requireAdmin(request);
    const { homeId, userId } = params;

    const deleted = await db
      .delete(homeMembers)
      .where(and(eq(homeMembers.homeId, homeId), eq(homeMembers.userId, userId)))
      .returning({ id: homeMembers.id });

    if (deleted.length === 0) {
      throw new HttpError(404, 'Membership not found');
    }

    return { ok: true };
  });

import { asc, eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import { homeMembers, homes } from '../db/schema';
import { HttpError, requireAuth, requireHomeManager } from '../auth/guards';
import type { HomeDTO } from '../../shared/types';

export const homeRoutes = new Elysia({ prefix: '/homes' })
  .get('/', async ({ request }) => {
    const user = await requireAuth(request);

    if (user.isAdmin) {
      const allHomes = await db.select().from(homes).orderBy(asc(homes.createdAt));
      const result: HomeDTO[] = allHomes.map((h) => ({
        id: h.id,
        name: h.name,
        address: h.address,
        currency: h.currency,
        role: 'admin',
        createdAt: h.createdAt.toISOString(),
      }));
      return { homes: result };
    }

    const assigned = await db
      .select({
        id: homes.id,
        name: homes.name,
        address: homes.address,
        currency: homes.currency,
        role: homeMembers.role,
        createdAt: homes.createdAt,
      })
      .from(homeMembers)
      .innerJoin(homes, eq(homeMembers.homeId, homes.id))
      .where(eq(homeMembers.userId, user.id))
      .orderBy(asc(homes.createdAt));

    const result: HomeDTO[] = assigned.map((h) => ({
      id: h.id,
      name: h.name,
      address: h.address,
      currency: h.currency,
      role: h.role,
      createdAt: h.createdAt.toISOString(),
    }));

    return { homes: result };
  })
  .patch(
    '/:homeId',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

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
        .where(eq(homes.id, params.homeId))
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
  );

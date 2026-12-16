import { and, asc, eq, ne } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import { hoaColumns } from '../db/schema';
import { HttpError, requireHomeManager, requireHomeViewer } from '../auth/guards';
import type { ColumnDTO } from '../../shared/types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serializeColumn(c: typeof hoaColumns.$inferSelect): ColumnDTO {
  return {
    id: c.id,
    homeId: c.homeId,
    name: c.name,
    dataType: c.dataType,
    unit: c.unit,
    isPayable: c.isPayable,
    nonPayableReason: c.nonPayableReason,
    reconcileConsumption: c.reconcileConsumption,
    correlatedCurrencyColumnId: c.correlatedCurrencyColumnId,
    sortOrder: c.sortOrder,
    createdAt: c.createdAt.toISOString(),
  };
}

async function validateCorrelatedCurrencyColumn(
  homeId: string,
  rawId: string,
  currentColumnId?: string,
): Promise<string> {
  const trimmed = rawId.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new HttpError(400, 'Invalid correlated currency column ID');
  }
  if (currentColumnId && trimmed === currentColumnId) {
    throw new HttpError(400, 'A column cannot be correlated with itself');
  }

  const [target] = await db
    .select({ id: hoaColumns.id, dataType: hoaColumns.dataType })
    .from(hoaColumns)
    .where(and(eq(hoaColumns.id, trimmed), eq(hoaColumns.homeId, homeId)))
    .limit(1);

  if (!target) {
    throw new HttpError(400, 'Correlated currency column not found in this home');
  }
  if (target.dataType !== 'currency') {
    throw new HttpError(400, 'Correlated column must be of type currency');
  }

  const conflictWhere = currentColumnId
    ? and(
        eq(hoaColumns.homeId, homeId),
        eq(hoaColumns.correlatedCurrencyColumnId, trimmed),
        ne(hoaColumns.id, currentColumnId),
      )
    : and(
        eq(hoaColumns.homeId, homeId),
        eq(hoaColumns.correlatedCurrencyColumnId, trimmed),
      );

  const existingLink = await db
    .select({ id: hoaColumns.id })
    .from(hoaColumns)
    .where(conflictWhere)
    .limit(1);

  if (existingLink.length > 0) {
    throw new HttpError(400, 'That currency column is already correlated with another column');
  }

  return trimmed;
}

export const columnRoutes = new Elysia({ prefix: '/homes/:homeId/columns' })
  .get('/', async ({ request, params }) => {
    await requireHomeViewer(request, params.homeId);

    const cols = await db
      .select()
      .from(hoaColumns)
      .where(eq(hoaColumns.homeId, params.homeId))
      .orderBy(asc(hoaColumns.sortOrder), asc(hoaColumns.createdAt));

    return {
      columns: cols.map(serializeColumn),
    };
  })
  .post(
    '/',
    async ({ request, params, body, set }) => {
      await requireHomeManager(request, params.homeId);

      const name = body.name.trim();
      if (!name) {
        throw new HttpError(400, 'Column name is required');
      }

      const dataType = body.dataType ?? 'currency';
      const rawCorrelated = body.correlatedCurrencyColumnId?.trim() || null;
      if (rawCorrelated !== null && dataType !== 'number') {
        throw new HttpError(400, 'Only number columns can be correlated with a currency column');
      }

      const correlatedCurrencyColumnId = rawCorrelated
        ? await validateCorrelatedCurrencyColumn(params.homeId, rawCorrelated)
        : null;

      const reconcileConsumption = body.reconcileConsumption ?? false;
      if (reconcileConsumption && (dataType !== 'number' || !correlatedCurrencyColumnId)) {
        throw new HttpError(
          400,
          'Consumption reconciliation requires a number column correlated with a currency column',
        );
      }

      const existing = await db
        .select({ sortOrder: hoaColumns.sortOrder })
        .from(hoaColumns)
        .where(eq(hoaColumns.homeId, params.homeId));

      const maxOrder = existing.reduce((max, c) => Math.max(max, c.sortOrder), -1);
      const isPayable = body.isPayable ?? true;
      const nonPayableReason = isPayable ? null : (body.nonPayableReason?.trim() || null);

      const [created] = await db
        .insert(hoaColumns)
        .values({
          homeId: params.homeId,
          name,
          dataType,
          unit: body.unit?.trim() || null,
          isPayable,
          nonPayableReason,
          reconcileConsumption,
          correlatedCurrencyColumnId,
          sortOrder: maxOrder + 1,
        })
        .returning();

      set.status = 201;
      return {
        column: serializeColumn(created),
      };
    },
    {
      body: t.Object({
        name: t.String(),
        dataType: t.Optional(t.Union([t.Literal('currency'), t.Literal('number'), t.Literal('text')])),
        unit: t.Optional(t.Union([t.String(), t.Null()])),
        isPayable: t.Optional(t.Boolean()),
        nonPayableReason: t.Optional(t.Union([t.String(), t.Null()])),
        reconcileConsumption: t.Optional(t.Boolean()),
        correlatedCurrencyColumnId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )
  .patch(
    '/reorder',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

      const cols = await db
        .select({ id: hoaColumns.id })
        .from(hoaColumns)
        .where(eq(hoaColumns.homeId, params.homeId));

      const validIds = new Set(cols.map((c) => c.id));
      for (const id of body.columnIds) {
        if (!validIds.has(id)) {
          throw new HttpError(400, 'Invalid column ID in reorder payload');
        }
      }

      await Promise.all(
        body.columnIds.map((id, idx) =>
          db
            .update(hoaColumns)
            .set({ sortOrder: idx })
            .where(and(eq(hoaColumns.id, id), eq(hoaColumns.homeId, params.homeId))),
        ),
      );

      return { ok: true };
    },
    {
      body: t.Object({
        columnIds: t.Array(t.String()),
      }),
    },
  )
  .patch(
    '/:columnId',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

      const existingRows = await db
        .select()
        .from(hoaColumns)
        .where(and(eq(hoaColumns.id, params.columnId), eq(hoaColumns.homeId, params.homeId)))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new HttpError(404, 'Column not found');
      }

      const updates: Partial<typeof hoaColumns.$inferInsert> = {};
      if (body.name !== undefined) {
        const name = body.name.trim();
        if (!name) throw new HttpError(400, 'Column name cannot be empty');
        updates.name = name;
      }
      if (body.dataType !== undefined) {
        updates.dataType = body.dataType;
      }
      if (body.unit !== undefined) {
        updates.unit = body.unit?.trim() || null;
      }
      if (body.isPayable !== undefined) {
        updates.isPayable = body.isPayable;
      }

      const nextIsPayable = body.isPayable ?? existing.isPayable;
      if (nextIsPayable) {
        if (existing.nonPayableReason !== null) {
          updates.nonPayableReason = null;
        }
      } else if (body.nonPayableReason !== undefined) {
        updates.nonPayableReason = body.nonPayableReason?.trim() || null;
      }

      const nextDataType = body.dataType ?? existing.dataType;
      let nextCorrelatedCurrencyColumnId = existing.correlatedCurrencyColumnId;

      if (nextDataType !== 'number') {
        if (
          body.correlatedCurrencyColumnId !== undefined &&
          body.correlatedCurrencyColumnId !== null &&
          body.correlatedCurrencyColumnId.trim() !== ''
        ) {
          throw new HttpError(400, 'Only number columns can be correlated with a currency column');
        }
        nextCorrelatedCurrencyColumnId = null;
        if (existing.correlatedCurrencyColumnId !== null) {
          updates.correlatedCurrencyColumnId = null;
        }
      } else if (body.correlatedCurrencyColumnId !== undefined) {
        const raw = body.correlatedCurrencyColumnId?.trim() || null;
        nextCorrelatedCurrencyColumnId = raw
          ? await validateCorrelatedCurrencyColumn(params.homeId, raw, params.columnId)
          : null;
        updates.correlatedCurrencyColumnId = nextCorrelatedCurrencyColumnId;
      }

      if (nextDataType !== 'number' || nextCorrelatedCurrencyColumnId === null) {
        if (body.reconcileConsumption === true) {
          throw new HttpError(
            400,
            'Consumption reconciliation requires a number column correlated with a currency column',
          );
        }
        if (existing.reconcileConsumption) {
          updates.reconcileConsumption = false;
        }
      } else if (body.reconcileConsumption !== undefined) {
        updates.reconcileConsumption = body.reconcileConsumption;
      }

      if (existing.dataType === 'currency' && nextDataType !== 'currency') {
        await db
          .update(hoaColumns)
          .set({ correlatedCurrencyColumnId: null, reconcileConsumption: false })
          .where(
            and(
              eq(hoaColumns.homeId, params.homeId),
              eq(hoaColumns.correlatedCurrencyColumnId, params.columnId),
            ),
          );
      }

      const [updated] =
        Object.keys(updates).length > 0
          ? await db
              .update(hoaColumns)
              .set(updates)
              .where(and(eq(hoaColumns.id, params.columnId), eq(hoaColumns.homeId, params.homeId)))
              .returning()
          : [existing];

      return {
        column: serializeColumn(updated),
      };
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        dataType: t.Optional(t.Union([t.Literal('currency'), t.Literal('number'), t.Literal('text')])),
        unit: t.Optional(t.Union([t.String(), t.Null()])),
        isPayable: t.Optional(t.Boolean()),
        nonPayableReason: t.Optional(t.Union([t.String(), t.Null()])),
        reconcileConsumption: t.Optional(t.Boolean()),
        correlatedCurrencyColumnId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )
  .delete('/:columnId', async ({ request, params }) => {
    await requireHomeManager(request, params.homeId);

    await db
      .update(hoaColumns)
      .set({ reconcileConsumption: false })
      .where(
        and(
          eq(hoaColumns.homeId, params.homeId),
          eq(hoaColumns.correlatedCurrencyColumnId, params.columnId),
        ),
      );

    const deleted = await db
      .delete(hoaColumns)
      .where(and(eq(hoaColumns.id, params.columnId), eq(hoaColumns.homeId, params.homeId)))
      .returning({ id: hoaColumns.id });

    if (deleted.length === 0) {
      throw new HttpError(404, 'Column not found');
    }

    return { ok: true };
  });

import {
  type AnyPgColumn,
  boolean,
  date,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const homeRoleEnum = pgEnum('home_role', ['user', 'guest']);
export const columnDataTypeEnum = pgEnum('column_data_type', ['currency', 'number', 'text']);
export const monthPaymentStatusEnum = pgEnum('month_payment_status', [
  'unpaid',
  'paid',
]);
export const documentCategoryEnum = pgEnum('document_category', [
  'water_meter',
  'electricity_meter',
  'hoa_breakdown',
  'other',
]);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  isAdmin: boolean('is_admin').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const homes = pgTable('homes', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  address: text('address'),
  currency: text('currency').notNull().default('EUR'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const homeMembers = pgTable(
  'home_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    homeId: uuid('home_id')
      .notNull()
      .references(() => homes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: homeRoleEnum('role').notNull().default('user'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('home_members_home_user_idx').on(table.homeId, table.userId)],
);

export const hoaColumns = pgTable('hoa_columns', {
  id: uuid('id').defaultRandom().primaryKey(),
  homeId: uuid('home_id')
    .notNull()
    .references(() => homes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  dataType: columnDataTypeEnum('data_type').notNull().default('currency'),
  unit: text('unit'),
  isPayable: boolean('is_payable').notNull().default(true),
  nonPayableReason: text('non_payable_reason'),
  reconcileConsumption: boolean('reconcile_consumption').notNull().default(false),
  correlatedCurrencyColumnId: uuid('correlated_currency_column_id').references(
    (): AnyPgColumn => hoaColumns.id,
    { onDelete: 'set null' },
  ),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const hoaMonths = pgTable(
  'hoa_months',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    homeId: uuid('home_id')
      .notNull()
      .references(() => homes.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    notes: text('notes'),
    paymentStatus: monthPaymentStatusEnum('payment_status').notNull().default('unpaid'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('hoa_months_home_year_month_idx').on(table.homeId, table.year, table.month)],
);

export const hoaCells = pgTable(
  'hoa_cells',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    monthId: uuid('month_id')
      .notNull()
      .references(() => hoaMonths.id, { onDelete: 'cascade' }),
    columnId: uuid('column_id')
      .notNull()
      .references(() => hoaColumns.id, { onDelete: 'cascade' }),
    amount: numeric('amount', { precision: 12, scale: 2 }),
    declaredAmount: numeric('declared_amount', { precision: 12, scale: 2 }),
    textValue: text('text_value'),
    note: text('note'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('hoa_cells_month_column_idx').on(table.monthId, table.columnId)],
);

export const uploadedFiles = pgTable('uploaded_files', {
  id: uuid('id').defaultRandom().primaryKey(),
  homeId: uuid('home_id')
    .notNull()
    .references(() => homes.id, { onDelete: 'cascade' }),
  uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  originalName: text('original_name').notNull(),
  storageKey: text('storage_key').notNull().unique(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const monthDocuments = pgTable('month_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  homeId: uuid('home_id')
    .notNull()
    .references(() => homes.id, { onDelete: 'cascade' }),
  monthId: uuid('month_id')
    .notNull()
    .references(() => hoaMonths.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id')
    .notNull()
    .references(() => uploadedFiles.id, { onDelete: 'cascade' }),
  category: documentCategoryEnum('category').notNull(),
  caption: text('caption'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentProofs = pgTable('payment_proofs', {
  id: uuid('id').defaultRandom().primaryKey(),
  homeId: uuid('home_id')
    .notNull()
    .references(() => homes.id, { onDelete: 'cascade' }),
  monthId: uuid('month_id')
    .notNull()
    .references(() => hoaMonths.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id')
    .notNull()
    .references(() => uploadedFiles.id, { onDelete: 'cascade' }),
  paidAt: date('paid_at'),
  amount: numeric('amount', { precision: 12, scale: 2 }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentProofColumns = pgTable(
  'payment_proof_columns',
  {
    paymentProofId: uuid('payment_proof_id')
      .notNull()
      .references(() => paymentProofs.id, { onDelete: 'cascade' }),
    columnId: uuid('column_id')
      .notNull()
      .references(() => hoaColumns.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.paymentProofId, table.columnId] })],
);

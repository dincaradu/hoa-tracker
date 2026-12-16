import { eq } from 'drizzle-orm';
import { db, sqlClient } from './index';
import {
  hoaCells,
  hoaColumns,
  hoaMonths,
  homeMembers,
  homes,
  users,
} from './schema';
import { hashPassword } from '../auth/password';

async function ensureUser(params: {
  email: string;
  name: string;
  password: string;
  isAdmin: boolean;
}) {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, params.email))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const passwordHash = await hashPassword(params.password);
  const [created] = await db
    .insert(users)
    .values({
      email: params.email,
      name: params.name,
      passwordHash,
      isAdmin: params.isAdmin,
    })
    .returning();

  return created;
}

export async function runSeed() {
  const admin = await ensureUser({
    email: 'admin@hoa.local',
    name: 'System Admin',
    password: 'admin123',
    isAdmin: true,
  });

  const user = await ensureUser({
    email: 'user@hoa.local',
    name: 'Alex Homeowner',
    password: 'user123',
    isAdmin: false,
  });

  const guest = await ensureUser({
    email: 'guest@hoa.local',
    name: 'Jordan Tenant',
    password: 'guest123',
    isAdmin: false,
  });

  const existingHomes = await db.select().from(homes).limit(1);
  if (existingHomes.length > 0) {
    console.log('Seed skipped home/ledger creation: homes already exist.');
    return;
  }

  const [home] = await db
    .insert(homes)
    .values({
      name: 'Apt 14 - Maple Court',
      address: '14 Maple St, Building B',
      currency: 'EUR',
      createdBy: admin.id,
    })
    .returning();

  await db.insert(homeMembers).values([
    { homeId: home.id, userId: user.id, role: 'user' },
    { homeId: home.id, userId: guest.id, role: 'guest' },
  ]);

  const insertedColumns = await db
    .insert(hoaColumns)
    .values([
      {
        homeId: home.id,
        name: 'Water Index',
        dataType: 'number',
        unit: 'm³',
        isPayable: false,
        sortOrder: 0,
      },
      {
        homeId: home.id,
        name: 'Electricity Index',
        dataType: 'number',
        unit: 'kWh',
        isPayable: false,
        sortOrder: 1,
      },
      {
        homeId: home.id,
        name: 'HOA Maintenance',
        dataType: 'currency',
        unit: null,
        isPayable: true,
        sortOrder: 2,
      },
      {
        homeId: home.id,
        name: 'Water Fee',
        dataType: 'currency',
        unit: null,
        isPayable: true,
        sortOrder: 3,
      },
      {
        homeId: home.id,
        name: 'Electricity Fee',
        dataType: 'currency',
        unit: null,
        isPayable: true,
        sortOrder: 4,
      },
      {
        homeId: home.id,
        name: 'Repair Fund',
        dataType: 'currency',
        unit: null,
        isPayable: true,
        sortOrder: 5,
      },
    ])
    .returning();

  const colByName = new Map(insertedColumns.map((c) => [c.name, c]));

  const monthsToSeed = [
    { year: 2026, month: 10, notes: 'Q4 maintenance cycle started.', paymentStatus: 'paid' as const },
    { year: 2026, month: 11, notes: 'Winter heating prep included.', paymentStatus: 'unpaid' as const },
    { year: 2026, month: 12, notes: 'December statement posted by HOA.', paymentStatus: 'unpaid' as const },
  ];

  const insertedMonths = await db
    .insert(hoaMonths)
    .values(
      monthsToSeed.map((m) => ({
        homeId: home.id,
        year: m.year,
        month: m.month,
        notes: m.notes,
        paymentStatus: m.paymentStatus,
      })),
    )
    .returning();

  const [oct, nov, dec] = insertedMonths;

  const cellRows: Array<typeof hoaCells.$inferInsert> = [
    // October 2026 - month paid
    {
      monthId: oct.id,
      columnId: colByName.get('Water Index')!.id,
      amount: '124.40',
    },
    {
      monthId: oct.id,
      columnId: colByName.get('Electricity Index')!.id,
      amount: '2410.00',
    },
    {
      monthId: oct.id,
      columnId: colByName.get('HOA Maintenance')!.id,
      amount: '85.00',
    },
    {
      monthId: oct.id,
      columnId: colByName.get('Water Fee')!.id,
      amount: '24.50',
    },
    {
      monthId: oct.id,
      columnId: colByName.get('Electricity Fee')!.id,
      amount: '48.20',
    },
    {
      monthId: oct.id,
      columnId: colByName.get('Repair Fund')!.id,
      amount: '0.00',
      note: 'Waived by HOA for October',
    },

    // November 2026 - month unpaid
    {
      monthId: nov.id,
      columnId: colByName.get('Water Index')!.id,
      amount: '131.80',
    },
    {
      monthId: nov.id,
      columnId: colByName.get('Electricity Index')!.id,
      amount: '2598.00',
    },
    {
      monthId: nov.id,
      columnId: colByName.get('HOA Maintenance')!.id,
      amount: '85.00',
    },
    {
      monthId: nov.id,
      columnId: colByName.get('Water Fee')!.id,
      amount: '26.10',
    },
    {
      monthId: nov.id,
      columnId: colByName.get('Electricity Fee')!.id,
      amount: '53.40',
    },
    {
      monthId: nov.id,
      columnId: colByName.get('Repair Fund')!.id,
      amount: '30.00',
    },

    // December 2026 - current unpaid month
    {
      monthId: dec.id,
      columnId: colByName.get('Water Index')!.id,
      amount: '139.20',
    },
    {
      monthId: dec.id,
      columnId: colByName.get('Electricity Index')!.id,
      amount: '2795.00',
    },
    {
      monthId: dec.id,
      columnId: colByName.get('HOA Maintenance')!.id,
      amount: '85.00',
    },
    {
      monthId: dec.id,
      columnId: colByName.get('Water Fee')!.id,
      amount: '27.80',
    },
    {
      monthId: dec.id,
      columnId: colByName.get('Electricity Fee')!.id,
      amount: '59.10',
    },
    {
      monthId: dec.id,
      columnId: colByName.get('Repair Fund')!.id,
      amount: '30.00',
    },
  ];

  await db.insert(hoaCells).values(cellRows);
  console.log('Seed completed: admin, user, guest, sample home, columns, and months.');
}

if (import.meta.main) {
  runSeed()
    .then(async () => {
      await sqlClient.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await sqlClient.end();
      process.exit(1);
    });
}

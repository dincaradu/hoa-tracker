import { afterAll, describe, expect, it } from 'bun:test';
import { createApp } from '../index';
import { sqlClient } from '../db';

const app = createApp();

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

async function apiReq(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    json?: unknown;
    formData?: FormData;
  } = {},
) {
  const headers = new Headers();
  if (options.cookie) headers.set('cookie', options.cookie);
  let body: BodyInit | undefined;

  if (options.formData) {
    body = options.formData;
  } else if (options.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.json);
  }

  return app.handle(
    new Request(`http://localhost/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
    }),
  );
}

describe('HOA Tracker API integration', () => {
  let adminCookie = '';
  let userCookie = '';
  let guestCookie = '';
  let unassignedCookie = '';

  let createdHomeId = '';
  let createdUserId = '';
  let createdGuestId = '';
  let createdUnassignedUserId = '';

  afterAll(async () => {
    if (createdHomeId && adminCookie) {
      await apiReq(`/admin/homes/${createdHomeId}`, {
        method: 'DELETE',
        cookie: adminCookie,
      });
    }
    for (const userId of [createdUserId, createdGuestId, createdUnassignedUserId]) {
      if (userId && adminCookie) {
        await apiReq(`/admin/users/${userId}`, {
          method: 'DELETE',
          cookie: adminCookie,
        });
      }
    }
    await sqlClient.end();
  });

  it('logs in admin and sets up test user and guest accounts', async () => {
    const adminRes = await apiReq('/auth/login', {
      method: 'POST',
      json: { email: 'admin@hoa.local', password: 'admin123' },
    });
    expect(adminRes.status).toBe(200);
    adminCookie = extractCookie(adminRes);
    expect(adminCookie).toContain('hoa_session=');

    const meAdmin = await apiReq('/auth/me', { cookie: adminCookie });
    expect(meAdmin.status).toBe(200);
    const meAdminBody = await meAdmin.json();
    expect(meAdminBody.user.isAdmin).toBe(true);

    const ts = Date.now();
    const userEmail = `test-user-${ts}@hoa.local`;
    const guestEmail = `test-guest-${ts}@hoa.local`;

    const createUserRes = await apiReq('/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      json: { name: 'Test User', email: userEmail, password: 'user123', isAdmin: false },
    });
    expect(createUserRes.status).toBe(201);
    createdUserId = (await createUserRes.json()).user.id;

    const createGuestRes = await apiReq('/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      json: { name: 'Test Guest', email: guestEmail, password: 'guest123', isAdmin: false },
    });
    expect(createGuestRes.status).toBe(201);
    createdGuestId = (await createGuestRes.json()).user.id;

    const userRes = await apiReq('/auth/login', {
      method: 'POST',
      json: { email: userEmail, password: 'user123' },
    });
    expect(userRes.status).toBe(200);
    userCookie = extractCookie(userRes);

    const guestRes = await apiReq('/auth/login', {
      method: 'POST',
      json: { email: guestEmail, password: 'guest123' },
    });
    expect(guestRes.status).toBe(200);
    guestCookie = extractCookie(guestRes);
  });

  it('creates an unassigned user and verifies Admin-only route protection', async () => {
    const guestAdminAttempt = await apiReq('/admin/homes', { cookie: guestCookie });
    expect(guestAdminAttempt.status).toBe(403);

    const userAdminAttempt = await apiReq('/admin/users', { cookie: userCookie });
    expect(userAdminAttempt.status).toBe(403);

    const uniqueEmail = `unassigned-${Date.now()}@hoa.local`;
    const createRes = await apiReq('/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        name: 'Unassigned Test User',
        email: uniqueEmail,
        password: 'password123',
        isAdmin: false,
      },
    });
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    createdUnassignedUserId = createdBody.user.id;

    const loginRes = await apiReq('/auth/login', {
      method: 'POST',
      json: { email: uniqueEmail, password: 'password123' },
    });
    expect(loginRes.status).toBe(200);
    unassignedCookie = extractCookie(loginRes);
  });

  it('allows Admin to create a home and assign User and Guest', async () => {
    const createHomeRes = await apiReq('/admin/homes', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        name: 'Integration Test Home',
        address: '99 Test Ave',
        currency: 'USD',
        seedDefaultColumns: false,
      },
    });
    expect(createHomeRes.status).toBe(201);
    const homeBody = await createHomeRes.json();
    createdHomeId = homeBody.home.id;

    const assignUser = await apiReq(`/admin/homes/${createdHomeId}/members`, {
      method: 'POST',
      cookie: adminCookie,
      json: { userId: createdUserId, role: 'user' },
    });
    expect(assignUser.status).toBe(201);

    const assignGuest = await apiReq(`/admin/homes/${createdHomeId}/members`, {
      method: 'POST',
      cookie: adminCookie,
      json: { userId: createdGuestId, role: 'guest' },
    });
    expect(assignGuest.status).toBe(201);
  });

  it('enforces User vs Guest vs Unassigned permissions across columns, cells, docs, proofs, and files', async () => {
    // 1. User defines payable and non-payable columns
    const colMeterRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Water Meter', dataType: 'number', unit: 'm³', isPayable: false },
    });
    expect(colMeterRes.status).toBe(201);
    const colMeter = (await colMeterRes.json()).column;

    const colHoaRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'HOA Base', dataType: 'currency', isPayable: true },
    });
    expect(colHoaRes.status).toBe(201);
    const colHoa = (await colHoaRes.json()).column;

    const colWaterFeeRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Water Fee', dataType: 'currency', isPayable: true },
    });
    expect(colWaterFeeRes.status).toBe(201);
    const colWaterFee = (await colWaterFeeRes.json()).column;

    const colSpecialRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Special Levy', dataType: 'currency', isPayable: true },
    });
    expect(colSpecialRes.status).toBe(201);
    const colSpecial = (await colSpecialRes.json()).column;

    // 2. Guest cannot create columns
    const guestColAttempt = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: guestCookie,
      json: { name: 'Blocked Col', dataType: 'currency', isPayable: true },
    });
    expect(guestColAttempt.status).toBe(403);

    // 3. User creates a month (defaults to unpaid)
    const monthRes = await apiReq(`/homes/${createdHomeId}/months`, {
      method: 'POST',
      cookie: userCookie,
      json: { year: 2026, month: 8, notes: 'August test statement' },
    });
    expect(monthRes.status).toBe(201);
    const createdMonth = (await monthRes.json()).month;
    expect(createdMonth.paymentStatus).toBe('unpaid');
    const monthId = createdMonth.id;

    // 4. User edits cells (cells have no per-cell paymentStatus)
    const meterCellRes = await apiReq(`/homes/${createdHomeId}/months/${monthId}/cells/${colMeter.id}`, {
      method: 'PUT',
      cookie: userCookie,
      json: { amount: 112.5 },
    });
    expect(meterCellRes.status).toBe(200);
    const meterCellBody = await meterCellRes.json();
    expect(meterCellBody.cell.amount).toBe('112.50');
    expect('paymentStatus' in meterCellBody.cell).toBe(false);

    await apiReq(`/homes/${createdHomeId}/months/${monthId}/cells/${colHoa.id}`, {
      method: 'PUT',
      cookie: userCookie,
      json: { amount: 90 },
    });

    await apiReq(`/homes/${createdHomeId}/months/${monthId}/cells/${colWaterFee.id}`, {
      method: 'PUT',
      cookie: userCookie,
      json: { amount: 25.5 },
    });

    const specialCellRes = await apiReq(
      `/homes/${createdHomeId}/months/${monthId}/cells/${colSpecial.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: 0, note: 'Waived this month' },
      },
    );
    expect(specialCellRes.status).toBe(200);
    const specialCellBody = await specialCellRes.json();
    expect(specialCellBody.cell.note).toBe('Waived this month');
    expect('paymentStatus' in specialCellBody.cell).toBe(false);

    // User can toggle month paymentStatus; Guest cannot
    const markPaidRes = await apiReq(`/homes/${createdHomeId}/months/${monthId}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { paymentStatus: 'paid' },
    });
    expect(markPaidRes.status).toBe(200);
    expect((await markPaidRes.json()).month.paymentStatus).toBe('paid');

    const markUnpaidRes = await apiReq(`/homes/${createdHomeId}/months/${monthId}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { paymentStatus: 'unpaid' },
    });
    expect(markUnpaidRes.status).toBe(200);
    expect((await markUnpaidRes.json()).month.paymentStatus).toBe('unpaid');

    const guestMonthStatusAttempt = await apiReq(`/homes/${createdHomeId}/months/${monthId}`, {
      method: 'PATCH',
      cookie: guestCookie,
      json: { paymentStatus: 'paid' },
    });
    expect(guestMonthStatusAttempt.status).toBe(403);

    // Guest cannot edit cells
    const guestCellAttempt = await apiReq(
      `/homes/${createdHomeId}/months/${monthId}/cells/${colHoa.id}`,
      {
        method: 'PUT',
        cookie: guestCookie,
        json: { amount: 999 },
      },
    );
    expect(guestCellAttempt.status).toBe(403);

    // 5. User uploads water meter photo
    const docForm = new FormData();
    docForm.append(
      'file',
      new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'water-meter.png', {
        type: 'image/png',
      }),
    );
    docForm.append('category', 'water_meter');
    docForm.append('caption', 'August water reading');

    const docUploadRes = await apiReq(`/homes/${createdHomeId}/months/${monthId}/documents`, {
      method: 'POST',
      cookie: userCookie,
      formData: docForm,
    });
    expect(docUploadRes.status).toBe(201);
    const uploadedDoc = (await docUploadRes.json()).document;

    // Guest cannot upload documents
    const guestDocAttempt = await apiReq(`/homes/${createdHomeId}/months/${monthId}/documents`, {
      method: 'POST',
      cookie: guestCookie,
      formData: docForm,
    });
    expect(guestDocAttempt.status).toBe(403);

    // 6. User uploads single payment proof covering 2 columns (HOA Base + Water Fee)
    const payForm = new FormData();
    payForm.append(
      'file',
      new File([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])], 'receipt.pdf', {
        type: 'application/pdf',
      }),
    );
    payForm.append('columnIds', JSON.stringify([colHoa.id, colWaterFee.id]));
    payForm.append('paidAt', '2026-08-15');
    payForm.append('amount', '115.50');
    payForm.append('note', 'Combined bank transfer');
    payForm.append('markAsPaid', 'true');

    const payUploadRes = await apiReq(`/homes/${createdHomeId}/months/${monthId}/payments`, {
      method: 'POST',
      cookie: userCookie,
      formData: payForm,
    });
    expect(payUploadRes.status).toBe(201);
    const uploadedProof = (await payUploadRes.json()).paymentProof;
    expect(uploadedProof.columnIds).toHaveLength(2);

    // Guest cannot upload payment proofs
    const guestPayAttempt = await apiReq(`/homes/${createdHomeId}/months/${monthId}/payments`, {
      method: 'POST',
      cookie: guestCookie,
      formData: payForm,
    });
    expect(guestPayAttempt.status).toBe(403);

    // 7. Verify ledger for Guest (read-only allowed) shows month marked paid + proof + doc, and no per-cell paymentStatus
    const guestLedgerRes = await apiReq(`/homes/${createdHomeId}/ledger?year=2026`, {
      cookie: guestCookie,
    });
    expect(guestLedgerRes.status).toBe(200);
    const ledger = await guestLedgerRes.json();
    expect(ledger.role).toBe('guest');
    expect(ledger.months).toHaveLength(1);
    const mRow = ledger.months[0];
    expect(mRow.paymentStatus).toBe('paid');
    expect('paymentStatus' in mRow.cells[colHoa.id]).toBe(false);
    expect('paymentStatus' in mRow.cells[colWaterFee.id]).toBe(false);
    expect('paymentStatus' in mRow.cells[colSpecial.id]).toBe(false);
    expect(mRow.documents).toHaveLength(1);
    expect(mRow.paymentProofs).toHaveLength(1);
    expect(mRow.paymentProofs[0].columnIds).toContain(colHoa.id);
    expect(mRow.paymentProofs[0].columnIds).toContain(colWaterFee.id);

    // 8. Guest can download uploaded file; unassigned user gets 403 on ledger & file download
    const guestFileRes = await apiReq(`/files/${uploadedDoc.fileId}`, { cookie: guestCookie });
    expect(guestFileRes.status).toBe(200);

    const unassignedLedgerRes = await apiReq(`/homes/${createdHomeId}/ledger?year=2026`, {
      cookie: unassignedCookie,
    });
    expect(unassignedLedgerRes.status).toBe(403);

    const unassignedFileRes = await apiReq(`/files/${uploadedProof.fileId}`, {
      cookie: unassignedCookie,
    });
    expect(unassignedFileRes.status).toBe(403);
  });

  it('supports correlating number columns with currency columns and enforces correlation rules', async () => {
    // Create two currency columns and two number columns (e.g. Apa rece / Apa calda)
    const coldPriceRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Apa rece pret', dataType: 'currency', isPayable: true },
    });
    expect(coldPriceRes.status).toBe(201);
    const coldPriceCol = (await coldPriceRes.json()).column;

    const hotPriceRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Apa calda pret', dataType: 'currency', isPayable: true },
    });
    expect(hotPriceRes.status).toBe(201);
    const hotPriceCol = (await hotPriceRes.json()).column;

    const coldQtyRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Apa rece',
        dataType: 'number',
        unit: 'm³',
        isPayable: false,
        correlatedCurrencyColumnId: coldPriceCol.id,
      },
    });
    expect(coldQtyRes.status).toBe(201);
    const coldQtyCol = (await coldQtyRes.json()).column;
    expect(coldQtyCol.correlatedCurrencyColumnId).toBe(coldPriceCol.id);

    // Reject correlating a currency column
    const invalidCurrencySource = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Invalid Currency Link',
        dataType: 'currency',
        isPayable: true,
        correlatedCurrencyColumnId: hotPriceCol.id,
      },
    });
    expect(invalidCurrencySource.status).toBe(400);

    // Reject targeting a non-currency column
    const invalidTarget = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Invalid Target',
        dataType: 'number',
        isPayable: false,
        correlatedCurrencyColumnId: coldQtyCol.id,
      },
    });
    expect(invalidTarget.status).toBe(400);

    // Reject correlating a second number column to an already linked currency column
    const duplicateLink = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Apa rece 2',
        dataType: 'number',
        isPayable: false,
        correlatedCurrencyColumnId: coldPriceCol.id,
      },
    });
    expect(duplicateLink.status).toBe(400);

    // Reject malformed UUID
    const malformedUuid = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Bad UUID',
        dataType: 'number',
        isPayable: false,
        correlatedCurrencyColumnId: 'not-a-uuid',
      },
    });
    expect(malformedUuid.status).toBe(400);

    // Create second number column unlinked, then link via PATCH
    const hotQtyRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Apa calda', dataType: 'number', unit: 'm³', isPayable: false },
    });
    expect(hotQtyRes.status).toBe(201);
    const hotQtyCol = (await hotQtyRes.json()).column;
    expect(hotQtyCol.correlatedCurrencyColumnId).toBeNull();

    const patchLinkRes = await apiReq(`/homes/${createdHomeId}/columns/${hotQtyCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { correlatedCurrencyColumnId: hotPriceCol.id },
    });
    expect(patchLinkRes.status).toBe(200);
    expect((await patchLinkRes.json()).column.correlatedCurrencyColumnId).toBe(hotPriceCol.id);

    // Verify GET /columns and GET /ledger expose correlatedCurrencyColumnId
    const colsListRes = await apiReq(`/homes/${createdHomeId}/columns`, { cookie: userCookie });
    expect(colsListRes.status).toBe(200);
    const colsList = (await colsListRes.json()).columns;
    expect(colsList.find((c: { id: string }) => c.id === coldQtyCol.id)?.correlatedCurrencyColumnId).toBe(
      coldPriceCol.id,
    );

    const ledgerRes = await apiReq(`/homes/${createdHomeId}/ledger?year=2026`, { cookie: userCookie });
    expect(ledgerRes.status).toBe(200);
    const ledgerCols = (await ledgerRes.json()).columns;
    expect(ledgerCols.find((c: { id: string }) => c.id === hotQtyCol.id)?.correlatedCurrencyColumnId).toBe(
      hotPriceCol.id,
    );

    // Changing correlated currency column to text clears incoming correlation
    const changeTypeRes = await apiReq(`/homes/${createdHomeId}/columns/${hotPriceCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { dataType: 'text' },
    });
    expect(changeTypeRes.status).toBe(200);

    const colsAfterTypeChange = await (
      await apiReq(`/homes/${createdHomeId}/columns`, { cookie: userCookie })
    ).json();
    expect(
      colsAfterTypeChange.columns.find((c: { id: string }) => c.id === hotQtyCol.id)
        ?.correlatedCurrencyColumnId,
    ).toBeNull();

    // Deleting correlated currency column sets referencing number column's correlation to null
    const deletePriceRes = await apiReq(`/homes/${createdHomeId}/columns/${coldPriceCol.id}`, {
      method: 'DELETE',
      cookie: userCookie,
    });
    expect(deletePriceRes.status).toBe(200);

    const colsAfterDelete = await (
      await apiReq(`/homes/${createdHomeId}/columns`, { cookie: userCookie })
    ).json();
    expect(
      colsAfterDelete.columns.find((c: { id: string }) => c.id === coldQtyCol.id)
        ?.correlatedCurrencyColumnId,
    ).toBeNull();

    // Clear correlation explicitly via PATCH null (re-link first)
    const relinkRes = await apiReq(`/homes/${createdHomeId}/columns/${hotPriceCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { dataType: 'currency' },
    });
    expect(relinkRes.status).toBe(200);
    await apiReq(`/homes/${createdHomeId}/columns/${hotQtyCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { correlatedCurrencyColumnId: hotPriceCol.id },
    });
    const clearPatchRes = await apiReq(`/homes/${createdHomeId}/columns/${hotQtyCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { correlatedCurrencyColumnId: null },
    });
    expect(clearPatchRes.status).toBe(200);
    expect((await clearPatchRes.json()).column.correlatedCurrencyColumnId).toBeNull();
  });

  it('supports consumption reconciliation across years and validates rules', async () => {
    const hotPriceRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: { name: 'Hot Water Fee', dataType: 'currency', isPayable: true },
    });
    expect(hotPriceRes.status).toBe(201);
    const hotPrice = (await hotPriceRes.json()).column;

    // Reject reconcileConsumption without correlated currency column
    const invalidReconcile = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Bad Reconcile',
        dataType: 'number',
        unit: 'm³',
        isPayable: false,
        reconcileConsumption: true,
      },
    });
    expect(invalidReconcile.status).toBe(400);

    // Create reconciled quantity column
    const hotQtyRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Hot Water Qty',
        dataType: 'number',
        unit: 'm³',
        isPayable: false,
        correlatedCurrencyColumnId: hotPrice.id,
        reconcileConsumption: true,
      },
    });
    expect(hotQtyRes.status).toBe(201);
    const hotQty = (await hotQtyRes.json()).column;
    expect(hotQty.reconcileConsumption).toBe(true);

    // Create Dec 2025 (overbilled: 24 billed vs 4 declared @ 720) and Jan 2026 (0 billed vs 4 declared)
    const dec2025Res = await apiReq(`/homes/${createdHomeId}/months`, {
      method: 'POST',
      cookie: userCookie,
      json: { year: 2025, month: 12 },
    });
    expect(dec2025Res.status).toBe(201);
    const dec2025Id = (await dec2025Res.json()).month.id;

    const jan2026Res = await apiReq(`/homes/${createdHomeId}/months`, {
      method: 'POST',
      cookie: userCookie,
      json: { year: 2026, month: 1 },
    });
    expect(jan2026Res.status).toBe(201);
    const jan2026Id = (await jan2026Res.json()).month.id;

    // Reject negative billed or declared values on reconciled columns
    const negBilledRes = await apiReq(
      `/homes/${createdHomeId}/months/${dec2025Id}/cells/${hotQty.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: -2, declaredAmount: 4 },
      },
    );
    expect(negBilledRes.status).toBe(400);

    const negDeclaredRes = await apiReq(
      `/homes/${createdHomeId}/months/${dec2025Id}/cells/${hotQty.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: 24, declaredAmount: -1 },
      },
    );
    expect(negDeclaredRes.status).toBe(400);

    // Save Dec 2025 qty + declared + price
    const decQtySave = await apiReq(
      `/homes/${createdHomeId}/months/${dec2025Id}/cells/${hotQty.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: 24, declaredAmount: 4 },
      },
    );
    expect(decQtySave.status).toBe(200);
    expect((await decQtySave.json()).cell.declaredAmount).toBe('4.00');

    // Omitting declaredAmount on subsequent PUT preserves existing declaredAmount
    const preserveDeclaredSave = await apiReq(
      `/homes/${createdHomeId}/months/${dec2025Id}/cells/${hotQty.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: 24, note: 'Checked meter' },
      },
    );
    expect(preserveDeclaredSave.status).toBe(200);
    expect((await preserveDeclaredSave.json()).cell.declaredAmount).toBe('4.00');

    await apiReq(`/homes/${createdHomeId}/months/${dec2025Id}/cells/${hotPrice.id}`, {
      method: 'PUT',
      cookie: userCookie,
      json: { amount: 720 },
    });

    await apiReq(`/homes/${createdHomeId}/months/${jan2026Id}/cells/${hotQty.id}`, {
      method: 'PUT',
      cookie: userCookie,
      json: { amount: 0, declaredAmount: 4 },
    });

    // Ledger for 2026 reflects cross-year carry-over from Dec 2025
    const ledger2026Res = await apiReq(`/homes/${createdHomeId}/ledger?year=2026`, {
      cookie: userCookie,
    });
    expect(ledger2026Res.status).toBe(200);
    const ledger2026 = await ledger2026Res.json();
    const janRow = ledger2026.months.find((m: { id: string }) => m.id === jan2026Id);
    expect(janRow.reconciliation[hotPrice.id].carryOverPayableQty).toBe(4);
    expect(janRow.reconciliation[hotPrice.id].carryOverPayableAmount).toBe(120);
    expect(janRow.reconciliation[hotPrice.id].runningBalanceQty).toBe(-16);

    const summary = ledger2026.utilitySummaries.find(
      (s: { quantityColumnId: string }) => s.quantityColumnId === hotQty.id,
    );
    expect(summary.totalDeclaredQty).toBe(8);
    expect(summary.totalBilledQty).toBe(24);
    expect(summary.totalPayableAmount).toBe(240);
    expect(summary.remainingOverbilledQty).toBe(16);
    expect(summary.remainingOverbilledAmount).toBe(480);

    // Clearing declaredAmount with null resets it to accepted default
    const clearDeclaredSave = await apiReq(
      `/homes/${createdHomeId}/months/${jan2026Id}/cells/${hotQty.id}`,
      {
        method: 'PUT',
        cookie: userCookie,
        json: { amount: 0, declaredAmount: null },
      },
    );
    expect(clearDeclaredSave.status).toBe(200);
    expect((await clearDeclaredSave.json()).cell.declaredAmount).toBeNull();

    // Deleting correlated currency column resets reconcileConsumption to false
    const delHotPrice = await apiReq(`/homes/${createdHomeId}/columns/${hotPrice.id}`, {
      method: 'DELETE',
      cookie: userCookie,
    });
    expect(delHotPrice.status).toBe(200);
    const colsAfterDel = (
      await (await apiReq(`/homes/${createdHomeId}/columns`, { cookie: userCookie })).json()
    ).columns;
    const updatedHotQty = colsAfterDel.find((c: { id: string }) => c.id === hotQty.id);
    expect(updatedHotQty.correlatedCurrencyColumnId).toBeNull();
    expect(updatedHotQty.reconcileConsumption).toBe(false);
  });

  it('stores, updates, exposes, and clears nonPayableReason for non-payable columns', async () => {
    // 1. Create non-payable column with reason (trimmed)
    const nonPayableRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Direct Electricity Info',
        dataType: 'currency',
        isPayable: false,
        nonPayableReason: '  Paid directly to provider  ',
      },
    });
    expect(nonPayableRes.status).toBe(201);
    const nonPayableCol = (await nonPayableRes.json()).column;
    expect(nonPayableCol.isPayable).toBe(false);
    expect(nonPayableCol.nonPayableReason).toBe('Paid directly to provider');

    // 2. Create payable column with nonPayableReason -> ignored/stored as null
    const payableRes = await apiReq(`/homes/${createdHomeId}/columns`, {
      method: 'POST',
      cookie: userCookie,
      json: {
        name: 'Payable With Ignored Reason',
        dataType: 'currency',
        isPayable: true,
        nonPayableReason: 'Should be ignored',
      },
    });
    expect(payableRes.status).toBe(201);
    const payableCol = (await payableRes.json()).column;
    expect(payableCol.isPayable).toBe(true);
    expect(payableCol.nonPayableReason).toBeNull();

    // 3. GET /columns and GET /ledger expose nonPayableReason
    const colsRes = await apiReq(`/homes/${createdHomeId}/columns`, { cookie: userCookie });
    expect(colsRes.status).toBe(200);
    const cols = (await colsRes.json()).columns;
    expect(cols.find((c: { id: string }) => c.id === nonPayableCol.id)?.nonPayableReason).toBe(
      'Paid directly to provider',
    );

    const ledgerRes = await apiReq(`/homes/${createdHomeId}/ledger?year=2026`, { cookie: userCookie });
    expect(ledgerRes.status).toBe(200);
    const ledgerCols = (await ledgerRes.json()).columns;
    expect(ledgerCols.find((c: { id: string }) => c.id === nonPayableCol.id)?.nonPayableReason).toBe(
      'Paid directly to provider',
    );

    // 4. PATCH updates reason while non-payable, and clears it on whitespace/empty string
    const updateReasonRes = await apiReq(`/homes/${createdHomeId}/columns/${nonPayableCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { nonPayableReason: '  Covered by separate contract  ' },
    });
    expect(updateReasonRes.status).toBe(200);
    expect((await updateReasonRes.json()).column.nonPayableReason).toBe(
      'Covered by separate contract',
    );

    const clearByEmptyRes = await apiReq(`/homes/${createdHomeId}/columns/${nonPayableCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { nonPayableReason: '   ' },
    });
    expect(clearByEmptyRes.status).toBe(200);
    expect((await clearByEmptyRes.json()).column.nonPayableReason).toBeNull();

    // Set a reason again, then switch isPayable to true -> automatically clears reason
    await apiReq(`/homes/${createdHomeId}/columns/${nonPayableCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { nonPayableReason: 'Informational only' },
    });

    const markPayableRes = await apiReq(`/homes/${createdHomeId}/columns/${nonPayableCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { isPayable: true },
    });
    expect(markPayableRes.status).toBe(200);
    const markedPayable = (await markPayableRes.json()).column;
    expect(markedPayable.isPayable).toBe(true);
    expect(markedPayable.nonPayableReason).toBeNull();

    // 6. Switch back to isPayable: false with a new reason -> saves the new reason
    const markNonPayableRes = await apiReq(`/homes/${createdHomeId}/columns/${nonPayableCol.id}`, {
      method: 'PATCH',
      cookie: userCookie,
      json: { isPayable: false, nonPayableReason: 'Re-enabled exemption' },
    });
    expect(markNonPayableRes.status).toBe(200);
    const markedNonPayable = (await markNonPayableRes.json()).column;
    expect(markedNonPayable.isPayable).toBe(false);
    expect(markedNonPayable.nonPayableReason).toBe('Re-enabled exemption');
  });

  it('logs out cleanly', async () => {
    const logoutRes = await apiReq('/auth/logout', {
      method: 'POST',
      cookie: unassignedCookie,
    });
    expect(logoutRes.status).toBe(200);

    const meAfter = await apiReq('/auth/me', { cookie: unassignedCookie });
    expect(meAfter.status).toBe(401);
  });
});

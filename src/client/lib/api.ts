import type {
  AdminHomeDTO,
  AdminUserDTO,
  CellDTO,
  ColumnDTO,
  ColumnDataType,
  DocumentCategory,
  HomeDTO,
  HomeRole,
  LedgerResponse,
  MonthDocumentDTO,
  MonthPaymentStatus,
  PaymentProofDTO,
  UserDTO,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ user: UserDTO }>('/auth/me'),
    login: (email: string, password: string) =>
      request<{ user: UserDTO }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    logout: () =>
      request<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
      }),
  },

  homes: {
    list: () => request<{ homes: HomeDTO[] }>('/homes'),
    update: (homeId: string, payload: { name?: string; address?: string | null; currency?: string }) =>
      request<{ home: Omit<HomeDTO, 'role'> }>(`/homes/${homeId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    ledger: (homeId: string, year?: number) =>
      request<LedgerResponse>(`/homes/${homeId}/ledger${year ? `?year=${year}` : ''}`),
  },

  columns: {
    create: (
      homeId: string,
      payload: {
        name: string;
        dataType: ColumnDataType;
        unit?: string | null;
        isPayable: boolean;
        nonPayableReason?: string | null;
        reconcileConsumption?: boolean;
        correlatedCurrencyColumnId?: string | null;
      },
    ) =>
      request<{ column: ColumnDTO }>(`/homes/${homeId}/columns`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      homeId: string,
      columnId: string,
      payload: {
        name?: string;
        dataType?: ColumnDataType;
        unit?: string | null;
        isPayable?: boolean;
        nonPayableReason?: string | null;
        reconcileConsumption?: boolean;
        correlatedCurrencyColumnId?: string | null;
      },
    ) =>
      request<{ column: ColumnDTO }>(`/homes/${homeId}/columns/${columnId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    reorder: (homeId: string, columnIds: string[]) =>
      request<{ ok: boolean }>(`/homes/${homeId}/columns/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ columnIds }),
      }),
    delete: (homeId: string, columnId: string) =>
      request<{ ok: boolean }>(`/homes/${homeId}/columns/${columnId}`, {
        method: 'DELETE',
      }),
  },

  months: {
    create: (homeId: string, payload: { year: number; month: number; notes?: string | null }) =>
      request<{ month: { id: string } }>(`/homes/${homeId}/months`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      homeId: string,
      monthId: string,
      payload: { notes?: string | null; paymentStatus?: MonthPaymentStatus },
    ) =>
      request<{ month: { id: string; notes: string | null; paymentStatus: MonthPaymentStatus } }>(
        `/homes/${homeId}/months/${monthId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      ),
    delete: (homeId: string, monthId: string) =>
      request<{ ok: boolean }>(`/homes/${homeId}/months/${monthId}`, {
        method: 'DELETE',
      }),
    upsertCell: (
      homeId: string,
      monthId: string,
      columnId: string,
      payload: {
        amount?: string | number | null;
        declaredAmount?: string | number | null;
        textValue?: string | null;
        note?: string | null;
      },
    ) =>
      request<{ cell: CellDTO }>(`/homes/${homeId}/months/${monthId}/cells/${columnId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },

  documents: {
    upload: (
      homeId: string,
      monthId: string,
      payload: { file: File; category: DocumentCategory; caption?: string },
    ) => {
      const form = new FormData();
      form.append('file', payload.file);
      form.append('category', payload.category);
      if (payload.caption) form.append('caption', payload.caption);
      return request<{ document: MonthDocumentDTO }>(`/homes/${homeId}/months/${monthId}/documents`, {
        method: 'POST',
        body: form,
      });
    },
    delete: (homeId: string, docId: string) =>
      request<{ ok: boolean }>(`/homes/${homeId}/documents/${docId}`, {
        method: 'DELETE',
      }),
  },

  payments: {
    upload: (
      homeId: string,
      monthId: string,
      payload: {
        file: File;
        columnIds: string[];
        paidAt?: string;
        amount?: string;
        note?: string;
        markAsPaid?: boolean;
      },
    ) => {
      const form = new FormData();
      form.append('file', payload.file);
      form.append('columnIds', JSON.stringify(payload.columnIds));
      if (payload.paidAt) form.append('paidAt', payload.paidAt);
      if (payload.amount) form.append('amount', payload.amount);
      if (payload.note) form.append('note', payload.note);
      form.append('markAsPaid', String(payload.markAsPaid ?? true));
      return request<{ paymentProof: PaymentProofDTO }>(`/homes/${homeId}/months/${monthId}/payments`, {
        method: 'POST',
        body: form,
      });
    },
    update: (
      homeId: string,
      paymentId: string,
      payload: {
        paidAt?: string | null;
        amount?: string | number | null;
        note?: string | null;
        columnIds?: string[];
      },
    ) =>
      request<{ paymentProof: PaymentProofDTO }>(`/homes/${homeId}/payments/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    delete: (homeId: string, paymentId: string) =>
      request<{ ok: boolean }>(`/homes/${homeId}/payments/${paymentId}`, {
        method: 'DELETE',
      }),
  },

  admin: {
    listUsers: () => request<{ users: AdminUserDTO[] }>('/admin/users'),
    createUser: (payload: { name: string; email: string; password: string; isAdmin: boolean }) =>
      request<{ user: AdminUserDTO }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateUser: (
      userId: string,
      payload: { name?: string; email?: string; password?: string; isAdmin?: boolean },
    ) =>
      request<{ user: UserDTO }>(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    deleteUser: (userId: string) =>
      request<{ ok: boolean }>(`/admin/users/${userId}`, {
        method: 'DELETE',
      }),
    listHomes: () => request<{ homes: AdminHomeDTO[] }>('/admin/homes'),
    createHome: (payload: {
      name: string;
      address?: string | null;
      currency: string;
      seedDefaultColumns: boolean;
    }) =>
      request<{ home: AdminHomeDTO }>('/admin/homes', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateHome: (homeId: string, payload: { name?: string; address?: string | null; currency?: string }) =>
      request<{ home: Omit<AdminHomeDTO, 'members'> }>(`/admin/homes/${homeId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    deleteHome: (homeId: string) =>
      request<{ ok: boolean }>(`/admin/homes/${homeId}`, {
        method: 'DELETE',
      }),
    addHomeMember: (homeId: string, userId: string, role: HomeRole) =>
      request<{ member: unknown }>(`/admin/homes/${homeId}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId, role }),
      }),
    updateHomeMember: (homeId: string, userId: string, role: HomeRole) =>
      request<{ member: unknown }>(`/admin/homes/${homeId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    removeHomeMember: (homeId: string, userId: string) =>
      request<{ ok: boolean }>(`/admin/homes/${homeId}/members/${userId}`, {
        method: 'DELETE',
      }),
  },
};

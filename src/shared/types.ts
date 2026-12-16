export type HomeRole = 'user' | 'guest';
export type EffectiveHomeRole = 'admin' | 'user' | 'guest';

export type ColumnDataType = 'currency' | 'number' | 'text';
export type MonthPaymentStatus = 'unpaid' | 'paid';
export type DocumentCategory = 'water_meter' | 'electricity_meter' | 'hoa_breakdown' | 'other';

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
  createdAt: string;
}

export interface HomeMembershipSummary {
  homeId: string;
  homeName: string;
  role: HomeRole;
}

export interface AdminUserDTO extends UserDTO {
  memberships: HomeMembershipSummary[];
}

export interface HomeDTO {
  id: string;
  name: string;
  address: string | null;
  currency: string;
  role: EffectiveHomeRole;
  createdAt: string;
}

export interface HomeMemberDTO {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: HomeRole;
  createdAt: string;
}

export interface AdminHomeDTO {
  id: string;
  name: string;
  address: string | null;
  currency: string;
  createdAt: string;
  members: HomeMemberDTO[];
}

export interface ColumnDTO {
  id: string;
  homeId: string;
  name: string;
  dataType: ColumnDataType;
  unit: string | null;
  isPayable: boolean;
  nonPayableReason: string | null;
  reconcileConsumption: boolean;
  correlatedCurrencyColumnId: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface CellDTO {
  id: string;
  monthId: string;
  columnId: string;
  amount: string | null;
  declaredAmount: string | null;
  textValue: string | null;
  note: string | null;
  updatedAt: string;
}

export interface MonthDocumentDTO {
  id: string;
  homeId: string;
  monthId: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileUrl: string;
  category: DocumentCategory;
  caption: string | null;
  createdAt: string;
}

export interface PaymentProofDTO {
  id: string;
  homeId: string;
  monthId: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileUrl: string;
  paidAt: string | null;
  amount: string | null;
  note: string | null;
  columnIds: string[];
  createdAt: string;
}

export interface UtilityMonthReconciliationDTO {
  quantityColumnId: string;
  currencyColumnId: string;
  unit: string | null;
  billedQty: number;
  declaredQty: number | null;
  effectiveDeclaredQty: number;
  isAcceptedDefault: boolean;
  billedAmount: number;
  unitPrice: number | null;
  payableFromCurrentBillQty: number;
  payableFromCurrentBillAmount: number;
  carryOverPayableQty: number;
  carryOverPayableAmount: number;
  payableQty: number;
  payableAmount: number;
  notPayableQty: number;
  notPayableAmount: number;
  runningBalanceQty: number; // > 0 unbilled consumption credit; < 0 remaining overbilled qty
}

export interface UtilityReconciliationSummaryDTO {
  quantityColumnId: string;
  quantityColumnName: string;
  currencyColumnId: string;
  currencyColumnName: string;
  unit: string | null;
  totalDeclaredQty: number;
  totalBilledQty: number;
  totalBilledAmount: number;
  totalPayableQty: number;
  totalPayableAmount: number;
  remainingOverbilledQty: number;
  remainingOverbilledAmount: number;
  remainingUnbilledQty: number;
}

export interface MonthRowDTO {
  id: string;
  homeId: string;
  year: number;
  month: number;
  notes: string | null;
  paymentStatus: MonthPaymentStatus;
  createdAt: string;
  cells: Record<string, CellDTO>;
  documents: MonthDocumentDTO[];
  paymentProofs: PaymentProofDTO[];
  reconciliation: Record<string, UtilityMonthReconciliationDTO>;
}

export interface LedgerResponse {
  home: HomeDTO;
  role: EffectiveHomeRole;
  year: number;
  availableYears: number[];
  columns: ColumnDTO[];
  months: MonthRowDTO[];
  utilitySummaries: UtilityReconciliationSummaryDTO[];
}

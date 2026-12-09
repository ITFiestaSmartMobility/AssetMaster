import type {
  ActionType,
  ActivityLog,
  ActivityModule,
  AllocationHistory,
  AppAccount,
  Asset,
  AssetCategory,
  ClientSite,
  Company,
  EmployeeUser,
  MaintenanceLog,
  PurchaseOrder,
  Role,
  Vendor,
} from '../src/types/itam.ts';

export interface AppAccountRecord extends AppAccount {
  PasswordHash: string;
}

export interface ItamDataStore {
  nextIds: {
    company: number;
    account: number;
    category: number;
    asset: number;
    allocation: number;
    maintenance: number;
    vendor: number;
    po: number;
    user: number;
    site: number;
    log: number;
  };
  companies: Company[];
  accounts: AppAccountRecord[];
  categories: AssetCategory[];
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  users: EmployeeUser[];
  sites: ClientSite[];
  assets: Asset[];
  allocationHistory: AllocationHistory[];
  maintenanceLogs: MaintenanceLog[];
  activityLogs: ActivityLog[];
}

export interface AuthTokenPayload {
  accountId: number;
  companyId: number | null;
  role: Role;
  email: string;
  fullName: string;
}

export interface AuthenticatedContext extends AuthTokenPayload {
  activeCompanyId: number | null; // null = Global Overview (Super Admin only)
}

export interface LogEventInput {
  companyId: number | null;
  module: ActivityModule;
  actionType: ActionType;
  performedBy: string;
  entityReference: string;
  summary: string;
}

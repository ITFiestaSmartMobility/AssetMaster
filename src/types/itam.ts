export type Role = 'Super Admin' | 'Admin' | 'IT Technician' | 'Read-Only Viewer';

export type CompanyStatus = 'Active' | 'Suspended';

export type AssetStatus = 'In Stock' | 'Allocated' | 'In Maintenance' | 'Retired';

export type AllocationType = 'None' | 'User' | 'Site';

export type MaintenanceStatus = 'Scheduled' | 'In Progress' | 'Completed';

export type ActivityModule =
  | 'Companies'
  | 'Auth'
  | 'Assets'
  | 'Allocations'
  | 'Maintenance'
  | 'Procurement'
  | 'Masters'
  | 'Reports'
  | 'UserManagement';

export type ActionType =
  | 'LOGIN'
  | 'LOGOUT'
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'ALLOCATE'
  | 'RETURN'
  | 'EXPORT'
  | 'IMPORT'
  | 'SUSPEND';

export interface Company {
  CompanyID: number;
  CompanyCode: string;
  CompanyName: string;
  Industry: string;
  PrimaryContact: string;
  Email: string;
  Status: CompanyStatus;
  CreatedAt: string;
}

export interface AppAccount {
  AccountID: number;
  CompanyID: number | null;
  CompanyName?: string;
  CompanyCode?: string;
  FullName: string;
  Email: string;
  Role: Role;
  IsActive: boolean;
  LastLogin: string | null;
}

export interface AssetCategory {
  CategoryID: number;
  CompanyID: number;
  CategoryName: string;
  Description: string;
  CreatedAt: string;
}

export interface AssetSpecifications {
  cpu?: string;
  ram?: string;
  storage?: string;
  imei?: string;
  os?: string;
  notes?: string;
}

export interface Asset {
  AssetID: number;
  CompanyID: number;
  CompanyName?: string;
  CompanyCode?: string;
  AssetTag: string;
  Category: string;
  Brand: string;
  Model: string;
  SerialNumber: string;
  Specifications: AssetSpecifications;
  PurchaseOrderID: number | null;
  PONumber?: string | null;
  VendorID: number | null;
  VendorName?: string | null;
  PurchaseDate: string;
  PurchasePrice: number;
  WarrantyExpiry: string;
  Status: AssetStatus;
  AllocationType: AllocationType;
  AllocatedUserID: number | null;
  AllocatedUserName?: string | null;
  AllocatedSiteID: number | null;
  AllocatedSiteName?: string | null;
}

export interface AllocationHistory {
  AllocationID: number;
  CompanyID: number;
  AssetID: number;
  AssetTag?: string;
  AssetModel?: string;
  Category?: string;
  AllocationType: 'User' | 'Site';
  AllocatedUserID: number | null;
  AllocatedUserName?: string | null;
  AllocatedSiteID: number | null;
  AllocatedSiteName?: string | null;
  AssignedDate: string;
  ReturnedDate: string | null;
  Remarks: string;
  AssignedBy: string;
}

export interface MaintenanceLog {
  MaintenanceID: number;
  CompanyID: number;
  AssetID: number;
  AssetTag?: string;
  AssetModel?: string;
  Category?: string;
  ServiceVendorID: number | null;
  ServiceVendorName?: string | null;
  MaintenanceDate: string;
  IssueDescription: string;
  WorkPerformed: string;
  Cost: number;
  Status: MaintenanceStatus;
}

export interface Vendor {
  VendorID: number;
  CompanyID: number;
  VendorName: string;
  ContactPerson: string;
  Phone: string;
  Email: string;
  Address: string;
}

export interface PurchaseOrder {
  PurchaseOrderID: number;
  CompanyID: number;
  PONumber: string;
  VendorID: number;
  VendorName?: string;
  OrderDate: string;
  TotalAmount: number;
  Notes: string;
  AssetCount?: number;
}

export interface EmployeeUser {
  UserID: number;
  CompanyID: number;
  EmployeeCode: string;
  FullName: string;
  Department: string;
  Email: string;
  Phone: string;
  IsActive: boolean;
}

export interface ClientSite {
  SiteID: number;
  CompanyID: number;
  SiteCode: string;
  SiteName: string;
  ClientName: string;
  Location: string;
  SiteContact: string;
  IsActive: boolean;
}

export interface ActivityLog {
  LogID: number;
  CompanyID: number | null;
  CompanyName?: string;
  Timestamp: string;
  Module: ActivityModule;
  ActionType: ActionType;
  PerformedBy: string;
  EntityReference: string;
  Summary: string;
}

export interface DashboardSummary {
  totalAssets: number;
  inStock: number;
  allocatedToSites: number;
  allocatedToUsers: number;
  inMaintenance: number;
  retired: number;
  totalMaintenanceSpend: number;
  totalAssetValue: number;
  byCategory: Array<{ category: string; count: number; value: number }>;
  topSites: Array<{ siteId: number; siteName: string; clientName: string; companyName: string; assetCount: number }>;
  recentActivity: ActivityLog[];
}

export interface SiteAllocationReportRow {
  siteId: number;
  companyId: number;
  companyName: string;
  siteCode: string;
  siteName: string;
  clientName: string;
  location: string;
  categoryCounts: Record<string, number>;
  total: number;
}

export interface MaintenanceVsPurchaseRow {
  assetId: number;
  companyId: number;
  companyName: string;
  assetTag: string;
  category: string;
  model: string;
  status: AssetStatus;
  purchasePrice: number;
  totalMaintenanceCost: number;
  repairCount: number;
  costRatioPercent: number;
}

export interface GlobalSearchResult {
  companies: Company[];
  assets: Asset[];
  users: EmployeeUser[];
  sites: ClientSite[];
}

export type PageKey =
  | 'companies'
  | 'dashboard'
  | 'assets'
  | 'allocations'
  | 'maintenance'
  | 'procurement'
  | 'masters'
  | 'reports'
  | 'users';

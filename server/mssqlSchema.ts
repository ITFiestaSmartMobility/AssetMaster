import sql from 'mssql';

let pool: sql.ConnectionPool | null = null;

export function isMssqlConfigured(): boolean {
  return Boolean(
    process.env.DB_SERVER &&
      process.env.DB_USER &&
      process.env.DB_PASSWORD &&
      process.env.DB_NAME
  );
}

export async function initMssqlPool(): Promise<sql.ConnectionPool | null> {
  if (!isMssqlConfigured()) {
    return null;
  }
  if (pool && pool.connected) {
    return pool;
  }
  const parsedPort = process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined;
  const config: sql.config = {
    server: process.env.DB_SERVER as string,
    ...(parsedPort && Number.isInteger(parsedPort) && parsedPort > 0 ? { port: parsedPort } : {}),
    user: process.env.DB_USER as string,
    password: process.env.DB_PASSWORD as string,
    database: process.env.DB_NAME as string,
    options: {
      encrypt: process.env.DB_ENCRYPT !== 'false',
      trustServerCertificate: process.env.DB_TRUST_CERT === 'true',
    },
    pool: {
      max: 15,
      min: 1,
      idleTimeoutMillis: 30000,
    },
  };

  try {
    pool = await new sql.ConnectionPool(config).connect();
    await ensureMssqlSchema(pool);
    return pool;
  } catch (err) {
    console.warn(
      '[AssetCore DB] MS SQL Server connection failed; falling back to local JSON persistence.',
      err instanceof Error ? err.message : err
    );
    pool = null;
    return null;
  }
}

export function getMssqlPool(): sql.ConnectionPool | null {
  return pool && pool.connected ? pool : null;
}

/**
 * Parameterized MS SQL query helper — prevents SQL injection by binding all parameters safely.
 */
export async function executeMssqlQuery<T = Record<string, unknown>>(
  queryText: string,
  params: Record<string, unknown> = {}
): Promise<T[]> {
  const activePool = getMssqlPool();
  if (!activePool) {
    throw new Error('MS SQL connection pool is not active');
  }
  const req = activePool.request();
  for (const [key, value] of Object.entries(params)) {
    req.input(key, value === undefined ? null : value);
  }
  const result = await req.query<T>(queryText);
  return result.recordset ?? [];
}

async function ensureMssqlSchema(activePool: sql.ConnectionPool): Promise<void> {
  const schemaBatches = [
    `IF OBJECT_ID('dbo.Companies', 'U') IS NULL
     CREATE TABLE dbo.Companies (
       CompanyID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyCode NVARCHAR(24) NOT NULL UNIQUE,
       CompanyName NVARCHAR(160) NOT NULL,
       Industry NVARCHAR(120) NOT NULL,
       PrimaryContact NVARCHAR(120) NOT NULL,
       Email NVARCHAR(160) NOT NULL,
       Status NVARCHAR(24) NOT NULL DEFAULT 'Active',
       CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
       CONSTRAINT CK_Companies_Status CHECK (Status IN ('Active', 'Suspended'))
     );`,
    `IF OBJECT_ID('dbo.AppAccounts', 'U') IS NULL
     CREATE TABLE dbo.AppAccounts (
       AccountID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       FullName NVARCHAR(140) NOT NULL,
       Email NVARCHAR(160) NOT NULL UNIQUE,
       PasswordHash NVARCHAR(256) NOT NULL,
       Role NVARCHAR(40) NOT NULL,
       IsActive BIT NOT NULL DEFAULT 1,
       LastLogin DATETIME2 NULL,
       CONSTRAINT CK_AppAccounts_Role CHECK (
         Role IN ('Super Admin', 'Admin', 'IT Technician', 'Read-Only Viewer')
       ),
       CONSTRAINT CK_AppAccounts_TenantScope CHECK (
         (Role = 'Super Admin' AND CompanyID IS NULL) OR
         (Role <> 'Super Admin' AND CompanyID IS NOT NULL)
       )
     );`,
    `IF OBJECT_ID('dbo.AssetCategories', 'U') IS NULL
     CREATE TABLE dbo.AssetCategories (
       CategoryID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       CategoryName NVARCHAR(80) NOT NULL,
       Description NVARCHAR(250) NOT NULL DEFAULT '',
       CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
       CONSTRAINT UQ_AssetCategories_CompanyName UNIQUE (CompanyID, CategoryName)
     );`,
    `IF OBJECT_ID('dbo.Vendors', 'U') IS NULL
     CREATE TABLE dbo.Vendors (
       VendorID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       VendorName NVARCHAR(160) NOT NULL,
       ContactPerson NVARCHAR(120) NOT NULL,
       Phone NVARCHAR(40) NOT NULL DEFAULT '',
       Email NVARCHAR(160) NOT NULL,
       Address NVARCHAR(250) NOT NULL DEFAULT ''
     );`,
    `IF OBJECT_ID('dbo.PurchaseOrders', 'U') IS NULL
     CREATE TABLE dbo.PurchaseOrders (
       PurchaseOrderID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       PONumber NVARCHAR(64) NOT NULL,
       VendorID INT NOT NULL FOREIGN KEY REFERENCES dbo.Vendors(VendorID),
       OrderDate DATE NOT NULL,
       TotalAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
       Notes NVARCHAR(500) NOT NULL DEFAULT '',
       CONSTRAINT UQ_PurchaseOrders_CompanyPO UNIQUE (CompanyID, PONumber)
     );`,
    `IF OBJECT_ID('dbo.Users', 'U') IS NULL
     CREATE TABLE dbo.Users (
       UserID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       EmployeeCode NVARCHAR(40) NOT NULL,
       FullName NVARCHAR(140) NOT NULL,
       Department NVARCHAR(100) NOT NULL,
       Email NVARCHAR(160) NOT NULL,
       Phone NVARCHAR(40) NOT NULL DEFAULT '',
       IsActive BIT NOT NULL DEFAULT 1,
       CONSTRAINT UQ_Users_CompanyEmpCode UNIQUE (CompanyID, EmployeeCode)
     );`,
    `IF OBJECT_ID('dbo.ClientSites', 'U') IS NULL
     CREATE TABLE dbo.ClientSites (
       SiteID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       SiteCode NVARCHAR(40) NOT NULL,
       SiteName NVARCHAR(160) NOT NULL,
       ClientName NVARCHAR(160) NOT NULL,
       Location NVARCHAR(160) NOT NULL,
       SiteContact NVARCHAR(160) NOT NULL DEFAULT '',
       IsActive BIT NOT NULL DEFAULT 1,
       CONSTRAINT UQ_ClientSites_CompanySiteCode UNIQUE (CompanyID, SiteCode)
     );`,
    `IF OBJECT_ID('dbo.Assets', 'U') IS NULL
     CREATE TABLE dbo.Assets (
       AssetID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       AssetTag NVARCHAR(60) NOT NULL,
       Category NVARCHAR(80) NOT NULL,
       Brand NVARCHAR(80) NOT NULL,
       Model NVARCHAR(120) NOT NULL,
       SerialNumber NVARCHAR(120) NOT NULL UNIQUE,
       SpecificationsJson NVARCHAR(MAX) NOT NULL DEFAULT '{}',
       PurchaseOrderID INT NULL FOREIGN KEY REFERENCES dbo.PurchaseOrders(PurchaseOrderID),
       VendorID INT NULL FOREIGN KEY REFERENCES dbo.Vendors(VendorID),
       PurchaseDate DATE NOT NULL,
       PurchasePrice DECIMAL(14,2) NOT NULL DEFAULT 0,
       WarrantyExpiry DATE NULL,
       Status NVARCHAR(32) NOT NULL DEFAULT 'In Stock',
       AllocationType NVARCHAR(16) NOT NULL DEFAULT 'None',
       AllocatedUserID INT NULL FOREIGN KEY REFERENCES dbo.Users(UserID),
       AllocatedSiteID INT NULL FOREIGN KEY REFERENCES dbo.ClientSites(SiteID),
       CONSTRAINT UQ_Assets_CompanyTag UNIQUE (CompanyID, AssetTag),
       CONSTRAINT CK_Assets_Status CHECK (
         Status IN ('In Stock', 'Allocated', 'In Maintenance', 'Retired')
       ),
       CONSTRAINT CK_Assets_ExclusiveAllocation CHECK (
         (AllocationType = 'None' AND AllocatedUserID IS NULL AND AllocatedSiteID IS NULL) OR
         (AllocationType = 'User' AND AllocatedUserID IS NOT NULL AND AllocatedSiteID IS NULL) OR
         (AllocationType = 'Site' AND AllocatedSiteID IS NOT NULL AND AllocatedUserID IS NULL)
       )
     );`,
    `IF OBJECT_ID('dbo.AllocationHistory', 'U') IS NULL
     CREATE TABLE dbo.AllocationHistory (
       AllocationID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       AssetID INT NOT NULL FOREIGN KEY REFERENCES dbo.Assets(AssetID),
       AllocationType NVARCHAR(16) NOT NULL,
       AllocatedUserID INT NULL FOREIGN KEY REFERENCES dbo.Users(UserID),
       AllocatedSiteID INT NULL FOREIGN KEY REFERENCES dbo.ClientSites(SiteID),
       AssignedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
       ReturnedDate DATETIME2 NULL,
       Remarks NVARCHAR(500) NOT NULL DEFAULT '',
       AssignedBy NVARCHAR(160) NOT NULL,
       CONSTRAINT CK_AllocationHistory_Type CHECK (
         (AllocationType = 'User' AND AllocatedUserID IS NOT NULL AND AllocatedSiteID IS NULL) OR
         (AllocationType = 'Site' AND AllocatedSiteID IS NOT NULL AND AllocatedUserID IS NULL)
       )
     );`,
    `IF OBJECT_ID('dbo.MaintenanceLogs', 'U') IS NULL
     CREATE TABLE dbo.MaintenanceLogs (
       MaintenanceID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NOT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       AssetID INT NOT NULL FOREIGN KEY REFERENCES dbo.Assets(AssetID),
       ServiceVendorID INT NULL FOREIGN KEY REFERENCES dbo.Vendors(VendorID),
       MaintenanceDate DATE NOT NULL,
       IssueDescription NVARCHAR(500) NOT NULL,
       WorkPerformed NVARCHAR(500) NOT NULL DEFAULT '',
       Cost DECIMAL(14,2) NOT NULL DEFAULT 0,
       Status NVARCHAR(32) NOT NULL DEFAULT 'Scheduled',
       CONSTRAINT CK_MaintenanceLogs_Status CHECK (
         Status IN ('Scheduled', 'In Progress', 'Completed')
       )
     );`,
    `IF OBJECT_ID('dbo.ActivityLogs', 'U') IS NULL
     CREATE TABLE dbo.ActivityLogs (
       LogID INT IDENTITY(1,1) PRIMARY KEY,
       CompanyID INT NULL FOREIGN KEY REFERENCES dbo.Companies(CompanyID),
       [Timestamp] DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
       Module NVARCHAR(48) NOT NULL,
       ActionType NVARCHAR(32) NOT NULL,
       PerformedBy NVARCHAR(160) NOT NULL,
       EntityReference NVARCHAR(160) NOT NULL,
       Summary NVARCHAR(600) NOT NULL
     );`,
    `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Assets_Company_Status' AND object_id = OBJECT_ID('dbo.Assets'))
     CREATE NONCLUSTERED INDEX IX_Assets_Company_Status ON dbo.Assets (CompanyID, Status, AllocationType);`,
    `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AllocationHistory_Company_Asset' AND object_id = OBJECT_ID('dbo.AllocationHistory'))
     CREATE NONCLUSTERED INDEX IX_AllocationHistory_Company_Asset ON dbo.AllocationHistory (CompanyID, AssetID, ReturnedDate);`,
    `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_MaintenanceLogs_Company_Date' AND object_id = OBJECT_ID('dbo.MaintenanceLogs'))
     CREATE NONCLUSTERED INDEX IX_MaintenanceLogs_Company_Date ON dbo.MaintenanceLogs (CompanyID, MaintenanceDate DESC);`,
    `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ActivityLogs_Company_Module_Time' AND object_id = OBJECT_ID('dbo.ActivityLogs'))
     CREATE NONCLUSTERED INDEX IX_ActivityLogs_Company_Module_Time ON dbo.ActivityLogs (CompanyID, Module, [Timestamp] DESC);`,
  ];

  for (const ddl of schemaBatches) {
    await activePool.request().query(ddl);
  }
}

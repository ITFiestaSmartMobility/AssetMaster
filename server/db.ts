import fs from 'node:fs';
import path from 'node:path';
import {
  executeMssqlQuery,
  getMssqlPool,
  initMssqlPool,
  isMssqlConfigured,
} from './mssqlSchema.ts';
import { createEmptyStore, DEFAULT_CATEGORIES } from './seedData.ts';
import { hashPassword } from './security.ts';
import type { AppAccountRecord, ItamDataStore, LogEventInput } from './types.ts';
import type {
  ActivityLog,
  AllocationHistory,
  AppAccount,
  Asset,
  AssetCategory,
  AssetSpecifications,
  ClientSite,
  Company,
  EmployeeUser,
  MaintenanceLog,
  PurchaseOrder,
  Role,
  Vendor,
} from '../src/types/itam.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'itam-store.json');

interface MssqlAssetRow {
  AssetID: number;
  CompanyID: number;
  CompanyName?: string;
  CompanyCode?: string;
  AssetTag: string;
  Category: string;
  Brand: string;
  Model: string;
  SerialNumber: string;
  SpecificationsJson: string;
  PurchaseOrderID: number | null;
  PONumber?: string | null;
  VendorID: number | null;
  VendorName?: string | null;
  PurchaseDate: Date | string;
  PurchasePrice: number;
  WarrantyExpiry: Date | string | null;
  Status: Asset['Status'];
  AllocationType: Asset['AllocationType'];
  AllocatedUserID: number | null;
  AllocatedUserName?: string | null;
  AllocatedSiteID: number | null;
  AllocatedSiteName?: string | null;
}

function toIsoDate(val: Date | string | null | undefined): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTimestamp(val: Date | string | null | undefined): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function parseSpecs(json: string | null | undefined): AssetSpecifications {
  if (!json) return {};
  try {
    return JSON.parse(json) as AssetSpecifications;
  } catch {
    return {};
  }
}

class DataService {
  private store: ItamDataStore;
  private initialized = false;

  constructor() {
    this.store = createEmptyStore();
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    if (isMssqlConfigured()) {
      await initMssqlPool();
    }

    if (!getMssqlPool()) {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(STORE_FILE)) {
        try {
          const raw = fs.readFileSync(STORE_FILE, 'utf8');
          const parsed = JSON.parse(raw) as ItamDataStore;
          if (parsed && Array.isArray(parsed.companies) && Array.isArray(parsed.accounts)) {
            this.store = parsed;
          } else {
            this.persist();
          }
        } catch {
          this.persist();
        }
      } else {
        this.persist();
      }
    }

    await this.syncEnvSuperAdmin();
    this.initialized = true;
  }

  getPersistenceMode(): 'mssql' | 'preview-json' {
    return getMssqlPool() ? 'mssql' : 'preview-json';
  }

  private get useMssql(): boolean {
    return Boolean(getMssqlPool());
  }

  private persist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(this.store, null, 2), 'utf8');
    } catch (err) {
      console.error('[AssetCore DB] Failed to persist JSON store:', err);
    }
  }

  /**
   * If SUPER_ADMIN_EMAIL & SUPER_ADMIN_PASSWORD are configured in server env,
   * ensure that Super Admin account exists and has the configured password hash.
   */
  private async syncEnvSuperAdmin(): Promise<void> {
    const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const envPass = process.env.SUPER_ADMIN_PASSWORD;
    if (!envEmail || !envPass || envPass.length < 6) return;

    const existing = await this.findAccountByEmail(envEmail);
    const passwordHash = hashPassword(envPass);

    if (this.useMssql) {
      if (existing) {
        await executeMssqlQuery(
          `UPDATE dbo.AppAccounts
           SET PasswordHash = @PasswordHash, Role = 'Super Admin', CompanyID = NULL, IsActive = 1
           WHERE AccountID = @AccountID`,
          { AccountID: existing.AccountID, PasswordHash: passwordHash }
        );
      } else {
        await executeMssqlQuery(
          `INSERT INTO dbo.AppAccounts (CompanyID, FullName, Email, PasswordHash, Role, IsActive)
           VALUES (NULL, @FullName, @Email, @PasswordHash, 'Super Admin', 1)`,
          { FullName: 'Platform Super Admin', Email: envEmail, PasswordHash: passwordHash }
        );
      }
      return;
    }

    if (existing) {
      existing.PasswordHash = passwordHash;
      existing.Role = 'Super Admin';
      existing.CompanyID = null;
      existing.IsActive = true;
    } else {
      this.store.accounts.push({
        AccountID: this.store.nextIds.account++,
        CompanyID: null,
        FullName: 'Platform Super Admin',
        Email: envEmail,
        PasswordHash: passwordHash,
        Role: 'Super Admin',
        IsActive: true,
        LastLogin: null,
      });
    }
    this.persist();
  }

  async needsBootstrap(): Promise<boolean> {
    if (process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD) {
      return false;
    }
    if (this.useMssql) {
      const rows = await executeMssqlQuery<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM dbo.AppAccounts WHERE Role = 'Super Admin'`
      );
      return (rows[0]?.cnt ?? 0) === 0;
    }
    return !this.store.accounts.some((a) => a.Role === 'Super Admin');
  }

  async bootstrapSuperAdmin(payload: {
    FullName: string;
    Email: string;
    Password: string;
  }): Promise<AppAccount> {
    const needed = await this.needsBootstrap();
    if (!needed) {
      throw new Error('Platform Super Admin has already been configured.');
    }
    const email = payload.Email.trim().toLowerCase();
    const account = await this.createAccount(
      {
        CompanyID: null,
        FullName: payload.FullName,
        Email: email,
        Password: payload.Password,
        Role: 'Super Admin',
        IsActive: true,
      },
      `${payload.FullName.trim()} (Super Admin)`
    );
    return account;
  }

  // ==================== AUDIT LOGGING ====================
  async logActivity(input: LogEventInput): Promise<ActivityLog> {
    if (this.useMssql) {
      const rows = await executeMssqlQuery<ActivityLog>(
        `INSERT INTO dbo.ActivityLogs (CompanyID, Module, ActionType, PerformedBy, EntityReference, Summary)
         OUTPUT INSERTED.LogID, INSERTED.CompanyID, INSERTED.[Timestamp], INSERTED.Module,
                INSERTED.ActionType, INSERTED.PerformedBy, INSERTED.EntityReference, INSERTED.Summary
         VALUES (@CompanyID, @Module, @ActionType, @PerformedBy, @EntityReference, @Summary)`,
        {
          CompanyID: input.companyId,
          Module: input.module,
          ActionType: input.actionType,
          PerformedBy: input.performedBy,
          EntityReference: input.entityReference,
          Summary: input.summary,
        }
      );
      const inserted = rows[0];
      const company = inserted.CompanyID ? await this.getCompanyById(inserted.CompanyID) : undefined;
      return {
        ...inserted,
        Timestamp: toIsoTimestamp(inserted.Timestamp),
        CompanyName: company?.CompanyName ?? 'Global Platform',
      };
    }

    const company = input.companyId
      ? this.store.companies.find((c) => c.CompanyID === input.companyId)
      : undefined;
    const entry: ActivityLog = {
      LogID: this.store.nextIds.log++,
      CompanyID: input.companyId,
      CompanyName: company ? company.CompanyName : 'Global Platform',
      Timestamp: new Date().toISOString(),
      Module: input.module,
      ActionType: input.actionType,
      PerformedBy: input.performedBy,
      EntityReference: input.entityReference,
      Summary: input.summary,
    };
    this.store.activityLogs.unshift(entry);
    if (this.store.activityLogs.length > 5000) {
      this.store.activityLogs.length = 5000;
    }
    this.persist();
    return entry;
  }

  async getActivityLogs(
    companyScope: number | null,
    filters?: { module?: string; actionType?: string; search?: string }
  ): Promise<ActivityLog[]> {
    if (this.useMssql) {
      const clauses: string[] = [];
      const params: Record<string, unknown> = {};
      if (companyScope !== null) {
        clauses.push('l.CompanyID = @CompanyID');
        params.CompanyID = companyScope;
      }
      if (filters?.actionType && filters.actionType !== 'ALL') {
        clauses.push('l.ActionType = @ActionType');
        params.ActionType = filters.actionType;
      }
      if (filters?.module && filters.module !== 'ALL') {
        const mods = filters.module.split(',').map((m) => m.trim());
        const placeholders = mods.map((m, idx) => {
          const key = `Mod${idx}`;
          params[key] = m;
          return `@${key}`;
        });
        clauses.push(`l.Module IN (${placeholders.join(',')})`);
      }
      if (filters?.search && filters.search.trim()) {
        clauses.push(
          `(l.Summary LIKE @Search OR l.EntityReference LIKE @Search OR l.PerformedBy LIKE @Search OR l.Module LIKE @Search)`
        );
        params.Search = `%${filters.search.trim()}%`;
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await executeMssqlQuery<ActivityLog>(
        `SELECT TOP 500 l.LogID, l.CompanyID, c.CompanyName, l.[Timestamp],
                l.Module, l.ActionType, l.PerformedBy, l.EntityReference, l.Summary
         FROM dbo.ActivityLogs l
         LEFT JOIN dbo.Companies c ON c.CompanyID = l.CompanyID
         ${where}
         ORDER BY l.[Timestamp] DESC, l.LogID DESC`,
        params
      );
      return rows.map((r) => ({
        ...r,
        Timestamp: toIsoTimestamp(r.Timestamp),
        CompanyName: r.CompanyName ?? 'Global Platform',
      }));
    }

    let items = this.store.activityLogs;
    if (companyScope !== null) {
      items = items.filter((l) => l.CompanyID === companyScope);
    }
    if (filters?.module && filters.module !== 'ALL') {
      const modules = filters.module.split(',').map((m) => m.trim());
      items = items.filter((l) => modules.includes(l.Module));
    }
    if (filters?.actionType && filters.actionType !== 'ALL') {
      items = items.filter((l) => l.ActionType === filters.actionType);
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (l) =>
          l.Summary.toLowerCase().includes(q) ||
          l.EntityReference.toLowerCase().includes(q) ||
          l.PerformedBy.toLowerCase().includes(q) ||
          l.Module.toLowerCase().includes(q)
      );
    }
    return items.map((l) => {
      const company = l.CompanyID
        ? this.store.companies.find((c) => c.CompanyID === l.CompanyID)
        : undefined;
      return {
        ...l,
        CompanyName: company ? company.CompanyName : 'Global Platform',
      };
    });
  }

  // ==================== COMPANIES (TENANTS) ====================
  async getCompanies(): Promise<Company[]> {
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Company>(
        `SELECT CompanyID, CompanyCode, CompanyName, Industry, PrimaryContact, Email, Status, CreatedAt
         FROM dbo.Companies ORDER BY CompanyID ASC`
      );
      return rows.map((c) => ({ ...c, CreatedAt: toIsoTimestamp(c.CreatedAt) }));
    }
    return [...this.store.companies];
  }

  async getCompanyById(companyId: number): Promise<Company | undefined> {
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Company>(
        `SELECT CompanyID, CompanyCode, CompanyName, Industry, PrimaryContact, Email, Status, CreatedAt
         FROM dbo.Companies WHERE CompanyID = @CompanyID`,
        { CompanyID: companyId }
      );
      if (!rows[0]) return undefined;
      return { ...rows[0], CreatedAt: toIsoTimestamp(rows[0].CreatedAt) };
    }
    return this.store.companies.find((c) => c.CompanyID === companyId);
  }

  async createCompany(
    payload: {
      CompanyCode: string;
      CompanyName: string;
      Industry: string;
      PrimaryContact: string;
      Email: string;
      adminAccount?: { FullName: string; Email: string; Password: string };
    },
    performedBy: string
  ): Promise<{ company: Company; createdAdmin?: AppAccount }> {
    const code = payload.CompanyCode.trim().toUpperCase();
    const existingCompanies = await this.getCompanies();
    if (existingCompanies.some((c) => c.CompanyCode.toUpperCase() === code)) {
      throw new Error(`Company code "${code}" already exists.`);
    }
    if (payload.adminAccount?.Email?.trim()) {
      const existingAcc = await this.findAccountByEmail(payload.adminAccount.Email);
      if (existingAcc) {
        throw new Error(`Admin email "${payload.adminAccount.Email}" is already registered.`);
      }
    }

    let company: Company;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Company>(
        `INSERT INTO dbo.Companies (CompanyCode, CompanyName, Industry, PrimaryContact, Email, Status)
         OUTPUT INSERTED.*
         VALUES (@CompanyCode, @CompanyName, @Industry, @PrimaryContact, @Email, 'Active')`,
        {
          CompanyCode: code,
          CompanyName: payload.CompanyName.trim(),
          Industry: payload.Industry.trim(),
          PrimaryContact: payload.PrimaryContact.trim(),
          Email: payload.Email.trim(),
        }
      );
      company = { ...rows[0], CreatedAt: toIsoTimestamp(rows[0].CreatedAt) };

      for (const def of DEFAULT_CATEGORIES) {
        await executeMssqlQuery(
          `INSERT INTO dbo.AssetCategories (CompanyID, CategoryName, Description)
           VALUES (@CompanyID, @CategoryName, @Description)`,
          {
            CompanyID: company.CompanyID,
            CategoryName: def.name,
            Description: def.description,
          }
        );
      }
    } else {
      company = {
        CompanyID: this.store.nextIds.company++,
        CompanyCode: code,
        CompanyName: payload.CompanyName.trim(),
        Industry: payload.Industry.trim(),
        PrimaryContact: payload.PrimaryContact.trim(),
        Email: payload.Email.trim(),
        Status: 'Active',
        CreatedAt: new Date().toISOString(),
      };
      this.store.companies.push(company);

      for (const def of DEFAULT_CATEGORIES) {
        this.store.categories.push({
          CategoryID: this.store.nextIds.category++,
          CompanyID: company.CompanyID,
          CategoryName: def.name,
          Description: def.description,
          CreatedAt: new Date().toISOString(),
        });
      }
      this.persist();
    }

    let createdAdmin: AppAccount | undefined;
    if (payload.adminAccount && payload.adminAccount.Email.trim() && payload.adminAccount.Password) {
      createdAdmin = await this.createAccount(
        {
          CompanyID: company.CompanyID,
          FullName: payload.adminAccount.FullName.trim(),
          Email: payload.adminAccount.Email.trim().toLowerCase(),
          Password: payload.adminAccount.Password,
          Role: 'Admin',
          IsActive: true,
        },
        performedBy
      );
    }

    await this.logActivity({
      companyId: company.CompanyID,
      module: 'Companies',
      actionType: 'CREATE',
      performedBy,
      entityReference: company.CompanyCode,
      summary: `Onboarded new tenant company ${company.CompanyName} (${company.CompanyCode})`,
    });

    return { company, createdAdmin };
  }

  async updateCompany(
    companyId: number,
    updates: Partial<Pick<Company, 'CompanyName' | 'Industry' | 'PrimaryContact' | 'Email' | 'Status'>>,
    performedBy: string
  ): Promise<Company> {
    const current = await this.getCompanyById(companyId);
    if (!current) throw new Error('Company not found');
    const nextStatus = updates.Status ?? current.Status;

    let updated: Company;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Company>(
        `UPDATE dbo.Companies
         SET CompanyName = @CompanyName, Industry = @Industry, PrimaryContact = @PrimaryContact,
             Email = @Email, Status = @Status
         OUTPUT INSERTED.*
         WHERE CompanyID = @CompanyID`,
        {
          CompanyID: companyId,
          CompanyName: updates.CompanyName?.trim() ?? current.CompanyName,
          Industry: updates.Industry?.trim() ?? current.Industry,
          PrimaryContact: updates.PrimaryContact?.trim() ?? current.PrimaryContact,
          Email: updates.Email?.trim() ?? current.Email,
          Status: nextStatus,
        }
      );
      updated = { ...rows[0], CreatedAt: toIsoTimestamp(rows[0].CreatedAt) };
    } else {
      const idx = this.store.companies.findIndex((c) => c.CompanyID === companyId);
      updated = {
        ...current,
        CompanyName: updates.CompanyName?.trim() ?? current.CompanyName,
        Industry: updates.Industry?.trim() ?? current.Industry,
        PrimaryContact: updates.PrimaryContact?.trim() ?? current.PrimaryContact,
        Email: updates.Email?.trim() ?? current.Email,
        Status: nextStatus,
      };
      this.store.companies[idx] = updated;
      this.persist();
    }

    const actionType =
      updates.Status && updates.Status !== current.Status && updates.Status === 'Suspended'
        ? 'SUSPEND'
        : 'UPDATE';
    await this.logActivity({
      companyId: updated.CompanyID,
      module: 'Companies',
      actionType,
      performedBy,
      entityReference: updated.CompanyCode,
      summary:
        updates.Status && updates.Status !== current.Status
          ? `Changed tenant ${updated.CompanyName} status from ${current.Status} to ${updated.Status}`
          : `Updated tenant profile for ${updated.CompanyName} (${updated.CompanyCode})`,
    });

    return updated;
  }

  // ==================== AUTH & APP ACCOUNTS ====================
  async findAccountByEmail(email: string): Promise<AppAccountRecord | undefined> {
    const normalized = email.trim().toLowerCase();
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AppAccountRecord>(
        `SELECT a.AccountID, a.CompanyID, c.CompanyName, c.CompanyCode, a.FullName, a.Email,
                a.PasswordHash, a.Role, a.IsActive, a.LastLogin
         FROM dbo.AppAccounts a
         LEFT JOIN dbo.Companies c ON c.CompanyID = a.CompanyID
         WHERE LOWER(a.Email) = @Email`,
        { Email: normalized }
      );
      if (!rows[0]) return undefined;
      return {
        ...rows[0],
        IsActive: Boolean(rows[0].IsActive),
        LastLogin: rows[0].LastLogin ? toIsoTimestamp(rows[0].LastLogin) : null,
      };
    }
    return this.store.accounts.find((a) => a.Email.toLowerCase() === normalized);
  }

  async findAccountById(accountId: number): Promise<AppAccountRecord | undefined> {
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AppAccountRecord>(
        `SELECT a.AccountID, a.CompanyID, c.CompanyName, c.CompanyCode, a.FullName, a.Email,
                a.PasswordHash, a.Role, a.IsActive, a.LastLogin
         FROM dbo.AppAccounts a
         LEFT JOIN dbo.Companies c ON c.CompanyID = a.CompanyID
         WHERE a.AccountID = @AccountID`,
        { AccountID: accountId }
      );
      if (!rows[0]) return undefined;
      return {
        ...rows[0],
        IsActive: Boolean(rows[0].IsActive),
        LastLogin: rows[0].LastLogin ? toIsoTimestamp(rows[0].LastLogin) : null,
      };
    }
    return this.store.accounts.find((a) => a.AccountID === accountId);
  }

  async recordLogin(accountId: number): Promise<void> {
    if (this.useMssql) {
      await executeMssqlQuery(
        `UPDATE dbo.AppAccounts SET LastLogin = SYSUTCDATETIME() WHERE AccountID = @AccountID`,
        { AccountID: accountId }
      );
      return;
    }
    const acc = this.store.accounts.find((a) => a.AccountID === accountId);
    if (acc) {
      acc.LastLogin = new Date().toISOString();
      this.persist();
    }
  }

  async toSafeAccount(record: AppAccountRecord): Promise<AppAccount> {
    const { PasswordHash: _hidden, ...rest } = record;
    const company = record.CompanyID ? await this.getCompanyById(record.CompanyID) : undefined;
    return {
      ...rest,
      CompanyName: company?.CompanyName ?? 'Global Platform',
      CompanyCode: company?.CompanyCode ?? 'GLOBAL',
    };
  }

  async getAccounts(companyScope: number | null): Promise<AppAccount[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE a.CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<AppAccount>(
        `SELECT a.AccountID, a.CompanyID, c.CompanyName, c.CompanyCode, a.FullName, a.Email,
                a.Role, a.IsActive, a.LastLogin
         FROM dbo.AppAccounts a
         LEFT JOIN dbo.Companies c ON c.CompanyID = a.CompanyID
         ${where}
         ORDER BY a.AccountID ASC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((r) => ({
        ...r,
        IsActive: Boolean(r.IsActive),
        CompanyName: r.CompanyName ?? 'Global Platform',
        CompanyCode: r.CompanyCode ?? 'GLOBAL',
        LastLogin: r.LastLogin ? toIsoTimestamp(r.LastLogin) : null,
      }));
    }

    let list = this.store.accounts;
    if (companyScope !== null) {
      list = list.filter((a) => a.CompanyID === companyScope);
    }
    return Promise.all(list.map((a) => this.toSafeAccount(a)));
  }

  async createAccount(
    payload: {
      CompanyID: number | null;
      FullName: string;
      Email: string;
      Password: string;
      Role: Role;
      IsActive?: boolean;
    },
    performedBy: string
  ): Promise<AppAccount> {
    const email = payload.Email.trim().toLowerCase();
    const existing = await this.findAccountByEmail(email);
    if (existing) {
      throw new Error(`Account email "${email}" already exists.`);
    }
    if (payload.Role !== 'Super Admin' && !payload.CompanyID) {
      throw new Error('Tenant-level roles must belong to a valid company.');
    }

    const companyId = payload.Role === 'Super Admin' ? null : payload.CompanyID;
    const passwordHash = hashPassword(payload.Password);
    const isActive = payload.IsActive ?? true;

    let record: AppAccountRecord;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AppAccountRecord>(
        `INSERT INTO dbo.AppAccounts (CompanyID, FullName, Email, PasswordHash, Role, IsActive)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @FullName, @Email, @PasswordHash, @Role, @IsActive)`,
        {
          CompanyID: companyId,
          FullName: payload.FullName.trim(),
          Email: email,
          PasswordHash: passwordHash,
          Role: payload.Role,
          IsActive: isActive ? 1 : 0,
        }
      );
      record = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      record = {
        AccountID: this.store.nextIds.account++,
        CompanyID: companyId,
        FullName: payload.FullName.trim(),
        Email: email,
        PasswordHash: passwordHash,
        Role: payload.Role,
        IsActive: isActive,
        LastLogin: null,
      };
      this.store.accounts.push(record);
      this.persist();
    }

    await this.logActivity({
      companyId: record.CompanyID,
      module: 'UserManagement',
      actionType: 'CREATE',
      performedBy,
      entityReference: record.Email,
      summary: `Created ${record.Role} login account for ${record.FullName}`,
    });

    return this.toSafeAccount(record);
  }

  async updateAccount(
    accountId: number,
    companyScope: number | null,
    updates: {
      FullName?: string;
      Role?: Role;
      IsActive?: boolean;
      Password?: string;
      CompanyID?: number | null;
    },
    performedBy: string
  ): Promise<AppAccount> {
    const current = await this.findAccountById(accountId);
    if (!current) throw new Error('Account not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    const nextRole = updates.Role ?? current.Role;
    const nextCompanyId =
      nextRole === 'Super Admin'
        ? null
        : updates.CompanyID !== undefined
        ? updates.CompanyID
        : current.CompanyID;
    const nextHash =
      updates.Password && updates.Password.trim().length >= 6
        ? hashPassword(updates.Password)
        : current.PasswordHash;
    const nextFullName = updates.FullName?.trim() ?? current.FullName;
    const nextActive = updates.IsActive ?? current.IsActive;

    let updated: AppAccountRecord;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AppAccountRecord>(
        `UPDATE dbo.AppAccounts
         SET FullName = @FullName, Role = @Role, CompanyID = @CompanyID,
             IsActive = @IsActive, PasswordHash = @PasswordHash
         OUTPUT INSERTED.*
         WHERE AccountID = @AccountID`,
        {
          AccountID: accountId,
          FullName: nextFullName,
          Role: nextRole,
          CompanyID: nextCompanyId,
          IsActive: nextActive ? 1 : 0,
          PasswordHash: nextHash,
        }
      );
      updated = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      const idx = this.store.accounts.findIndex((a) => a.AccountID === accountId);
      updated = {
        ...current,
        FullName: nextFullName,
        Role: nextRole,
        CompanyID: nextCompanyId,
        IsActive: nextActive,
        PasswordHash: nextHash,
      };
      this.store.accounts[idx] = updated;
      this.persist();
    }

    await this.logActivity({
      companyId: updated.CompanyID,
      module: 'UserManagement',
      actionType: 'UPDATE',
      performedBy,
      entityReference: updated.Email,
      summary: `Updated account ${updated.FullName} (Role: ${updated.Role}, Status: ${
        updated.IsActive ? 'Active' : 'Inactive'
      })`,
    });

    return this.toSafeAccount(updated);
  }

  // ==================== ASSET CATEGORIES ====================
  async getCategories(companyScope: number | null): Promise<AssetCategory[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<AssetCategory>(
        `SELECT CategoryID, CompanyID, CategoryName, Description, CreatedAt
         FROM dbo.AssetCategories ${where} ORDER BY CategoryID ASC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((r) => ({ ...r, CreatedAt: toIsoTimestamp(r.CreatedAt) }));
    }
    if (companyScope === null) return [...this.store.categories];
    return this.store.categories.filter((c) => c.CompanyID === companyScope);
  }

  async createCategory(
    companyId: number,
    payload: { CategoryName: string; Description: string },
    performedBy: string
  ): Promise<AssetCategory> {
    const name = payload.CategoryName.trim();
    const existing = await this.getCategories(companyId);
    if (existing.some((c) => c.CategoryName.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Category "${name}" already exists for this company.`);
    }

    let category: AssetCategory;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AssetCategory>(
        `INSERT INTO dbo.AssetCategories (CompanyID, CategoryName, Description)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @CategoryName, @Description)`,
        { CompanyID: companyId, CategoryName: name, Description: payload.Description?.trim() ?? '' }
      );
      category = { ...rows[0], CreatedAt: toIsoTimestamp(rows[0].CreatedAt) };
    } else {
      category = {
        CategoryID: this.store.nextIds.category++,
        CompanyID: companyId,
        CategoryName: name,
        Description: payload.Description?.trim() ?? '',
        CreatedAt: new Date().toISOString(),
      };
      this.store.categories.push(category);
      this.persist();
    }

    await this.logActivity({
      companyId,
      module: 'Masters',
      actionType: 'CREATE',
      performedBy,
      entityReference: category.CategoryName,
      summary: `Created asset category "${category.CategoryName}"`,
    });
    return category;
  }

  async updateCategory(
    categoryId: number,
    companyScope: number | null,
    updates: { CategoryName?: string; Description?: string },
    performedBy: string
  ): Promise<AssetCategory> {
    const all = await this.getCategories(null);
    const current = all.find((c) => c.CategoryID === categoryId);
    if (!current) throw new Error('Category not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    let updated: AssetCategory;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<AssetCategory>(
        `UPDATE dbo.AssetCategories
         SET CategoryName = @CategoryName, Description = @Description
         OUTPUT INSERTED.*
         WHERE CategoryID = @CategoryID`,
        {
          CategoryID: categoryId,
          CategoryName: updates.CategoryName?.trim() ?? current.CategoryName,
          Description: updates.Description?.trim() ?? current.Description,
        }
      );
      updated = { ...rows[0], CreatedAt: toIsoTimestamp(rows[0].CreatedAt) };
    } else {
      const idx = this.store.categories.findIndex((c) => c.CategoryID === categoryId);
      updated = {
        ...current,
        CategoryName: updates.CategoryName?.trim() ?? current.CategoryName,
        Description: updates.Description?.trim() ?? current.Description,
      };
      this.store.categories[idx] = updated;
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'UPDATE',
      performedBy,
      entityReference: updated.CategoryName,
      summary: `Updated asset category "${updated.CategoryName}"`,
    });
    return updated;
  }

  async deleteCategory(
    categoryId: number,
    companyScope: number | null,
    performedBy: string
  ): Promise<void> {
    const all = await this.getCategories(null);
    const current = all.find((c) => c.CategoryID === categoryId);
    if (!current) throw new Error('Category not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.AssetCategories WHERE CategoryID = @CategoryID`, {
        CategoryID: categoryId,
      });
    } else {
      const idx = this.store.categories.findIndex((c) => c.CategoryID === categoryId);
      this.store.categories.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.CategoryName,
      summary: `Deleted asset category "${current.CategoryName}"`,
    });
  }

  // ==================== VENDORS & PURCHASE ORDERS ====================
  async getVendors(companyScope: number | null): Promise<Vendor[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE CompanyID = @CompanyID' : '';
      return executeMssqlQuery<Vendor>(
        `SELECT VendorID, CompanyID, VendorName, ContactPerson, Phone, Email, Address
         FROM dbo.Vendors ${where} ORDER BY VendorID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
    }
    if (companyScope === null) return [...this.store.vendors];
    return this.store.vendors.filter((v) => v.CompanyID === companyScope);
  }

  async createVendor(
    companyId: number,
    payload: Omit<Vendor, 'VendorID' | 'CompanyID'>,
    performedBy: string
  ): Promise<Vendor> {
    let vendor: Vendor;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Vendor>(
        `INSERT INTO dbo.Vendors (CompanyID, VendorName, ContactPerson, Phone, Email, Address)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @VendorName, @ContactPerson, @Phone, @Email, @Address)`,
        {
          CompanyID: companyId,
          VendorName: payload.VendorName.trim(),
          ContactPerson: payload.ContactPerson.trim(),
          Phone: payload.Phone.trim(),
          Email: payload.Email.trim(),
          Address: payload.Address.trim(),
        }
      );
      vendor = rows[0];
    } else {
      vendor = {
        VendorID: this.store.nextIds.vendor++,
        CompanyID: companyId,
        VendorName: payload.VendorName.trim(),
        ContactPerson: payload.ContactPerson.trim(),
        Phone: payload.Phone.trim(),
        Email: payload.Email.trim(),
        Address: payload.Address.trim(),
      };
      this.store.vendors.push(vendor);
      this.persist();
    }

    await this.logActivity({
      companyId,
      module: 'Procurement',
      actionType: 'CREATE',
      performedBy,
      entityReference: vendor.VendorName,
      summary: `Added procurement vendor ${vendor.VendorName}`,
    });
    return vendor;
  }

  async updateVendor(
    vendorId: number,
    companyScope: number | null,
    updates: Partial<Omit<Vendor, 'VendorID' | 'CompanyID'>>,
    performedBy: string
  ): Promise<Vendor> {
    const all = await this.getVendors(null);
    const current = all.find((v) => v.VendorID === vendorId);
    if (!current) throw new Error('Vendor not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    let updated: Vendor;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<Vendor>(
        `UPDATE dbo.Vendors
         SET VendorName = @VendorName, ContactPerson = @ContactPerson,
             Phone = @Phone, Email = @Email, Address = @Address
         OUTPUT INSERTED.*
         WHERE VendorID = @VendorID`,
        {
          VendorID: vendorId,
          VendorName: updates.VendorName?.trim() ?? current.VendorName,
          ContactPerson: updates.ContactPerson?.trim() ?? current.ContactPerson,
          Phone: updates.Phone?.trim() ?? current.Phone,
          Email: updates.Email?.trim() ?? current.Email,
          Address: updates.Address?.trim() ?? current.Address,
        }
      );
      updated = rows[0];
    } else {
      const idx = this.store.vendors.findIndex((v) => v.VendorID === vendorId);
      updated = {
        ...current,
        VendorName: updates.VendorName?.trim() ?? current.VendorName,
        ContactPerson: updates.ContactPerson?.trim() ?? current.ContactPerson,
        Phone: updates.Phone?.trim() ?? current.Phone,
        Email: updates.Email?.trim() ?? current.Email,
        Address: updates.Address?.trim() ?? current.Address,
      };
      this.store.vendors[idx] = updated;
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Procurement',
      actionType: 'UPDATE',
      performedBy,
      entityReference: updated.VendorName,
      summary: `Updated vendor details for ${updated.VendorName}`,
    });
    return updated;
  }

  async deleteVendor(
    vendorId: number,
    companyScope: number | null,
    performedBy: string
  ): Promise<void> {
    const all = await this.getVendors(null);
    const current = all.find((v) => v.VendorID === vendorId);
    if (!current) throw new Error('Vendor not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.Vendors WHERE VendorID = @VendorID`, {
        VendorID: vendorId,
      });
    } else {
      const idx = this.store.vendors.findIndex((v) => v.VendorID === vendorId);
      this.store.vendors.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Procurement',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.VendorName,
      summary: `Deleted vendor ${current.VendorName}`,
    });
  }

  async getPurchaseOrders(companyScope: number | null): Promise<PurchaseOrder[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE po.CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<PurchaseOrder>(
        `SELECT po.PurchaseOrderID, po.CompanyID, po.PONumber, po.VendorID,
                v.VendorName, po.OrderDate, po.TotalAmount, po.Notes,
                (SELECT COUNT(*) FROM dbo.Assets a WHERE a.PurchaseOrderID = po.PurchaseOrderID) AS AssetCount
         FROM dbo.PurchaseOrders po
         LEFT JOIN dbo.Vendors v ON v.VendorID = po.VendorID
         ${where}
         ORDER BY po.OrderDate DESC, po.PurchaseOrderID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((r) => ({
        ...r,
        OrderDate: toIsoDate(r.OrderDate),
        TotalAmount: Number(r.TotalAmount) || 0,
      }));
    }

    const list =
      companyScope === null
        ? this.store.purchaseOrders
        : this.store.purchaseOrders.filter((po) => po.CompanyID === companyScope);
    return list.map((po) => {
      const vendor = this.store.vendors.find((v) => v.VendorID === po.VendorID);
      const assetCount = this.store.assets.filter(
        (a) => a.PurchaseOrderID === po.PurchaseOrderID && a.CompanyID === po.CompanyID
      ).length;
      return {
        ...po,
        VendorName: vendor?.VendorName ?? 'Unknown Vendor',
        AssetCount: assetCount,
      };
    });
  }

  async createPurchaseOrder(
    companyId: number,
    payload: Omit<PurchaseOrder, 'PurchaseOrderID' | 'CompanyID'>,
    performedBy: string
  ): Promise<PurchaseOrder> {
    const vendors = await this.getVendors(companyId);
    const vendor = vendors.find((v) => v.VendorID === Number(payload.VendorID));
    if (!vendor) throw new Error('Selected vendor does not belong to this company.');
    const poNumber = payload.PONumber.trim().toUpperCase();
    const existingPOs = await this.getPurchaseOrders(companyId);
    if (existingPOs.some((p) => p.PONumber.toUpperCase() === poNumber)) {
      throw new Error(`PO Number "${poNumber}" already exists in this company.`);
    }

    let po: PurchaseOrder;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<PurchaseOrder>(
        `INSERT INTO dbo.PurchaseOrders (CompanyID, PONumber, VendorID, OrderDate, TotalAmount, Notes)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @PONumber, @VendorID, @OrderDate, @TotalAmount, @Notes)`,
        {
          CompanyID: companyId,
          PONumber: poNumber,
          VendorID: vendor.VendorID,
          OrderDate: payload.OrderDate,
          TotalAmount: Number(payload.TotalAmount) || 0,
          Notes: payload.Notes?.trim() ?? '',
        }
      );
      po = {
        ...rows[0],
        OrderDate: toIsoDate(rows[0].OrderDate),
        TotalAmount: Number(rows[0].TotalAmount) || 0,
        VendorName: vendor.VendorName,
        AssetCount: 0,
      };
    } else {
      po = {
        PurchaseOrderID: this.store.nextIds.po++,
        CompanyID: companyId,
        PONumber: poNumber,
        VendorID: vendor.VendorID,
        OrderDate: payload.OrderDate,
        TotalAmount: Number(payload.TotalAmount) || 0,
        Notes: payload.Notes?.trim() ?? '',
      };
      this.store.purchaseOrders.push(po);
      this.persist();
      po = { ...po, VendorName: vendor.VendorName, AssetCount: 0 };
    }

    await this.logActivity({
      companyId,
      module: 'Procurement',
      actionType: 'CREATE',
      performedBy,
      entityReference: po.PONumber,
      summary: `Created Purchase Order ${po.PONumber} with ${vendor.VendorName} (Rs. ${po.TotalAmount.toLocaleString('en-IN')})`,
    });
    return po;
  }

  async updatePurchaseOrder(
    poId: number,
    companyScope: number | null,
    updates: Partial<Omit<PurchaseOrder, 'PurchaseOrderID' | 'CompanyID'>>,
    performedBy: string
  ): Promise<PurchaseOrder> {
    const all = await this.getPurchaseOrders(null);
    const current = all.find((p) => p.PurchaseOrderID === poId);
    if (!current) throw new Error('Purchase order not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    let vendorId = current.VendorID;
    if (updates.VendorID !== undefined) {
      const vendors = await this.getVendors(current.CompanyID);
      const vendor = vendors.find((v) => v.VendorID === Number(updates.VendorID));
      if (!vendor) throw new Error('Selected vendor does not belong to this company.');
      vendorId = vendor.VendorID;
    }

    const nextPO = updates.PONumber?.trim().toUpperCase() ?? current.PONumber;
    const nextOrderDate = updates.OrderDate ?? current.OrderDate;
    const nextAmount =
      updates.TotalAmount !== undefined ? Number(updates.TotalAmount) : current.TotalAmount;
    const nextNotes = updates.Notes?.trim() ?? current.Notes;

    if (this.useMssql) {
      await executeMssqlQuery(
        `UPDATE dbo.PurchaseOrders
         SET PONumber = @PONumber, VendorID = @VendorID, OrderDate = @OrderDate,
             TotalAmount = @TotalAmount, Notes = @Notes
         WHERE PurchaseOrderID = @PurchaseOrderID`,
        {
          PurchaseOrderID: poId,
          PONumber: nextPO,
          VendorID: vendorId,
          OrderDate: nextOrderDate,
          TotalAmount: nextAmount,
          Notes: nextNotes,
        }
      );
    } else {
      const idx = this.store.purchaseOrders.findIndex((p) => p.PurchaseOrderID === poId);
      this.store.purchaseOrders[idx] = {
        ...current,
        PONumber: nextPO,
        VendorID: vendorId,
        OrderDate: nextOrderDate,
        TotalAmount: nextAmount,
        Notes: nextNotes,
      };
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Procurement',
      actionType: 'UPDATE',
      performedBy,
      entityReference: nextPO,
      summary: `Updated Purchase Order ${nextPO}`,
    });

    const refreshed = await this.getPurchaseOrders(current.CompanyID);
    return refreshed.find((p) => p.PurchaseOrderID === poId)!;
  }

  async deletePurchaseOrder(
    poId: number,
    companyScope: number | null,
    performedBy: string
  ): Promise<void> {
    const all = await this.getPurchaseOrders(null);
    const current = all.find((p) => p.PurchaseOrderID === poId);
    if (!current) throw new Error('Purchase order not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.PurchaseOrders WHERE PurchaseOrderID = @PurchaseOrderID`, {
        PurchaseOrderID: poId,
      });
    } else {
      const idx = this.store.purchaseOrders.findIndex((p) => p.PurchaseOrderID === poId);
      this.store.purchaseOrders.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Procurement',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.PONumber,
      summary: `Deleted Purchase Order ${current.PONumber}`,
    });
  }

  // ==================== USERS (EMPLOYEES) & CLIENT SITES ====================
  async getUsers(companyScope: number | null): Promise<EmployeeUser[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<EmployeeUser>(
        `SELECT UserID, CompanyID, EmployeeCode, FullName, Department, Email, Phone, IsActive
         FROM dbo.Users ${where} ORDER BY UserID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((u) => ({ ...u, IsActive: Boolean(u.IsActive) }));
    }
    if (companyScope === null) return [...this.store.users];
    return this.store.users.filter((u) => u.CompanyID === companyScope);
  }

  async createUser(
    companyId: number,
    payload: Omit<EmployeeUser, 'UserID' | 'CompanyID'>,
    performedBy: string
  ): Promise<EmployeeUser> {
    const code = payload.EmployeeCode.trim().toUpperCase();
    const existing = await this.getUsers(companyId);
    if (existing.some((u) => u.EmployeeCode.toUpperCase() === code)) {
      throw new Error(`Employee code "${code}" already exists.`);
    }

    let user: EmployeeUser;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<EmployeeUser>(
        `INSERT INTO dbo.Users (CompanyID, EmployeeCode, FullName, Department, Email, Phone, IsActive)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @EmployeeCode, @FullName, @Department, @Email, @Phone, @IsActive)`,
        {
          CompanyID: companyId,
          EmployeeCode: code,
          FullName: payload.FullName.trim(),
          Department: payload.Department.trim(),
          Email: payload.Email.trim(),
          Phone: payload.Phone.trim(),
          IsActive: payload.IsActive ?? true ? 1 : 0,
        }
      );
      user = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      user = {
        UserID: this.store.nextIds.user++,
        CompanyID: companyId,
        EmployeeCode: code,
        FullName: payload.FullName.trim(),
        Department: payload.Department.trim(),
        Email: payload.Email.trim(),
        Phone: payload.Phone.trim(),
        IsActive: payload.IsActive ?? true,
      };
      this.store.users.push(user);
      this.persist();
    }

    await this.logActivity({
      companyId,
      module: 'Masters',
      actionType: 'CREATE',
      performedBy,
      entityReference: user.EmployeeCode,
      summary: `Added employee ${user.FullName} (${user.EmployeeCode}, ${user.Department})`,
    });
    return user;
  }

  async updateUser(
    userId: number,
    companyScope: number | null,
    updates: Partial<Omit<EmployeeUser, 'UserID' | 'CompanyID'>>,
    performedBy: string
  ): Promise<EmployeeUser> {
    const all = await this.getUsers(null);
    const current = all.find((u) => u.UserID === userId);
    if (!current) throw new Error('User not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    let updated: EmployeeUser;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<EmployeeUser>(
        `UPDATE dbo.Users
         SET EmployeeCode = @EmployeeCode, FullName = @FullName, Department = @Department,
             Email = @Email, Phone = @Phone, IsActive = @IsActive
         OUTPUT INSERTED.*
         WHERE UserID = @UserID`,
        {
          UserID: userId,
          EmployeeCode: updates.EmployeeCode?.trim().toUpperCase() ?? current.EmployeeCode,
          FullName: updates.FullName?.trim() ?? current.FullName,
          Department: updates.Department?.trim() ?? current.Department,
          Email: updates.Email?.trim() ?? current.Email,
          Phone: updates.Phone?.trim() ?? current.Phone,
          IsActive: (updates.IsActive ?? current.IsActive) ? 1 : 0,
        }
      );
      updated = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      const idx = this.store.users.findIndex((u) => u.UserID === userId);
      updated = {
        ...current,
        EmployeeCode: updates.EmployeeCode?.trim().toUpperCase() ?? current.EmployeeCode,
        FullName: updates.FullName?.trim() ?? current.FullName,
        Department: updates.Department?.trim() ?? current.Department,
        Email: updates.Email?.trim() ?? current.Email,
        Phone: updates.Phone?.trim() ?? current.Phone,
        IsActive: updates.IsActive ?? current.IsActive,
      };
      this.store.users[idx] = updated;
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'UPDATE',
      performedBy,
      entityReference: updated.EmployeeCode,
      summary: `Updated employee record for ${updated.FullName} (${updated.EmployeeCode})`,
    });
    return updated;
  }

  async deleteUser(userId: number, companyScope: number | null, performedBy: string): Promise<void> {
    const all = await this.getUsers(null);
    const current = all.find((u) => u.UserID === userId);
    if (!current) throw new Error('User not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    const assets = await this.getAssets(current.CompanyID);
    if (assets.some((a) => a.AllocatedUserID === userId)) {
      throw new Error('Cannot delete user with active allocated assets. Return assets first.');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.Users WHERE UserID = @UserID`, { UserID: userId });
    } else {
      const idx = this.store.users.findIndex((u) => u.UserID === userId);
      this.store.users.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.EmployeeCode,
      summary: `Removed employee ${current.FullName} (${current.EmployeeCode})`,
    });
  }

  async getSites(companyScope: number | null): Promise<ClientSite[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<ClientSite>(
        `SELECT SiteID, CompanyID, SiteCode, SiteName, ClientName, Location, SiteContact, IsActive
         FROM dbo.ClientSites ${where} ORDER BY SiteID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((s) => ({ ...s, IsActive: Boolean(s.IsActive) }));
    }
    if (companyScope === null) return [...this.store.sites];
    return this.store.sites.filter((s) => s.CompanyID === companyScope);
  }

  async createSite(
    companyId: number,
    payload: Omit<ClientSite, 'SiteID' | 'CompanyID'>,
    performedBy: string
  ): Promise<ClientSite> {
    const code = payload.SiteCode.trim().toUpperCase();
    const existing = await this.getSites(companyId);
    if (existing.some((s) => s.SiteCode.toUpperCase() === code)) {
      throw new Error(`Site code "${code}" already exists.`);
    }

    let site: ClientSite;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<ClientSite>(
        `INSERT INTO dbo.ClientSites (CompanyID, SiteCode, SiteName, ClientName, Location, SiteContact, IsActive)
         OUTPUT INSERTED.*
         VALUES (@CompanyID, @SiteCode, @SiteName, @ClientName, @Location, @SiteContact, @IsActive)`,
        {
          CompanyID: companyId,
          SiteCode: code,
          SiteName: payload.SiteName.trim(),
          ClientName: payload.ClientName.trim(),
          Location: payload.Location.trim(),
          SiteContact: payload.SiteContact.trim(),
          IsActive: (payload.IsActive ?? true) ? 1 : 0,
        }
      );
      site = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      site = {
        SiteID: this.store.nextIds.site++,
        CompanyID: companyId,
        SiteCode: code,
        SiteName: payload.SiteName.trim(),
        ClientName: payload.ClientName.trim(),
        Location: payload.Location.trim(),
        SiteContact: payload.SiteContact.trim(),
        IsActive: payload.IsActive ?? true,
      };
      this.store.sites.push(site);
      this.persist();
    }

    await this.logActivity({
      companyId,
      module: 'Masters',
      actionType: 'CREATE',
      performedBy,
      entityReference: site.SiteCode,
      summary: `Created Client Site ${site.SiteName} (${site.ClientName} · ${site.Location})`,
    });
    return site;
  }

  async updateSite(
    siteId: number,
    companyScope: number | null,
    updates: Partial<Omit<ClientSite, 'SiteID' | 'CompanyID'>>,
    performedBy: string
  ): Promise<ClientSite> {
    const all = await this.getSites(null);
    const current = all.find((s) => s.SiteID === siteId);
    if (!current) throw new Error('Client site not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    let updated: ClientSite;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<ClientSite>(
        `UPDATE dbo.ClientSites
         SET SiteCode = @SiteCode, SiteName = @SiteName, ClientName = @ClientName,
             Location = @Location, SiteContact = @SiteContact, IsActive = @IsActive
         OUTPUT INSERTED.*
         WHERE SiteID = @SiteID`,
        {
          SiteID: siteId,
          SiteCode: updates.SiteCode?.trim().toUpperCase() ?? current.SiteCode,
          SiteName: updates.SiteName?.trim() ?? current.SiteName,
          ClientName: updates.ClientName?.trim() ?? current.ClientName,
          Location: updates.Location?.trim() ?? current.Location,
          SiteContact: updates.SiteContact?.trim() ?? current.SiteContact,
          IsActive: (updates.IsActive ?? current.IsActive) ? 1 : 0,
        }
      );
      updated = { ...rows[0], IsActive: Boolean(rows[0].IsActive) };
    } else {
      const idx = this.store.sites.findIndex((s) => s.SiteID === siteId);
      updated = {
        ...current,
        SiteCode: updates.SiteCode?.trim().toUpperCase() ?? current.SiteCode,
        SiteName: updates.SiteName?.trim() ?? current.SiteName,
        ClientName: updates.ClientName?.trim() ?? current.ClientName,
        Location: updates.Location?.trim() ?? current.Location,
        SiteContact: updates.SiteContact?.trim() ?? current.SiteContact,
        IsActive: updates.IsActive ?? current.IsActive,
      };
      this.store.sites[idx] = updated;
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'UPDATE',
      performedBy,
      entityReference: updated.SiteCode,
      summary: `Updated Client Site ${updated.SiteName} (${updated.SiteCode})`,
    });
    return updated;
  }

  async deleteSite(siteId: number, companyScope: number | null, performedBy: string): Promise<void> {
    const all = await this.getSites(null);
    const current = all.find((s) => s.SiteID === siteId);
    if (!current) throw new Error('Client site not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    const assets = await this.getAssets(current.CompanyID);
    if (assets.some((a) => a.AllocatedSiteID === siteId)) {
      throw new Error('Cannot delete site with active allocated assets. Return assets first.');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.ClientSites WHERE SiteID = @SiteID`, {
        SiteID: siteId,
      });
    } else {
      const idx = this.store.sites.findIndex((s) => s.SiteID === siteId);
      this.store.sites.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Masters',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.SiteCode,
      summary: `Removed Client Site ${current.SiteName} (${current.SiteCode})`,
    });
  }

  // ==================== ASSETS ====================
  private enrichAssetSync(asset: Asset): Asset {
    const company = this.store.companies.find((c) => c.CompanyID === asset.CompanyID);
    const po = asset.PurchaseOrderID
      ? this.store.purchaseOrders.find((p) => p.PurchaseOrderID === asset.PurchaseOrderID)
      : undefined;
    const vendor = asset.VendorID
      ? this.store.vendors.find((v) => v.VendorID === asset.VendorID)
      : undefined;
    const user = asset.AllocatedUserID
      ? this.store.users.find((u) => u.UserID === asset.AllocatedUserID)
      : undefined;
    const site = asset.AllocatedSiteID
      ? this.store.sites.find((s) => s.SiteID === asset.AllocatedSiteID)
      : undefined;

    return {
      ...asset,
      CompanyName: company?.CompanyName ?? '',
      CompanyCode: company?.CompanyCode ?? '',
      PONumber: po?.PONumber ?? null,
      VendorName: vendor?.VendorName ?? null,
      AllocatedUserName: user ? `${user.FullName} (${user.EmployeeCode})` : null,
      AllocatedSiteName: site ? `${site.SiteName} (${site.SiteCode})` : null,
    };
  }

  private mapMssqlAssetRow(row: MssqlAssetRow): Asset {
    return {
      AssetID: row.AssetID,
      CompanyID: row.CompanyID,
      CompanyName: row.CompanyName ?? '',
      CompanyCode: row.CompanyCode ?? '',
      AssetTag: row.AssetTag,
      Category: row.Category,
      Brand: row.Brand,
      Model: row.Model,
      SerialNumber: row.SerialNumber,
      Specifications: parseSpecs(row.SpecificationsJson),
      PurchaseOrderID: row.PurchaseOrderID,
      PONumber: row.PONumber ?? null,
      VendorID: row.VendorID,
      VendorName: row.VendorName ?? null,
      PurchaseDate: toIsoDate(row.PurchaseDate),
      PurchasePrice: Number(row.PurchasePrice) || 0,
      WarrantyExpiry: toIsoDate(row.WarrantyExpiry),
      Status: row.Status,
      AllocationType: row.AllocationType,
      AllocatedUserID: row.AllocatedUserID,
      AllocatedUserName: row.AllocatedUserName ?? null,
      AllocatedSiteID: row.AllocatedSiteID,
      AllocatedSiteName: row.AllocatedSiteName ?? null,
    };
  }

  async getAssets(companyScope: number | null): Promise<Asset[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE a.CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<MssqlAssetRow>(
        `SELECT a.*, c.CompanyName, c.CompanyCode, po.PONumber, v.VendorName,
                CASE WHEN u.UserID IS NOT NULL THEN CONCAT(u.FullName, ' (', u.EmployeeCode, ')') ELSE NULL END AS AllocatedUserName,
                CASE WHEN s.SiteID IS NOT NULL THEN CONCAT(s.SiteName, ' (', s.SiteCode, ')') ELSE NULL END AS AllocatedSiteName
         FROM dbo.Assets a
         LEFT JOIN dbo.Companies c ON c.CompanyID = a.CompanyID
         LEFT JOIN dbo.PurchaseOrders po ON po.PurchaseOrderID = a.PurchaseOrderID
         LEFT JOIN dbo.Vendors v ON v.VendorID = a.VendorID
         LEFT JOIN dbo.Users u ON u.UserID = a.AllocatedUserID
         LEFT JOIN dbo.ClientSites s ON s.SiteID = a.AllocatedSiteID
         ${where}
         ORDER BY a.AssetID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((r) => this.mapMssqlAssetRow(r));
    }

    const list =
      companyScope === null
        ? this.store.assets
        : this.store.assets.filter((a) => a.CompanyID === companyScope);
    return list.map((a) => this.enrichAssetSync(a));
  }

  async createAsset(
    companyId: number,
    payload: Omit<
      Asset,
      'AssetID' | 'CompanyID' | 'AllocationType' | 'AllocatedUserID' | 'AllocatedSiteID'
    >,
    performedBy: string,
    skipAuditLog = false
  ): Promise<Asset> {
    const tag = payload.AssetTag.trim().toUpperCase();
    const serial = payload.SerialNumber.trim();
    const allAssets = await this.getAssets(null);
    if (allAssets.some((a) => a.CompanyID === companyId && a.AssetTag.toUpperCase() === tag)) {
      throw new Error(`Asset Tag "${tag}" already exists in this company.`);
    }
    if (allAssets.some((a) => a.SerialNumber.toLowerCase() === serial.toLowerCase())) {
      throw new Error(`Serial Number "${serial}" is already registered.`);
    }

    const status = payload.Status === 'Retired' ? 'Retired' : 'In Stock';
    const purchaseDate = payload.PurchaseDate || new Date().toISOString().slice(0, 10);
    const warrantyExpiry = payload.WarrantyExpiry || '';
    const purchasePrice = Number(payload.PurchasePrice) || 0;

    let createdId: number;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<{ AssetID: number }>(
        `INSERT INTO dbo.Assets (
           CompanyID, AssetTag, Category, Brand, Model, SerialNumber, SpecificationsJson,
           PurchaseOrderID, VendorID, PurchaseDate, PurchasePrice, WarrantyExpiry, Status,
           AllocationType, AllocatedUserID, AllocatedSiteID
         )
         OUTPUT INSERTED.AssetID
         VALUES (
           @CompanyID, @AssetTag, @Category, @Brand, @Model, @SerialNumber, @SpecificationsJson,
           @PurchaseOrderID, @VendorID, @PurchaseDate, @PurchasePrice, @WarrantyExpiry, @Status,
           'None', NULL, NULL
         )`,
        {
          CompanyID: companyId,
          AssetTag: tag,
          Category: payload.Category.trim(),
          Brand: payload.Brand.trim(),
          Model: payload.Model.trim(),
          SerialNumber: serial,
          SpecificationsJson: JSON.stringify(payload.Specifications ?? {}),
          PurchaseOrderID: payload.PurchaseOrderID ?? null,
          VendorID: payload.VendorID ?? null,
          PurchaseDate: purchaseDate,
          PurchasePrice: purchasePrice,
          WarrantyExpiry: warrantyExpiry || null,
          Status: status,
        }
      );
      createdId = rows[0].AssetID;
    } else {
      const asset: Asset = {
        AssetID: this.store.nextIds.asset++,
        CompanyID: companyId,
        AssetTag: tag,
        Category: payload.Category.trim(),
        Brand: payload.Brand.trim(),
        Model: payload.Model.trim(),
        SerialNumber: serial,
        Specifications: payload.Specifications ?? {},
        PurchaseOrderID: payload.PurchaseOrderID ?? null,
        VendorID: payload.VendorID ?? null,
        PurchaseDate: purchaseDate,
        PurchasePrice: purchasePrice,
        WarrantyExpiry: warrantyExpiry,
        Status: status,
        AllocationType: 'None',
        AllocatedUserID: null,
        AllocatedSiteID: null,
      };
      this.store.assets.push(asset);
      this.persist();
      createdId = asset.AssetID;
    }

    if (!skipAuditLog) {
      await this.logActivity({
        companyId,
        module: 'Assets',
        actionType: 'CREATE',
        performedBy,
        entityReference: tag,
        summary: `Registered ${payload.Category.trim()} ${payload.Brand.trim()} ${payload.Model.trim()} (${tag}, SN: ${serial})`,
      });
    }

    const list = await this.getAssets(companyId);
    return list.find((a) => a.AssetID === createdId)!;
  }

  async importAssetsBulk(
    companyId: number,
    rows: Array<{
      AssetTag: string;
      Category: string;
      Brand: string;
      Model: string;
      SerialNumber: string;
      PurchaseDate?: string;
      PurchasePrice?: number;
      WarrantyExpiry?: string;
      CPU?: string;
      RAM?: string;
      Storage?: string;
      IMEI?: string;
      OS?: string;
    }>,
    performedBy: string
  ): Promise<{ created: Asset[]; errors: string[] }> {
    const created: Asset[] = [];
    const errors: string[] = [];

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      try {
        if (!row.AssetTag || !row.Category || !row.Brand || !row.Model || !row.SerialNumber) {
          throw new Error('Missing required fields (AssetTag, Category, Brand, Model, SerialNumber)');
        }
        const asset = await this.createAsset(
          companyId,
          {
            AssetTag: String(row.AssetTag),
            Category: String(row.Category),
            Brand: String(row.Brand),
            Model: String(row.Model),
            SerialNumber: String(row.SerialNumber),
            Specifications: {
              cpu: row.CPU ? String(row.CPU) : undefined,
              ram: row.RAM ? String(row.RAM) : undefined,
              storage: row.Storage ? String(row.Storage) : undefined,
              imei: row.IMEI ? String(row.IMEI) : undefined,
              os: row.OS ? String(row.OS) : undefined,
            },
            PurchaseOrderID: null,
            VendorID: null,
            PurchaseDate: row.PurchaseDate
              ? String(row.PurchaseDate).slice(0, 10)
              : new Date().toISOString().slice(0, 10),
            PurchasePrice: Number(row.PurchasePrice) || 0,
            WarrantyExpiry: row.WarrantyExpiry ? String(row.WarrantyExpiry).slice(0, 10) : '',
            Status: 'In Stock',
          },
          performedBy,
          true
        );
        created.push(asset);
      } catch (err) {
        errors.push(
          `Row ${index + 1} (${row.AssetTag || 'No Tag'}): ${
            err instanceof Error ? err.message : 'Invalid row'
          }`
        );
      }
    }

    if (created.length > 0) {
      await this.logActivity({
        companyId,
        module: 'Assets',
        actionType: 'IMPORT',
        performedBy,
        entityReference: `${created.length} Assets`,
        summary: `Bulk imported ${created.length} assets from Excel (${errors.length} skipped)`,
      });
    }
    return { created, errors };
  }

  async updateAsset(
    assetId: number,
    companyScope: number | null,
    updates: Partial<
      Omit<Asset, 'AssetID' | 'CompanyID' | 'AllocationType' | 'AllocatedUserID' | 'AllocatedSiteID'>
    >,
    performedBy: string
  ): Promise<Asset> {
    const all = await this.getAssets(null);
    const current = all.find((a) => a.AssetID === assetId);
    if (!current) throw new Error('Asset not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    if (updates.SerialNumber && updates.SerialNumber.trim() !== current.SerialNumber) {
      if (
        all.some(
          (a) =>
            a.AssetID !== assetId &&
            a.SerialNumber.toLowerCase() === updates.SerialNumber!.trim().toLowerCase()
        )
      ) {
        throw new Error(`Serial Number "${updates.SerialNumber}" already exists.`);
      }
    }

    if (updates.Status === 'Retired' && current.AllocationType !== 'None') {
      throw new Error('Return the allocated asset before marking it as Retired.');
    }

    const nextTag = updates.AssetTag?.trim().toUpperCase() ?? current.AssetTag;
    const nextCategory = updates.Category?.trim() ?? current.Category;
    const nextBrand = updates.Brand?.trim() ?? current.Brand;
    const nextModel = updates.Model?.trim() ?? current.Model;
    const nextSerial = updates.SerialNumber?.trim() ?? current.SerialNumber;
    const nextSpecs = updates.Specifications ?? current.Specifications;
    const nextPoId =
      updates.PurchaseOrderID !== undefined ? updates.PurchaseOrderID : current.PurchaseOrderID;
    const nextVendorId = updates.VendorID !== undefined ? updates.VendorID : current.VendorID;
    const nextPurchaseDate = updates.PurchaseDate ?? current.PurchaseDate;
    const nextPurchasePrice =
      updates.PurchasePrice !== undefined ? Number(updates.PurchasePrice) : current.PurchasePrice;
    const nextWarranty = updates.WarrantyExpiry ?? current.WarrantyExpiry;
    const nextStatus = updates.Status ?? current.Status;

    if (this.useMssql) {
      await executeMssqlQuery(
        `UPDATE dbo.Assets
         SET AssetTag = @AssetTag, Category = @Category, Brand = @Brand, Model = @Model,
             SerialNumber = @SerialNumber, SpecificationsJson = @SpecificationsJson,
             PurchaseOrderID = @PurchaseOrderID, VendorID = @VendorID,
             PurchaseDate = @PurchaseDate, PurchasePrice = @PurchasePrice,
             WarrantyExpiry = @WarrantyExpiry, Status = @Status
         WHERE AssetID = @AssetID`,
        {
          AssetID: assetId,
          AssetTag: nextTag,
          Category: nextCategory,
          Brand: nextBrand,
          Model: nextModel,
          SerialNumber: nextSerial,
          SpecificationsJson: JSON.stringify(nextSpecs),
          PurchaseOrderID: nextPoId,
          VendorID: nextVendorId,
          PurchaseDate: nextPurchaseDate,
          PurchasePrice: nextPurchasePrice,
          WarrantyExpiry: nextWarranty || null,
          Status: nextStatus,
        }
      );
    } else {
      const idx = this.store.assets.findIndex((a) => a.AssetID === assetId);
      this.store.assets[idx] = {
        ...this.store.assets[idx],
        AssetTag: nextTag,
        Category: nextCategory,
        Brand: nextBrand,
        Model: nextModel,
        SerialNumber: nextSerial,
        Specifications: nextSpecs,
        PurchaseOrderID: nextPoId,
        VendorID: nextVendorId,
        PurchaseDate: nextPurchaseDate,
        PurchasePrice: nextPurchasePrice,
        WarrantyExpiry: nextWarranty,
        Status: nextStatus,
      };
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Assets',
      actionType: 'UPDATE',
      performedBy,
      entityReference: nextTag,
      summary: `Updated asset ${nextTag} (${nextBrand} ${nextModel} · Status: ${nextStatus})`,
    });

    const refreshed = await this.getAssets(current.CompanyID);
    return refreshed.find((a) => a.AssetID === assetId)!;
  }

  async deleteAsset(assetId: number, companyScope: number | null, performedBy: string): Promise<void> {
    const all = await this.getAssets(null);
    const current = all.find((a) => a.AssetID === assetId);
    if (!current) throw new Error('Asset not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    if (current.AllocationType !== 'None') {
      throw new Error('Cannot delete an allocated asset. Return it first.');
    }

    if (this.useMssql) {
      await executeMssqlQuery(`DELETE FROM dbo.MaintenanceLogs WHERE AssetID = @AssetID`, {
        AssetID: assetId,
      });
      await executeMssqlQuery(`DELETE FROM dbo.AllocationHistory WHERE AssetID = @AssetID`, {
        AssetID: assetId,
      });
      await executeMssqlQuery(`DELETE FROM dbo.Assets WHERE AssetID = @AssetID`, {
        AssetID: assetId,
      });
    } else {
      const idx = this.store.assets.findIndex((a) => a.AssetID === assetId);
      this.store.assets.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Assets',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.AssetTag,
      summary: `Deleted asset ${current.AssetTag} (${current.Brand} ${current.Model})`,
    });
  }

  // ==================== ALLOCATIONS (EXCLUSIVE USER OR SITE) ====================
  async getAllocationHistory(companyScope: number | null): Promise<AllocationHistory[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE h.CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<AllocationHistory>(
        `SELECT h.AllocationID, h.CompanyID, h.AssetID, a.AssetTag,
                CONCAT(a.Brand, ' ', a.Model) AS AssetModel, a.Category,
                h.AllocationType, h.AllocatedUserID,
                CASE WHEN u.UserID IS NOT NULL THEN CONCAT(u.FullName, ' (', u.EmployeeCode, ')') ELSE NULL END AS AllocatedUserName,
                h.AllocatedSiteID,
                CASE WHEN s.SiteID IS NOT NULL THEN CONCAT(s.SiteName, ' (', s.SiteCode, ')') ELSE NULL END AS AllocatedSiteName,
                h.AssignedDate, h.ReturnedDate, h.Remarks, h.AssignedBy
         FROM dbo.AllocationHistory h
         LEFT JOIN dbo.Assets a ON a.AssetID = h.AssetID
         LEFT JOIN dbo.Users u ON u.UserID = h.AllocatedUserID
         LEFT JOIN dbo.ClientSites s ON s.SiteID = h.AllocatedSiteID
         ${where}
         ORDER BY h.AssignedDate DESC, h.AllocationID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((h) => ({
        ...h,
        AssignedDate: toIsoTimestamp(h.AssignedDate),
        ReturnedDate: h.ReturnedDate ? toIsoTimestamp(h.ReturnedDate) : null,
      }));
    }

    const list =
      companyScope === null
        ? this.store.allocationHistory
        : this.store.allocationHistory.filter((h) => h.CompanyID === companyScope);
    return list
      .slice()
      .sort((a, b) => b.AssignedDate.localeCompare(a.AssignedDate))
      .map((h) => {
        const asset = this.store.assets.find((a) => a.AssetID === h.AssetID);
        const user = h.AllocatedUserID
          ? this.store.users.find((u) => u.UserID === h.AllocatedUserID)
          : undefined;
        const site = h.AllocatedSiteID
          ? this.store.sites.find((s) => s.SiteID === h.AllocatedSiteID)
          : undefined;
        return {
          ...h,
          AssetTag: asset?.AssetTag ?? `#${h.AssetID}`,
          AssetModel: asset ? `${asset.Brand} ${asset.Model}` : 'Removed Asset',
          Category: asset?.Category ?? '',
          AllocatedUserName: user ? `${user.FullName} (${user.EmployeeCode})` : null,
          AllocatedSiteName: site ? `${site.SiteName} (${site.SiteCode})` : null,
        };
      });
  }

  async allocateAsset(
    companyScope: number | null,
    payload: {
      AssetID: number;
      AllocationType: 'User' | 'Site';
      AllocatedUserID?: number | null;
      AllocatedSiteID?: number | null;
      Remarks?: string;
    },
    performedBy: string
  ): Promise<Asset> {
    const allAssets = await this.getAssets(null);
    const asset = allAssets.find((a) => a.AssetID === Number(payload.AssetID));
    if (!asset) throw new Error('Asset not found');
    if (companyScope !== null && asset.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    if (asset.Status === 'Retired') {
      throw new Error('Retired assets cannot be allocated.');
    }
    if (asset.Status === 'In Maintenance') {
      throw new Error('Asset is currently In Maintenance. Complete repair before allocating.');
    }
    if (asset.AllocationType !== 'None') {
      throw new Error('Asset is already allocated. Return it before re-allocating.');
    }

    if (payload.AllocationType === 'User') {
      if (!payload.AllocatedUserID || payload.AllocatedSiteID) {
        throw new Error('Exclusive rule violation: select an Employee User only (not a Site).');
      }
      const companyUsers = await this.getUsers(asset.CompanyID);
      const targetUser = companyUsers.find((u) => u.UserID === Number(payload.AllocatedUserID));
      if (!targetUser) {
        throw new Error('Target employee does not belong to this asset company.');
      }
      if (!targetUser.IsActive) {
        throw new Error('Cannot allocate to an inactive employee.');
      }

      if (this.useMssql) {
        await executeMssqlQuery(
          `UPDATE dbo.Assets
           SET AllocationType = 'User', AllocatedUserID = @UserID, AllocatedSiteID = NULL, Status = 'Allocated'
           WHERE AssetID = @AssetID`,
          { AssetID: asset.AssetID, UserID: targetUser.UserID }
        );
        await executeMssqlQuery(
          `INSERT INTO dbo.AllocationHistory
             (CompanyID, AssetID, AllocationType, AllocatedUserID, AllocatedSiteID, Remarks, AssignedBy)
           VALUES (@CompanyID, @AssetID, 'User', @UserID, NULL, @Remarks, @AssignedBy)`,
          {
            CompanyID: asset.CompanyID,
            AssetID: asset.AssetID,
            UserID: targetUser.UserID,
            Remarks: payload.Remarks?.trim() ?? '',
            AssignedBy: performedBy,
          }
        );
      } else {
        const raw = this.store.assets.find((a) => a.AssetID === asset.AssetID)!;
        raw.AllocationType = 'User';
        raw.AllocatedUserID = targetUser.UserID;
        raw.AllocatedSiteID = null;
        raw.Status = 'Allocated';
        this.store.allocationHistory.unshift({
          AllocationID: this.store.nextIds.allocation++,
          CompanyID: asset.CompanyID,
          AssetID: asset.AssetID,
          AllocationType: 'User',
          AllocatedUserID: targetUser.UserID,
          AllocatedSiteID: null,
          AssignedDate: new Date().toISOString(),
          ReturnedDate: null,
          Remarks: payload.Remarks?.trim() ?? '',
          AssignedBy: performedBy,
        });
        this.persist();
      }

      await this.logActivity({
        companyId: asset.CompanyID,
        module: 'Allocations',
        actionType: 'ALLOCATE',
        performedBy,
        entityReference: asset.AssetTag,
        summary: `Allocated ${asset.AssetTag} (${asset.Model}) to employee ${targetUser.FullName} (${targetUser.EmployeeCode})`,
      });
    } else if (payload.AllocationType === 'Site') {
      if (!payload.AllocatedSiteID || payload.AllocatedUserID) {
        throw new Error('Exclusive rule violation: select a Client Site only (not a User).');
      }
      const companySites = await this.getSites(asset.CompanyID);
      const targetSite = companySites.find((s) => s.SiteID === Number(payload.AllocatedSiteID));
      if (!targetSite) {
        throw new Error('Target client site does not belong to this asset company.');
      }
      if (!targetSite.IsActive) {
        throw new Error('Cannot allocate to an inactive client site.');
      }

      if (this.useMssql) {
        await executeMssqlQuery(
          `UPDATE dbo.Assets
           SET AllocationType = 'Site', AllocatedUserID = NULL, AllocatedSiteID = @SiteID, Status = 'Allocated'
           WHERE AssetID = @AssetID`,
          { AssetID: asset.AssetID, SiteID: targetSite.SiteID }
        );
        await executeMssqlQuery(
          `INSERT INTO dbo.AllocationHistory
             (CompanyID, AssetID, AllocationType, AllocatedUserID, AllocatedSiteID, Remarks, AssignedBy)
           VALUES (@CompanyID, @AssetID, 'Site', NULL, @SiteID, @Remarks, @AssignedBy)`,
          {
            CompanyID: asset.CompanyID,
            AssetID: asset.AssetID,
            SiteID: targetSite.SiteID,
            Remarks: payload.Remarks?.trim() ?? '',
            AssignedBy: performedBy,
          }
        );
      } else {
        const raw = this.store.assets.find((a) => a.AssetID === asset.AssetID)!;
        raw.AllocationType = 'Site';
        raw.AllocatedUserID = null;
        raw.AllocatedSiteID = targetSite.SiteID;
        raw.Status = 'Allocated';
        this.store.allocationHistory.unshift({
          AllocationID: this.store.nextIds.allocation++,
          CompanyID: asset.CompanyID,
          AssetID: asset.AssetID,
          AllocationType: 'Site',
          AllocatedUserID: null,
          AllocatedSiteID: targetSite.SiteID,
          AssignedDate: new Date().toISOString(),
          ReturnedDate: null,
          Remarks: payload.Remarks?.trim() ?? '',
          AssignedBy: performedBy,
        });
        this.persist();
      }

      await this.logActivity({
        companyId: asset.CompanyID,
        module: 'Allocations',
        actionType: 'ALLOCATE',
        performedBy,
        entityReference: asset.AssetTag,
        summary: `Allocated ${asset.AssetTag} (${asset.Model}) to Client Site ${targetSite.SiteName} (${targetSite.SiteCode})`,
      });
    } else {
      throw new Error('Invalid AllocationType. Must be User or Site.');
    }

    const refreshed = await this.getAssets(asset.CompanyID);
    return refreshed.find((a) => a.AssetID === asset.AssetID)!;
  }

  async returnAsset(
    assetId: number,
    companyScope: number | null,
    remarks: string,
    performedBy: string
  ): Promise<Asset> {
    const allAssets = await this.getAssets(null);
    const asset = allAssets.find((a) => a.AssetID === assetId);
    if (!asset) throw new Error('Asset not found');
    if (companyScope !== null && asset.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    if (asset.AllocationType === 'None') {
      throw new Error('Asset is not currently allocated.');
    }

    const prevTarget = asset.AllocatedUserName ?? asset.AllocatedSiteName ?? 'Assignee';

    if (this.useMssql) {
      await executeMssqlQuery(
        `UPDATE dbo.AllocationHistory
         SET ReturnedDate = SYSUTCDATETIME(),
             Remarks = CASE WHEN @ReturnNote <> '' THEN
               CASE WHEN Remarks <> '' THEN CONCAT(Remarks, ' | Return note: ', @ReturnNote) ELSE @ReturnNote END
               ELSE Remarks END
         WHERE AssetID = @AssetID AND ReturnedDate IS NULL`,
        { AssetID: assetId, ReturnNote: remarks.trim() }
      );
      await executeMssqlQuery(
        `UPDATE dbo.Assets
         SET AllocationType = 'None', AllocatedUserID = NULL, AllocatedSiteID = NULL, Status = 'In Stock'
         WHERE AssetID = @AssetID`,
        { AssetID: assetId }
      );
    } else {
      const openHistory = this.store.allocationHistory.find(
        (h) => h.AssetID === assetId && h.ReturnedDate === null
      );
      if (openHistory) {
        openHistory.ReturnedDate = new Date().toISOString();
        if (remarks.trim()) {
          openHistory.Remarks = openHistory.Remarks
            ? `${openHistory.Remarks} | Return note: ${remarks.trim()}`
            : remarks.trim();
        }
      }
      const raw = this.store.assets.find((a) => a.AssetID === assetId)!;
      raw.AllocationType = 'None';
      raw.AllocatedUserID = null;
      raw.AllocatedSiteID = null;
      raw.Status = 'In Stock';
      this.persist();
    }

    await this.logActivity({
      companyId: asset.CompanyID,
      module: 'Allocations',
      actionType: 'RETURN',
      performedBy,
      entityReference: asset.AssetTag,
      summary: `Returned ${asset.AssetTag} from ${prevTarget} back to In Stock`,
    });

    const refreshed = await this.getAssets(asset.CompanyID);
    return refreshed.find((a) => a.AssetID === assetId)!;
  }

  // ==================== MAINTENANCE LOGS ====================
  async getMaintenanceLogs(companyScope: number | null): Promise<MaintenanceLog[]> {
    if (this.useMssql) {
      const where = companyScope !== null ? 'WHERE m.CompanyID = @CompanyID' : '';
      const rows = await executeMssqlQuery<MaintenanceLog>(
        `SELECT m.MaintenanceID, m.CompanyID, m.AssetID, a.AssetTag,
                CONCAT(a.Brand, ' ', a.Model) AS AssetModel, a.Category,
                m.ServiceVendorID, COALESCE(v.VendorName, 'Internal IT Bench') AS ServiceVendorName,
                m.MaintenanceDate, m.IssueDescription, m.WorkPerformed, m.Cost, m.Status
         FROM dbo.MaintenanceLogs m
         LEFT JOIN dbo.Assets a ON a.AssetID = m.AssetID
         LEFT JOIN dbo.Vendors v ON v.VendorID = m.ServiceVendorID
         ${where}
         ORDER BY m.MaintenanceDate DESC, m.MaintenanceID DESC`,
        companyScope !== null ? { CompanyID: companyScope } : {}
      );
      return rows.map((m) => ({
        ...m,
        MaintenanceDate: toIsoDate(m.MaintenanceDate),
        Cost: Number(m.Cost) || 0,
      }));
    }

    const list =
      companyScope === null
        ? this.store.maintenanceLogs
        : this.store.maintenanceLogs.filter((m) => m.CompanyID === companyScope);
    return list
      .slice()
      .sort((a, b) => b.MaintenanceDate.localeCompare(a.MaintenanceDate))
      .map((m) => {
        const asset = this.store.assets.find((a) => a.AssetID === m.AssetID);
        const vendor = m.ServiceVendorID
          ? this.store.vendors.find((v) => v.VendorID === m.ServiceVendorID)
          : undefined;
        return {
          ...m,
          AssetTag: asset?.AssetTag ?? `#${m.AssetID}`,
          AssetModel: asset ? `${asset.Brand} ${asset.Model}` : 'Unknown Asset',
          Category: asset?.Category ?? '',
          ServiceVendorName: vendor?.VendorName ?? 'Internal IT Bench',
        };
      });
  }

  async createMaintenanceLog(
    companyScope: number | null,
    payload: Omit<MaintenanceLog, 'MaintenanceID' | 'CompanyID'>,
    performedBy: string
  ): Promise<MaintenanceLog> {
    const allAssets = await this.getAssets(null);
    const asset = allAssets.find((a) => a.AssetID === Number(payload.AssetID));
    if (!asset) throw new Error('Asset not found');
    if (companyScope !== null && asset.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }
    if (payload.ServiceVendorID) {
      const vendors = await this.getVendors(asset.CompanyID);
      if (!vendors.some((v) => v.VendorID === Number(payload.ServiceVendorID))) {
        throw new Error('Service vendor does not belong to this company.');
      }
    }

    const maintDate = payload.MaintenanceDate || new Date().toISOString().slice(0, 10);
    const cost = Number(payload.Cost) || 0;
    const status = payload.Status || 'Scheduled';

    let newId: number;
    if (this.useMssql) {
      const rows = await executeMssqlQuery<{ MaintenanceID: number }>(
        `INSERT INTO dbo.MaintenanceLogs
           (CompanyID, AssetID, ServiceVendorID, MaintenanceDate, IssueDescription, WorkPerformed, Cost, Status)
         OUTPUT INSERTED.MaintenanceID
         VALUES (@CompanyID, @AssetID, @ServiceVendorID, @MaintenanceDate, @IssueDescription, @WorkPerformed, @Cost, @Status)`,
        {
          CompanyID: asset.CompanyID,
          AssetID: asset.AssetID,
          ServiceVendorID: payload.ServiceVendorID ? Number(payload.ServiceVendorID) : null,
          MaintenanceDate: maintDate,
          IssueDescription: payload.IssueDescription.trim(),
          WorkPerformed: payload.WorkPerformed?.trim() ?? '',
          Cost: cost,
          Status: status,
        }
      );
      newId = rows[0].MaintenanceID;

      if (status === 'In Progress' && asset.AllocationType === 'None') {
        await executeMssqlQuery(`UPDATE dbo.Assets SET Status = 'In Maintenance' WHERE AssetID = @AssetID`, {
          AssetID: asset.AssetID,
        });
      } else if (status === 'Completed' && asset.Status === 'In Maintenance') {
        await executeMssqlQuery(`UPDATE dbo.Assets SET Status = 'In Stock' WHERE AssetID = @AssetID`, {
          AssetID: asset.AssetID,
        });
      }
    } else {
      const log: MaintenanceLog = {
        MaintenanceID: this.store.nextIds.maintenance++,
        CompanyID: asset.CompanyID,
        AssetID: asset.AssetID,
        ServiceVendorID: payload.ServiceVendorID ? Number(payload.ServiceVendorID) : null,
        MaintenanceDate: maintDate,
        IssueDescription: payload.IssueDescription.trim(),
        WorkPerformed: payload.WorkPerformed?.trim() ?? '',
        Cost: cost,
        Status: status,
      };
      this.store.maintenanceLogs.unshift(log);
      const rawAsset = this.store.assets.find((a) => a.AssetID === asset.AssetID)!;
      if (status === 'In Progress' && rawAsset.AllocationType === 'None') {
        rawAsset.Status = 'In Maintenance';
      } else if (status === 'Completed' && rawAsset.Status === 'In Maintenance') {
        rawAsset.Status = 'In Stock';
      }
      this.persist();
      newId = log.MaintenanceID;
    }

    await this.logActivity({
      companyId: asset.CompanyID,
      module: 'Maintenance',
      actionType: 'CREATE',
      performedBy,
      entityReference: asset.AssetTag,
      summary: `Logged ${status} maintenance for ${asset.AssetTag} (Cost: Rs. ${cost.toLocaleString('en-IN')})`,
    });

    const refreshed = await this.getMaintenanceLogs(asset.CompanyID);
    return refreshed.find((m) => m.MaintenanceID === newId)!;
  }

  async updateMaintenanceLog(
    maintenanceId: number,
    companyScope: number | null,
    updates: Partial<Omit<MaintenanceLog, 'MaintenanceID' | 'CompanyID' | 'AssetID'>>,
    performedBy: string
  ): Promise<MaintenanceLog> {
    const all = await this.getMaintenanceLogs(null);
    const current = all.find((m) => m.MaintenanceID === maintenanceId);
    if (!current) throw new Error('Maintenance log not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    const nextVendorId =
      updates.ServiceVendorID !== undefined ? updates.ServiceVendorID : current.ServiceVendorID;
    const nextDate = updates.MaintenanceDate ?? current.MaintenanceDate;
    const nextIssue = updates.IssueDescription?.trim() ?? current.IssueDescription;
    const nextWork = updates.WorkPerformed?.trim() ?? current.WorkPerformed;
    const nextCost = updates.Cost !== undefined ? Number(updates.Cost) : current.Cost;
    const nextStatus = updates.Status ?? current.Status;

    const assets = await this.getAssets(current.CompanyID);
    const asset = assets.find((a) => a.AssetID === current.AssetID);

    if (this.useMssql) {
      await executeMssqlQuery(
        `UPDATE dbo.MaintenanceLogs
         SET ServiceVendorID = @ServiceVendorID, MaintenanceDate = @MaintenanceDate,
             IssueDescription = @IssueDescription, WorkPerformed = @WorkPerformed,
             Cost = @Cost, Status = @Status
         WHERE MaintenanceID = @MaintenanceID`,
        {
          MaintenanceID: maintenanceId,
          ServiceVendorID: nextVendorId,
          MaintenanceDate: nextDate,
          IssueDescription: nextIssue,
          WorkPerformed: nextWork,
          Cost: nextCost,
          Status: nextStatus,
        }
      );
      if (asset) {
        if (nextStatus === 'In Progress' && asset.AllocationType === 'None') {
          await executeMssqlQuery(
            `UPDATE dbo.Assets SET Status = 'In Maintenance' WHERE AssetID = @AssetID`,
            { AssetID: asset.AssetID }
          );
        } else if (nextStatus === 'Completed' && asset.Status === 'In Maintenance') {
          await executeMssqlQuery(
            `UPDATE dbo.Assets SET Status = 'In Stock' WHERE AssetID = @AssetID`,
            { AssetID: asset.AssetID }
          );
        }
      }
    } else {
      const idx = this.store.maintenanceLogs.findIndex((m) => m.MaintenanceID === maintenanceId);
      this.store.maintenanceLogs[idx] = {
        ...this.store.maintenanceLogs[idx],
        ServiceVendorID: nextVendorId,
        MaintenanceDate: nextDate,
        IssueDescription: nextIssue,
        WorkPerformed: nextWork,
        Cost: nextCost,
        Status: nextStatus,
      };
      const rawAsset = this.store.assets.find((a) => a.AssetID === current.AssetID);
      if (rawAsset) {
        if (nextStatus === 'In Progress' && rawAsset.AllocationType === 'None') {
          rawAsset.Status = 'In Maintenance';
        } else if (nextStatus === 'Completed' && rawAsset.Status === 'In Maintenance') {
          rawAsset.Status = 'In Stock';
        }
      }
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Maintenance',
      actionType: 'UPDATE',
      performedBy,
      entityReference: asset?.AssetTag ?? `#${current.AssetID}`,
      summary: `Updated maintenance #${maintenanceId} to ${nextStatus} (Rs. ${nextCost.toLocaleString('en-IN')})`,
    });

    const refreshed = await this.getMaintenanceLogs(current.CompanyID);
    return refreshed.find((m) => m.MaintenanceID === maintenanceId)!;
  }

  async deleteMaintenanceLog(
    maintenanceId: number,
    companyScope: number | null,
    performedBy: string
  ): Promise<void> {
    const all = await this.getMaintenanceLogs(null);
    const current = all.find((m) => m.MaintenanceID === maintenanceId);
    if (!current) throw new Error('Maintenance log not found');
    if (companyScope !== null && current.CompanyID !== companyScope) {
      throw new Error('FORBIDDEN_TENANT');
    }

    if (this.useMssql) {
      await executeMssqlQuery(
        `DELETE FROM dbo.MaintenanceLogs WHERE MaintenanceID = @MaintenanceID`,
        { MaintenanceID: maintenanceId }
      );
    } else {
      const idx = this.store.maintenanceLogs.findIndex((m) => m.MaintenanceID === maintenanceId);
      this.store.maintenanceLogs.splice(idx, 1);
      this.persist();
    }

    await this.logActivity({
      companyId: current.CompanyID,
      module: 'Maintenance',
      actionType: 'DELETE',
      performedBy,
      entityReference: current.AssetTag ?? `#${current.AssetID}`,
      summary: `Deleted maintenance record #${maintenanceId}`,
    });
  }
}

export const db = new DataService();

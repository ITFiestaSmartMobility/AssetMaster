import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, setApiCompanyScope, setApiToken } from '../services/api.ts';
import type { AppAccount, Company } from '../types/itam.ts';
import { useToast } from './ToastContext.tsx';

interface LoginResponse {
  token: string;
  user: AppAccount;
  companies: Company[];
}

interface AuthStatusResponse {
  needsSetup: boolean;
  persistenceMode: 'mssql' | 'preview-json';
}

interface AuthContextValue {
  user: AppAccount | null;
  companies: Company[];
  activeCompanyScope: number | 'ALL';
  activeCompany: Company | null;
  isSuperAdmin: boolean;
  isCompanyAdmin: boolean;
  isTechnician: boolean;
  isReadOnly: boolean;
  canManageCompanies: boolean;
  canManageUsers: boolean;
  canManageMastersAndProcurement: boolean;
  canOperateAssets: boolean;
  canDeleteRecords: boolean;
  canImportExcel: boolean;
  activityRefreshKey: number;
  statusLoading: boolean;
  needsSetup: boolean;
  persistenceMode: 'mssql' | 'preview-json';
  bumpActivityLog: () => void;
  loginWithCredentials: (email: string, password: string) => Promise<void>;
  bootstrapSuperAdmin: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchCompanyScope: (target: number | 'ALL') => Promise<void>;
  refreshCompanies: () => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [user, setUser] = useState<AppAccount | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [activeCompanyScope, setActiveCompanyScope] = useState<number | 'ALL'>('ALL');
  const [activityRefreshKey, setActivityRefreshKey] = useState(0);
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [persistenceMode, setPersistenceMode] = useState<'mssql' | 'preview-json'>('preview-json');

  const bumpActivityLog = useCallback(() => {
    setActivityRefreshKey((k) => k + 1);
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await api.get<AuthStatusResponse>('/api/auth/status');
      setNeedsSetup(Boolean(res.needsSetup));
      setPersistenceMode(res.persistenceMode);
    } catch {
      // Leave defaults if health/status is temporarily unreachable
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const applyLoginSession = useCallback(
    (res: LoginResponse, welcomeTitle?: string) => {
      setApiToken(res.token);
      const initialScope: number | 'ALL' =
        res.user.Role === 'Super Admin' ? 'ALL' : (res.user.CompanyID ?? 'ALL');
      setApiCompanyScope(initialScope);
      setActiveCompanyScope(initialScope);
      setCompanies(res.companies ?? []);
      setUser(res.user);
      setNeedsSetup(false);
      bumpActivityLog();
      showToast(
        welcomeTitle ?? `Signed in as ${res.user.FullName}`,
        `${res.user.Role} · Activity logged`,
        'success'
      );
    },
    [bumpActivityLog, showToast]
  );

  const loginWithCredentials = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<LoginResponse>('/api/auth/login', { email, password });
      applyLoginSession(res);
    },
    [applyLoginSession]
  );

  const bootstrapSuperAdmin = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await api.post<LoginResponse>('/api/auth/bootstrap', {
        fullName,
        email,
        password,
      });
      applyLoginSession(res, `Platform Super Admin provisioned (${res.user.FullName})`);
    },
    [applyLoginSession]
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore network errors during logout
    }
    setApiToken(null);
    setApiCompanyScope('ALL');
    setUser(null);
    setCompanies([]);
    setActiveCompanyScope('ALL');
    showToast('Signed out', 'Session closed and logout recorded in Activity Log', 'info');
  }, [showToast]);

  const switchCompanyScope = useCallback(
    async (target: number | 'ALL') => {
      if (!user || user.Role !== 'Super Admin') return;
      const res = await api.post<{ activeCompanyId: number | null; companyName: string }>(
        '/api/auth/switch-company',
        { targetCompanyId: target === 'ALL' ? null : target }
      );
      const nextScope = res.activeCompanyId === null ? 'ALL' : res.activeCompanyId;
      setApiCompanyScope(nextScope);
      setActiveCompanyScope(nextScope);
      bumpActivityLog();
      showToast('Workspace Switched', `${res.companyName} · Recorded in Activity Log`, 'info');
    },
    [bumpActivityLog, showToast, user]
  );

  const refreshCompanies = useCallback(async () => {
    if (!user) return;
    const res = await api.get<{ companies: Company[] }>('/api/auth/me');
    setCompanies(res.companies ?? []);
  }, [user]);

  const value = useMemo<AuthContextValue>(() => {
    const role = user?.Role;
    const isSuperAdmin = role === 'Super Admin';
    const isCompanyAdmin = role === 'Admin';
    const isTechnician = role === 'IT Technician';
    const isReadOnly = role === 'Read-Only Viewer';

    const activeCompany =
      activeCompanyScope === 'ALL'
        ? null
        : companies.find((c) => c.CompanyID === activeCompanyScope) ?? null;

    return {
      user,
      companies,
      activeCompanyScope,
      activeCompany,
      isSuperAdmin,
      isCompanyAdmin,
      isTechnician,
      isReadOnly,
      canManageCompanies: isSuperAdmin,
      canManageUsers: isSuperAdmin || isCompanyAdmin,
      canManageMastersAndProcurement: isSuperAdmin || isCompanyAdmin,
      canOperateAssets: isSuperAdmin || isCompanyAdmin || isTechnician,
      canDeleteRecords: isSuperAdmin || isCompanyAdmin,
      canImportExcel: isSuperAdmin || isCompanyAdmin,
      activityRefreshKey,
      statusLoading,
      needsSetup,
      persistenceMode,
      bumpActivityLog,
      loginWithCredentials,
      bootstrapSuperAdmin,
      logout,
      switchCompanyScope,
      refreshCompanies,
      refreshAuthStatus,
    };
  }, [
    user,
    companies,
    activeCompanyScope,
    activityRefreshKey,
    statusLoading,
    needsSetup,
    persistenceMode,
    bumpActivityLog,
    loginWithCredentials,
    bootstrapSuperAdmin,
    logout,
    switchCompanyScope,
    refreshCompanies,
    refreshAuthStatus,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

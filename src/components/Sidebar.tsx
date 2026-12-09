import {
  Building2,
  LayoutDashboard,
  Laptop,
  ArrowLeftRight,
  Wrench,
  ShoppingCart,
  Database,
  BarChart3,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { PageKey } from '../types/itam.ts';

interface SidebarProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
  visible: boolean;
}

export function Sidebar({ activePage, onSelectPage, mobileOpen, onCloseMobile }: SidebarProps) {
  const { canManageCompanies, canManageUsers, activeCompany, isSuperAdmin } = useAuth();

  const navItems: NavItem[] = [
    {
      key: 'companies',
      label: 'Company Management',
      icon: Building2,
      visible: canManageCompanies,
    },
    {
      key: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      visible: true,
    },
    {
      key: 'assets',
      label: 'Asset Inventory',
      icon: Laptop,
      visible: true,
    },
    {
      key: 'allocations',
      label: 'Allocations',
      icon: ArrowLeftRight,
      visible: true,
    },
    {
      key: 'maintenance',
      label: 'Maintenance Tracker',
      icon: Wrench,
      visible: true,
    },
    {
      key: 'procurement',
      label: 'PO & Vendors',
      icon: ShoppingCart,
      visible: true,
    },
    {
      key: 'masters',
      label: 'Master Data',
      icon: Database,
      visible: true,
    },
    {
      key: 'reports',
      label: 'Reports & Analytics',
      icon: BarChart3,
      visible: true,
    },
    {
      key: 'users',
      label: 'User & Role Access',
      icon: ShieldCheck,
      visible: canManageUsers,
    },
  ];

  const handleNav = (key: PageKey) => {
    onSelectPage(key);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0C1220] border-r border-slate-800/90 w-64">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white font-display font-bold text-sm shrink-0">
            AC
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap truncate">
            AssetCore ITAM
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1 text-slate-400 hover:text-slate-100"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-800/70">
        <p className="text-[11px] font-medium text-slate-500">Active Scope</p>
        <p className="text-xs font-semibold text-slate-200 truncate mt-0.5">
          {activeCompany
            ? `${activeCompany.CompanyName} (${activeCompany.CompanyCode})`
            : isSuperAdmin
            ? 'All Companies (Global)'
            : 'Workspace'}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = activePage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNav(item.key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
      </nav>

      <div className="px-4 py-3 border-t border-slate-800/80 text-[11px] text-slate-500">
        Multi-Tenant IT Operations Console
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}

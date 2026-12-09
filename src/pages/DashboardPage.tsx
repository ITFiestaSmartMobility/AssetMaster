import { useCallback, useEffect, useState } from 'react';
import {
  Laptop,
  PackageCheck,
  Building2,
  UserCheck,
  Wrench,
  IndianRupee,
  ArrowRight,
  Download,
} from 'lucide-react';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { DashboardSummary, PageKey } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatINR } from '../utils/formatters.ts';

interface DashboardPageProps {
  onNavigate: (page: PageKey) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { activeCompanyScope, activeCompany, isSuperAdmin, bumpActivityLog } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<DashboardSummary>('/api/dashboard');
      setData(res);
    } catch (err) {
      showToast(
        'Failed to load dashboard',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, activeCompanyScope]);

  const handleExportSummary = async () => {
    if (!data) return;
    await exportToExcel({
      rows: data.byCategory.map((c) => ({
        Category: c.category,
        AssetCount: c.count,
        AssetValueINR: c.value,
      })),
      sheetName: 'DashboardSummary',
      fileName: 'AssetCore_Dashboard_Summary.xlsx',
      module: 'Reports',
      entityReference: activeCompany ? activeCompany.CompanyCode : 'Global Overview',
      summary: 'Exported Dashboard Category Breakdown to Excel',
    });
    bumpActivityLog();
    showToast('Dashboard Exported', 'Category breakdown saved as .xlsx · Activity logged');
  };

  const maxCatCount = Math.max(1, ...(data?.byCategory.map((c) => c.count) ?? [1]));
  const maxSiteCount = Math.max(1, ...(data?.topSites.map((s) => s.assetCount) ?? [1]));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            {activeCompany
              ? `${activeCompany.CompanyName} — Operations Dashboard`
              : isSuperAdmin
              ? 'Global Multi-Tenant Operations Dashboard'
              : 'IT Asset Operations Dashboard'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time hardware inventory, user/site allocations, and maintenance expenditure.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportSummary}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Summary
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assets')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
          >
            <span>Open Inventory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      {loading || !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl border border-slate-800 bg-[#111827] animate-pulse p-5"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Total Assets</span>
              <Laptop className="w-4 h-4 text-indigo-400" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-2">
              {data.totalAssets}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-1">
              {formatINR(data.totalAssetValue)} capex
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>In Stock</span>
              <PackageCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-2">
              {data.inStock}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Ready for deployment</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Allocated to Sites</span>
              <Building2 className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-2">
              {data.allocatedToSites}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Client site deployments</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Allocated to Users</span>
              <UserCheck className="w-4 h-4 text-indigo-400" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-indigo-300 mt-2">
              {data.allocatedToUsers}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Employee assignments</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>In Maintenance</span>
              <Wrench className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-2">
              {data.inMaintenance}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{data.retired} retired</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Maintenance Spend</span>
              <IndianRupee className="w-4 h-4 text-rose-400" />
            </div>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-2 truncate">
              {formatINR(data.totalMaintenanceSpend)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Cumulative repair cost</p>
          </div>
        </div>
      )}

      {/* Interactive Charts Row */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart 1: Assets by Device Category */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display">
                  Assets by Device Category
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hardware distribution & capital value across categories
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('assets')}
                className="text-xs font-medium text-indigo-300 hover:text-indigo-200 whitespace-nowrap"
              >
                View Inventory →
              </button>
            </div>

            {data.byCategory.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No assets registered in this workspace yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.byCategory.map((item) => {
                  const pct = Math.round((item.count / Math.max(1, data.totalAssets)) * 100);
                  const widthPct = Math.max(8, Math.round((item.count / maxCatCount) * 100));
                  const active = hoveredCategory === item.category;
                  return (
                    <div
                      key={item.category}
                      onMouseEnter={() => setHoveredCategory(item.category)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() => onNavigate('assets')}
                      className="group cursor-pointer rounded-lg p-2 -mx-2 hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-200">{item.category}</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {item.count} units · {pct}% ·{' '}
                          <span className="text-slate-400">{formatINR(item.value)}</span>
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#090D16] overflow-hidden border border-slate-800/80">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className={`h-full rounded-full transition-all duration-200 ${
                            active ? 'bg-indigo-400' : 'bg-indigo-600'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chart 2: Top Client Sites by Asset Count */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display">
                  Top Client Sites by Asset Count
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Exclusive site-allocated hardware footprint
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-indigo-300 hover:text-indigo-200 whitespace-nowrap"
              >
                Site Matrix →
              </button>
            </div>

            {data.topSites.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No client sites configured in this workspace yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.topSites.map((site) => {
                  const widthPct =
                    site.assetCount === 0
                      ? 0
                      : Math.max(10, Math.round((site.assetCount / maxSiteCount) * 100));
                  return (
                    <div
                      key={site.siteId}
                      onClick={() => onNavigate('allocations')}
                      className="cursor-pointer rounded-lg p-2 -mx-2 hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-200 truncate block">
                            {site.siteName}
                          </span>
                          <span className="text-[11px] text-slate-400 truncate block">
                            {site.clientName}
                            {activeCompanyScope === 'ALL' && site.companyName
                              ? ` · ${site.companyName}`
                              : ''}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-sky-300 shrink-0">
                          {site.assetCount} {site.assetCount === 1 ? 'asset' : 'assets'}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#090D16] overflow-hidden border border-slate-800/80">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className="h-full rounded-full bg-sky-500 transition-all duration-200"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <PageActivityLog
        moduleFilter="ALL"
        title="Workspace Activity Log"
        defaultOpen={false}
      />
    </div>
  );
}

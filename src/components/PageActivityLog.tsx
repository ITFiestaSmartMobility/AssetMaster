import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, History, Search, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import type { ActionType, ActivityLog } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDateTime } from '../utils/formatters.ts';

interface PageActivityLogProps {
  /** Comma-separated modules (e.g. "Assets", "UserManagement,Auth") or "ALL" */
  moduleFilter: string;
  title?: string;
  defaultOpen?: boolean;
}

const ACTION_COLORS: Record<ActionType, string> = {
  LOGIN: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  LOGOUT: 'bg-slate-700/60 text-slate-300 border-slate-600/50',
  CREATE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  UPDATE: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  DELETE: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  ALLOCATE: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  RETURN: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  EXPORT: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  IMPORT: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  SUSPEND: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function PageActivityLog({
  moduleFilter,
  title = 'Page Activity Log',
  defaultOpen = false,
}: PageActivityLogProps) {
  const { activeCompanyScope, activeCompany, activityRefreshKey } = useAuth();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (moduleFilter && moduleFilter !== 'ALL') params.set('module', moduleFilter);
        if (actionFilter !== 'ALL') params.set('actionType', actionFilter);
        if (search.trim()) params.set('search', search.trim());

        const res = await api.get<{ logs: ActivityLog[] }>(
          `/api/activity-logs?${params.toString()}`
        );
        if (!cancelled) {
          setLogs(res.logs ?? []);
        }
      } catch {
        if (!cancelled) setLogs([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [moduleFilter, actionFilter, search, activeCompanyScope, activityRefreshKey]);

  const latest = logs[0];

  const handleExportLogs = async () => {
    const primaryModule =
      moduleFilter === 'ALL' ? 'Reports' : (moduleFilter.split(',')[0] as ActivityLog['Module']);
    await exportToExcel({
      rows: logs.map((l) => ({
        LogID: l.LogID,
        Timestamp: formatDateTime(l.Timestamp),
        Company: l.CompanyName ?? 'Global Platform',
        Module: l.Module,
        ActionType: l.ActionType,
        PerformedBy: l.PerformedBy,
        EntityReference: l.EntityReference,
        Summary: l.Summary,
      })),
      sheetName: 'ActivityLogs',
      fileName: `AssetCore_ActivityLog_${moduleFilter.replace(/,/g, '_')}.xlsx`,
      module: primaryModule,
      entityReference: `${moduleFilter} Activity Logs`,
      summary: `Exported ${logs.length} audit log entries for ${moduleFilter}`,
    });
  };

  return (
    <section className="mt-8 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-indigo-400 shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span>{title}</span>
              <span className="text-slate-500 font-normal">·</span>
              <span className="text-xs font-mono tabular-nums text-indigo-300">
                {logs.length} {logs.length === 1 ? 'event' : 'events'}
              </span>
              <span className="text-slate-500 font-normal hidden sm:inline">·</span>
              <span className="text-xs font-normal text-slate-400 hidden sm:inline truncate">
                {activeCompany
                  ? `${activeCompany.CompanyName} (${moduleFilter})`
                  : `All Companies (${moduleFilter})`}
              </span>
            </div>
            {!isOpen && latest && (
              <p className="text-xs text-slate-400 truncate mt-0.5 max-w-2xl">
                Latest: [{latest.ActionType}] {latest.Summary} — {formatDateTime(latest.Timestamp)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-400 shrink-0 whitespace-nowrap">
          <span>{isOpen ? 'Collapse Log' : 'Expand Audit Trail'}</span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search user, entity tag, or summary..."
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                aria-label="Filter by action type"
                className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Actions</option>
                <option value="LOGIN">LOGIN</option>
                <option value="LOGOUT">LOGOUT</option>
                <option value="CREATE">CREATE</option>
                <option value="UPDATE">UPDATE</option>
                <option value="DELETE">DELETE</option>
                <option value="ALLOCATE">ALLOCATE</option>
                <option value="RETURN">RETURN</option>
                <option value="EXPORT">EXPORT</option>
                <option value="IMPORT">IMPORT</option>
                <option value="SUSPEND">SUSPEND</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Log (.xlsx)
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Action</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Module</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Performed By</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Entity Ref</th>
                  <th className="py-2.5 px-3 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      Loading module audit trail...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No activity records match the current filter for this workspace.
                    </td>
                  </tr>
                ) : (
                  logs.slice(0, 40).map((log) => (
                    <tr key={log.LogID} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatDateTime(log.Timestamp)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-mono font-medium border ${
                            ACTION_COLORS[log.ActionType] ??
                            'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {log.ActionType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                        {log.Module}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                        {log.PerformedBy}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-indigo-300 whitespace-nowrap">
                        {log.EntityReference}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 min-w-[260px]">
                        {log.Summary}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

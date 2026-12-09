import { useCallback, useEffect, useState } from 'react';
import { Download, Building2, Users, TrendingUp } from 'lucide-react';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { MaintenanceVsPurchaseRow, SiteAllocationReportRow } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDate, formatINR } from '../utils/formatters.ts';

interface UserWiseRow {
  assetId: number;
  companyName: string;
  assetTag: string;
  category: string;
  brandModel: string;
  serialNumber: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  email: string;
  assignedDate: string;
  purchasePrice: number;
}

interface ReportsResponse {
  categoryColumns: string[];
  siteWiseRows: SiteAllocationReportRow[];
  userWiseRows: UserWiseRow[];
  maintenanceVsPurchaseRows: MaintenanceVsPurchaseRow[];
}

export function ReportsPage() {
  const { activeCompanyScope, isSuperAdmin, bumpActivityLog } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'site-wise' | 'user-wise' | 'maint-vs-purchase'>('site-wise');
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<ReportsResponse>('/api/reports');
      setData(res);
    } catch (err) {
      showToast('Failed to load reports', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports, activeCompanyScope]);

  // Compute column totals for Site-Wise Allocation Matrix
  const siteColumnTotals: Record<string, number> = {};
  let siteGrandTotal = 0;
  if (data) {
    for (const col of data.categoryColumns) {
      siteColumnTotals[col] = 0;
    }
    for (const row of data.siteWiseRows) {
      for (const col of data.categoryColumns) {
        siteColumnTotals[col] += row.categoryCounts[col] ?? 0;
      }
      siteGrandTotal += row.total;
    }
  }

  const handleExportCurrentReport = async () => {
    if (!data) return;
    if (tab === 'site-wise') {
      const rows = data.siteWiseRows.map((r) => {
        const record: Record<string, unknown> = {
          SiteCode: r.siteCode,
          SiteName: r.siteName,
          ClientName: r.clientName,
          Location: r.location,
        };
        if (isSuperAdmin && activeCompanyScope === 'ALL') {
          record.Company = r.companyName;
        }
        for (const col of data.categoryColumns) {
          record[col] = r.categoryCounts[col] ?? 0;
        }
        record.RowTotal = r.total;
        return record;
      });
      await exportToExcel({
        rows,
        sheetName: 'SiteWiseAllocation',
        fileName: 'AssetCore_Site_Wise_Allocation_Report.xlsx',
        module: 'Reports',
        entityReference: 'Site-Wise Allocation Report',
        summary: `Exported Site-Wise Allocation Matrix (${data.siteWiseRows.length} sites) to Excel`,
      });
    } else if (tab === 'user-wise') {
      await exportToExcel({
        rows: data.userWiseRows.map((r) => ({
          EmployeeCode: r.employeeCode,
          EmployeeName: r.employeeName,
          Department: r.department,
          AssetTag: r.assetTag,
          Category: r.category,
          Device: r.brandModel,
          SerialNumber: r.serialNumber,
          AssignedDate: formatDate(r.assignedDate),
          PurchasePriceINR: r.purchasePrice,
        })),
        sheetName: 'UserWiseAllocation',
        fileName: 'AssetCore_User_Wise_Allocation_Report.xlsx',
        module: 'Reports',
        entityReference: 'User-Wise Allocation Report',
        summary: `Exported User-Wise Allocation Report (${data.userWiseRows.length} rows) to Excel`,
      });
    } else {
      await exportToExcel({
        rows: data.maintenanceVsPurchaseRows.map((r) => ({
          AssetTag: r.assetTag,
          Category: r.category,
          Model: r.model,
          Status: r.status,
          PurchasePriceINR: r.purchasePrice,
          TotalMaintenanceINR: r.totalMaintenanceCost,
          RepairCount: r.repairCount,
          CostRatioPercent: r.costRatioPercent,
        })),
        sheetName: 'MaintVsPurchase',
        fileName: 'AssetCore_Maintenance_vs_Purchase_Report.xlsx',
        module: 'Reports',
        entityReference: 'Maintenance vs Purchase Report',
        summary: `Exported Maintenance Cost vs Purchase Price Report (${data.maintenanceVsPurchaseRows.length} assets) to Excel`,
      });
    }
    bumpActivityLog();
    showToast('Report Exported', 'Excel workbook downloaded · Activity logged');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">Reports & Analytics</h1>
          <p className="text-sm text-slate-400 mt-1">
            Site-wise device matrices, employee allocation audits, and maintenance-to-purchase cost ratios.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCurrentReport}
          disabled={!data}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Report to Excel
        </button>
      </div>

      {/* Report Selector Tabs */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#090D16] border border-slate-800 w-fit">
          <button
            type="button"
            onClick={() => setTab('site-wise')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'site-wise'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Site-Wise Allocation Matrix
          </button>
          <button
            type="button"
            onClick={() => setTab('user-wise')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'user-wise'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            User-Wise Allocation Report
          </button>
          <button
            type="button"
            onClick={() => setTab('maint-vs-purchase')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'maint-vs-purchase'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Maintenance Cost vs. Purchase Price
          </button>
        </div>
      </div>

      {/* Report Tables */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          {loading || !data ? (
            <div className="py-12 text-center text-xs text-slate-400">Generating report...</div>
          ) : tab === 'site-wise' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Client Site</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Client & Location</th>
                  {data.categoryColumns.map((col) => (
                    <th key={col} className="py-3 px-3 font-medium text-right whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="py-3 px-4 font-semibold text-right text-indigo-300 whitespace-nowrap">
                    Site Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.siteWiseRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={data.categoryColumns.length + 3}
                      className="py-10 text-center text-slate-400"
                    >
                      No client sites configured in this workspace.
                    </td>
                  </tr>
                ) : (
                  data.siteWiseRows.map((row) => (
                    <tr key={row.siteId} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{row.siteName}</div>
                        <div className="text-[11px] font-mono text-indigo-300">{row.siteCode}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-200">{row.clientName}</div>
                        <div className="text-[11px] text-slate-400">
                          {row.location}
                          {isSuperAdmin && activeCompanyScope === 'ALL'
                            ? ` · ${row.companyName}`
                            : ''}
                        </div>
                      </td>
                      {data.categoryColumns.map((col) => {
                        const val = row.categoryCounts[col] ?? 0;
                        return (
                          <td
                            key={col}
                            className={`py-3 px-3 text-right font-mono tabular-nums ${
                              val > 0 ? 'text-slate-100 font-semibold' : 'text-slate-600'
                            }`}
                          >
                            {val}
                          </td>
                        );
                      })}
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-indigo-300">
                        {row.total}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {data.siteWiseRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-700 bg-[#090D16] font-semibold">
                    <td colSpan={2} className="py-3 px-4 text-slate-200">
                      Category Totals (All Sites)
                    </td>
                    {data.categoryColumns.map((col) => (
                      <td
                        key={col}
                        className="py-3 px-3 text-right font-mono tabular-nums text-slate-100"
                      >
                        {siteColumnTotals[col] ?? 0}
                      </td>
                    ))}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 font-bold">
                      {siteGrandTotal}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : tab === 'user-wise' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Employee</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Department</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Asset Tag</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Category & Model</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Serial #</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Assigned Date</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Value (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.userWiseRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No assets are currently assigned to individual users.
                    </td>
                  </tr>
                ) : (
                  data.userWiseRows.map((row) => (
                    <tr key={row.assetId} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{row.employeeName}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {row.employeeCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {row.department}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                        {row.assetTag}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-slate-100">{row.brandModel}</span>
                        <span className="text-slate-400 ml-2">· {row.category}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                        {row.serialNumber}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatDate(row.assignedDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatINR(row.purchasePrice)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Asset Tag</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Device & Category</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                    Purchase Price
                  </th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                    Maintenance Spend
                  </th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Repairs</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Cost Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.maintenanceVsPurchaseRows
                  .slice()
                  .sort((a, b) => b.totalMaintenanceCost - a.totalMaintenanceCost)
                  .map((row) => (
                    <tr key={row.assetId} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                        {row.assetTag}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-100">{row.model}</span>
                        <span className="text-slate-400 ml-2">· {row.category}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatINR(row.purchasePrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                        {formatINR(row.totalMaintenanceCost)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {row.repairCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.costRatioPercent >= 25
                              ? 'text-rose-400 font-semibold'
                              : row.costRatioPercent > 0
                              ? 'text-amber-300'
                              : 'text-slate-500'
                          }
                        >
                          {row.costRatioPercent}%
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <PageActivityLog moduleFilter="Reports" title="Reports & Exports Activity Log" />
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Download, RotateCcw, UserCheck, Building2, Search } from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { AllocationHistory, Asset, ClientSite, EmployeeUser } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDateTime } from '../utils/formatters.ts';

interface AllocationsResponse {
  assets: Asset[];
  users: EmployeeUser[];
  sites: ClientSite[];
  history: AllocationHistory[];
}

export function AllocationsPage() {
  const { activeCompanyScope, canOperateAssets, bumpActivityLog } = useAuth();
  const { showToast } = useToast();

  const [assets, setAssets] = useState<Asset[]>([]);
  const [users, setUsers] = useState<EmployeeUser[]>([]);
  const [sites, setSites] = useState<ClientSite[]>([]);
  const [history, setHistory] = useState<AllocationHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [search, setSearch] = useState('');

  // Check-Out Form State (Exclusive Rule)
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [allocationType, setAllocationType] = useState<'User' | 'Site'>('User');
  const [targetId, setTargetId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Return Modal State
  const [returnAssetTarget, setReturnAssetTarget] = useState<Asset | null>(null);
  const [returnRemarks, setReturnRemarks] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<AllocationsResponse>('/api/allocations');
      setAssets(res.assets);
      setUsers(res.users);
      setSites(res.sites);
      setHistory(res.history);
    } catch (err) {
      showToast(
        'Failed to load allocations',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, activeCompanyScope]);

  const availableAssets = assets.filter(
    (a) => a.AllocationType === 'None' && a.Status === 'In Stock'
  );
  const activeAllocatedAssets = assets.filter((a) => a.AllocationType !== 'None');
  const selectedAssetObj = availableAssets.find((a) => String(a.AssetID) === selectedAssetId);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/api/allocations/allocate', {
        AssetID: Number(selectedAssetId),
        AllocationType: allocationType,
        AllocatedUserID: allocationType === 'User' ? Number(targetId) : null,
        AllocatedSiteID: allocationType === 'Site' ? Number(targetId) : null,
        Remarks: remarks,
      });
      showToast(
        'Asset Checked Out',
        `Assigned exclusively to ${allocationType} · Activity logged`
      );
      setCheckoutOpen(false);
      setSelectedAssetId('');
      setTargetId('');
      setRemarks('');
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Checkout Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnAssetTarget) return;
    setSubmitting(true);
    try {
      await api.post('/api/allocations/return', {
        AssetID: returnAssetTarget.AssetID,
        Remarks: returnRemarks,
      });
      showToast(
        'Asset Returned',
        `${returnAssetTarget.AssetTag} returned to In Stock · Activity logged`
      );
      setReturnAssetTarget(null);
      setReturnRemarks('');
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Return Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredActive = activeAllocatedAssets.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.AssetTag.toLowerCase().includes(q) ||
      a.Model.toLowerCase().includes(q) ||
      (a.AllocatedUserName ?? '').toLowerCase().includes(q) ||
      (a.AllocatedSiteName ?? '').toLowerCase().includes(q)
    );
  });

  const filteredHistory = history.filter((h) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (h.AssetTag ?? '').toLowerCase().includes(q) ||
      (h.AssetModel ?? '').toLowerCase().includes(q) ||
      (h.AllocatedUserName ?? '').toLowerCase().includes(q) ||
      (h.AllocatedSiteName ?? '').toLowerCase().includes(q) ||
      h.Remarks.toLowerCase().includes(q)
    );
  });

  const handleExport = async () => {
    if (tab === 'active') {
      await exportToExcel({
        rows: filteredActive.map((a) => ({
          AssetTag: a.AssetTag,
          Category: a.Category,
          Device: `${a.Brand} ${a.Model}`,
          SerialNumber: a.SerialNumber,
          AllocationType: a.AllocationType,
          AssignedTo: a.AllocatedUserName ?? a.AllocatedSiteName ?? '',
        })),
        sheetName: 'ActiveAllocations',
        fileName: 'AssetCore_Active_Allocations.xlsx',
        module: 'Allocations',
        entityReference: `${filteredActive.length} Active Allocations`,
        summary: `Exported ${filteredActive.length} active allocations to Excel`,
      });
    } else {
      await exportToExcel({
        rows: filteredHistory.map((h) => ({
          AssetTag: h.AssetTag ?? '',
          Device: h.AssetModel ?? '',
          AllocationType: h.AllocationType,
          AssignedTo: h.AllocatedUserName ?? h.AllocatedSiteName ?? '',
          AssignedDate: formatDateTime(h.AssignedDate),
          ReturnedDate: h.ReturnedDate ? formatDateTime(h.ReturnedDate) : 'Active',
          AssignedBy: h.AssignedBy,
          Remarks: h.Remarks,
        })),
        sheetName: 'AllocationHistory',
        fileName: 'AssetCore_Allocation_History.xlsx',
        module: 'Allocations',
        entityReference: `${filteredHistory.length} History Records`,
        summary: `Exported ${filteredHistory.length} allocation history records to Excel`,
      });
    }
    bumpActivityLog();
    showToast('Excel Exported', 'Allocation records exported · Activity logged');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            Allocations (Users & Client Sites)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Exclusive assignment rule: each asset is checked out to either an individual Employee or a Client Site—never both.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canOperateAssets && (
            <button
              type="button"
              onClick={() => {
                setSelectedAssetId(availableAssets[0] ? String(availableAssets[0].AssetID) : '');
                setAllocationType('User');
                setTargetId('');
                setRemarks('');
                setCheckoutOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Check Out Asset
            </button>
          )}
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090D16] border border-slate-800 w-fit">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'active'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Active Allocations ({activeAllocatedAssets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'history'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Allocation History ({history.length})
          </button>
        </div>

        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by Asset Tag, employee, or client site..."
            className="w-full rounded-lg border border-slate-800 bg-[#090D16] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Active Allocations Table */}
      {tab === 'active' ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Asset Tag</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Category & Model</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Allocation Type</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Assigned Target</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Loading active allocations...
                    </td>
                  </tr>
                ) : filteredActive.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No active allocations match your search.
                    </td>
                  </tr>
                ) : (
                  filteredActive.map((a) => (
                    <tr key={a.AssetID} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                        {a.AssetTag}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-slate-100">
                          {a.Brand} {a.Model}
                        </span>
                        <span className="text-slate-400 ml-2">· {a.Category}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={a.AllocationType} />
                      </td>
                      <td className="py-3 px-4 text-slate-200">
                        {a.AllocatedUserName ?? a.AllocatedSiteName}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canOperateAssets ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReturnAssetTarget(a);
                              setReturnRemarks('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-3 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Return to Stock
                          </button>
                        ) : (
                          <span className="text-slate-500">Read-Only</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Asset Tag</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Assigned To</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Assigned Date</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Returned Date</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Assigned By</th>
                  <th className="py-3 px-4 font-medium">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No allocation history records found.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((h) => (
                    <tr key={h.AllocationID} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-indigo-300">{h.AssetTag}</div>
                        <div className="text-[11px] text-slate-400">{h.AssetModel}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={h.AllocationType} />
                      </td>
                      <td className="py-3 px-4 text-slate-200">
                        {h.AllocatedUserName ?? h.AllocatedSiteName}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatDateTime(h.AssignedDate)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        {h.ReturnedDate ? (
                          <span className="text-slate-400">{formatDateTime(h.ReturnedDate)}</span>
                        ) : (
                          <span className="text-emerald-400 font-medium">Currently Active</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{h.AssignedBy}</td>
                      <td className="py-3 px-4 text-slate-400">{h.Remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Check Out Modal */}
      <Modal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Check Out Asset (Exclusive Assignment)"
        subtitle="Select an In-Stock asset and assign exclusively to an Employee User OR a Client Site."
      >
        <form onSubmit={handleCheckout} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-300 mb-1">In-Stock Asset *</label>
            <select
              required
              value={selectedAssetId}
              onChange={(e) => {
                setSelectedAssetId(e.target.value);
                setTargetId('');
              }}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            >
              <option value="">Select available asset...</option>
              {availableAssets.map((a) => (
                <option key={a.AssetID} value={a.AssetID}>
                  {a.AssetTag} — {a.Brand} {a.Model} ({a.Category}) [{a.CompanyCode}]
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#090D16] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setAllocationType('User');
                setTargetId('');
              }}
              className={`flex items-center justify-center gap-2 rounded-md py-2 font-medium transition-colors ${
                allocationType === 'User'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Assign to Individual User
            </button>
            <button
              type="button"
              onClick={() => {
                setAllocationType('Site');
                setTargetId('');
              }}
              className={`flex items-center justify-center gap-2 rounded-md py-2 font-medium transition-colors ${
                allocationType === 'Site'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Assign to Client Site
            </button>
          </div>

          {allocationType === 'User' ? (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Employee *</label>
              <select
                required
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                <option value="">Choose employee...</option>
                {users
                  .filter(
                    (u) =>
                      u.IsActive &&
                      (!selectedAssetObj || u.CompanyID === selectedAssetObj.CompanyID)
                  )
                  .map((u) => (
                    <option key={u.UserID} value={u.UserID}>
                      {u.FullName} ({u.EmployeeCode}) · {u.Department}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Client Site *</label>
              <select
                required
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                <option value="">Choose client site...</option>
                {sites
                  .filter(
                    (s) =>
                      s.IsActive &&
                      (!selectedAssetObj || s.CompanyID === selectedAssetObj.CompanyID)
                  )
                  .map((s) => (
                    <option key={s.SiteID} value={s.SiteID}>
                      {s.SiteName} ({s.SiteCode}) · {s.ClientName}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-300 mb-1">Remarks</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Deployment ticket, accessories included, etc."
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCheckoutOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedAssetId}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? 'Allocating...' : 'Confirm Check-Out'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Return Modal */}
      <Modal
        isOpen={Boolean(returnAssetTarget)}
        onClose={() => setReturnAssetTarget(null)}
        title={`Return Asset ${returnAssetTarget?.AssetTag ?? ''}`}
        subtitle="Clears current assignment and marks asset In Stock."
      >
        {returnAssetTarget && (
          <form onSubmit={handleReturn} className="space-y-4 text-xs">
            <p className="text-slate-300">
              Returning{' '}
              <strong className="text-white">
                {returnAssetTarget.Brand} {returnAssetTarget.Model}
              </strong>{' '}
              from{' '}
              <strong className="text-indigo-300">
                {returnAssetTarget.AllocatedUserName ?? returnAssetTarget.AllocatedSiteName}
              </strong>
              .
            </p>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Return Condition Remarks</label>
              <input
                type="text"
                value={returnRemarks}
                onChange={(e) => setReturnRemarks(e.target.value)}
                placeholder="Verified hardware condition, accessories returned..."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnAssetTarget(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                Confirm Return
              </button>
            </div>
          </form>
        )}
      </Modal>

      <PageActivityLog moduleFilter="Allocations" title="Allocations Activity Log" />
    </div>
  );
}

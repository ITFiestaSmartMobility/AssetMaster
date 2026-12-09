import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Download, Edit3, Trash2, Wrench, IndianRupee } from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { Asset, MaintenanceLog, MaintenanceStatus, Vendor } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDate, formatINR } from '../utils/formatters.ts';

interface MaintenanceResponse {
  logs: MaintenanceLog[];
  assets: Asset[];
  vendors: Vendor[];
  summary: {
    totalSpend: number;
    totalRecords: number;
    inProgressCount: number;
    highestCostAssets: Array<{
      assetId: number;
      assetTag: string;
      model: string;
      totalCost: number;
      count: number;
    }>;
  };
}

export function MaintenancePage() {
  const { activeCompanyScope, canOperateAssets, canDeleteRecords, bumpActivityLog } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<MaintenanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceLog | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    AssetID: '',
    ServiceVendorID: '',
    MaintenanceDate: new Date().toISOString().slice(0, 10),
    IssueDescription: '',
    WorkPerformed: '',
    Cost: '',
    Status: 'Scheduled' as MaintenanceStatus,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<MaintenanceResponse>('/api/maintenance');
      setData(res);
    } catch (err) {
      showToast(
        'Failed to load maintenance logs',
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

  const openCreate = () => {
    setEditing(null);
    setForm({
      AssetID: data?.assets[0] ? String(data.assets[0].AssetID) : '',
      ServiceVendorID: '',
      MaintenanceDate: new Date().toISOString().slice(0, 10),
      IssueDescription: '',
      WorkPerformed: '',
      Cost: '',
      Status: 'Scheduled',
    });
    setModalOpen(true);
  };

  const openEdit = (log: MaintenanceLog) => {
    setEditing(log);
    setForm({
      AssetID: String(log.AssetID),
      ServiceVendorID: log.ServiceVendorID ? String(log.ServiceVendorID) : '',
      MaintenanceDate: log.MaintenanceDate,
      IssueDescription: log.IssueDescription,
      WorkPerformed: log.WorkPerformed,
      Cost: String(log.Cost),
      Status: log.Status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/maintenance/${editing.MaintenanceID}`, {
          ServiceVendorID: form.ServiceVendorID ? Number(form.ServiceVendorID) : null,
          MaintenanceDate: form.MaintenanceDate,
          IssueDescription: form.IssueDescription,
          WorkPerformed: form.WorkPerformed,
          Cost: Number(form.Cost) || 0,
          Status: form.Status,
        });
        showToast('Maintenance Updated', `Record #${editing.MaintenanceID} saved · Activity logged`);
      } else {
        await api.post('/api/maintenance', {
          AssetID: Number(form.AssetID),
          ServiceVendorID: form.ServiceVendorID ? Number(form.ServiceVendorID) : null,
          MaintenanceDate: form.MaintenanceDate,
          IssueDescription: form.IssueDescription,
          WorkPerformed: form.WorkPerformed,
          Cost: Number(form.Cost) || 0,
          Status: form.Status,
        });
        showToast('Maintenance Logged', 'Repair record added · Activity logged');
      }
      setModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (log: MaintenanceLog) => {
    try {
      await api.delete(`/api/maintenance/${log.MaintenanceID}`);
      showToast('Record Deleted', `Maintenance #${log.MaintenanceID} deleted · Activity logged`);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const filteredLogs = (data?.logs ?? []).filter(
    (l) => statusFilter === 'ALL' || l.Status === statusFilter
  );

  const handleExport = async () => {
    await exportToExcel({
      rows: filteredLogs.map((l) => ({
        MaintenanceID: l.MaintenanceID,
        AssetTag: l.AssetTag ?? '',
        Device: l.AssetModel ?? '',
        ServiceVendor: l.ServiceVendorName ?? '',
        Date: l.MaintenanceDate,
        IssueDescription: l.IssueDescription,
        WorkPerformed: l.WorkPerformed,
        CostINR: l.Cost,
        Status: l.Status,
      })),
      sheetName: 'MaintenanceLogs',
      fileName: 'AssetCore_Maintenance_Tracker.xlsx',
      module: 'Maintenance',
      entityReference: `${filteredLogs.length} Repair Logs`,
      summary: `Exported ${filteredLogs.length} maintenance logs to Excel`,
    });
    bumpActivityLog();
    showToast('Excel Exported', 'Maintenance logs exported · Activity logged');
  };

  const selectedAsset = data?.assets.find((a) => String(a.AssetID) === form.AssetID);
  const matchingVendors = (data?.vendors ?? []).filter(
    (v) => !selectedAsset || v.CompanyID === selectedAsset.CompanyID
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">Maintenance Tracker</h1>
          <p className="text-sm text-slate-400 mt-1">
            Schedule repairs, track vendor turnaround, and monitor cumulative hardware maintenance expenditure.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canOperateAssets && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Log Repair
            </button>
          )}
        </div>
      </div>

      {/* Summary Banner: Total Spend & Highest-Cost Assets */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Total Maintenance Spend</span>
                <IndianRupee className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-100 mt-2">
                {formatINR(data.summary.totalSpend)}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800">
              <span>{data.summary.totalRecords} total tickets</span>
              <span>·</span>
              <span className="text-amber-300">{data.summary.inProgressCount} in progress</span>
            </div>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <Wrench className="w-3.5 h-3.5 text-indigo-400" />
                Highest-Cost Assets by Maintenance Spend
              </h2>
              <span className="text-[11px] text-slate-400">Cumulative INR</span>
            </div>

            {data.summary.highestCostAssets.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No maintenance expenses recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {data.summary.highestCostAssets.slice(0, 3).map((item) => (
                  <div
                    key={item.assetId}
                    className="rounded-lg border border-slate-800 bg-[#090D16] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-indigo-300">
                        {item.assetTag}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {item.count} {item.count === 1 ? 'repair' : 'repairs'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 truncate mt-1">{item.model}</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-amber-300 mt-1.5">
                      {formatINR(item.totalCost)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111827] p-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090D16] border border-slate-800">
          {['ALL', 'Scheduled', 'In Progress', 'Completed'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {st === 'ALL' ? 'All Tickets' : st}
            </button>
          ))}
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          {filteredLogs.length} records
        </span>
      </div>

      {/* Maintenance Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                <th className="py-3 px-4 font-medium whitespace-nowrap">Date</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Asset</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Service Vendor</th>
                <th className="py-3 px-4 font-medium">Issue & Work Performed</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Cost (INR)</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading maintenance records...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No maintenance logs match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.MaintenanceID} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatDate(log.MaintenanceDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-indigo-300">
                        {log.AssetTag}
                      </div>
                      <div className="text-[11px] text-slate-400">{log.AssetModel}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {log.ServiceVendorName}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="text-slate-100 font-medium">{log.IssueDescription}</div>
                      {log.WorkPerformed && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {log.WorkPerformed}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-100 whitespace-nowrap">
                      {formatINR(log.Cost)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={log.Status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canOperateAssets ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(log)}
                            className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white hover:bg-slate-800"
                            title="Update Maintenance"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() => handleDelete(log)}
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              title="Delete Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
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

      {/* Add / Edit Maintenance Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Update Maintenance #${editing.MaintenanceID}` : 'Log Hardware Maintenance'}
        subtitle="Setting status to In Progress automatically flags unassigned assets as In Maintenance."
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-300 mb-1">Hardware Asset *</label>
            <select
              required
              disabled={Boolean(editing)}
              value={form.AssetID}
              onChange={(e) => setForm({ ...form, AssetID: e.target.value, ServiceVendorID: '' })}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 disabled:opacity-50"
            >
              {(data?.assets ?? []).map((a) => (
                <option key={a.AssetID} value={a.AssetID}>
                  {a.AssetTag} — {a.Brand} {a.Model} [{a.CompanyCode}]
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Service Vendor</label>
              <select
                value={form.ServiceVendorID}
                onChange={(e) => setForm({ ...form, ServiceVendorID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                <option value="">Internal IT Bench</option>
                {matchingVendors.map((v) => (
                  <option key={v.VendorID} value={v.VendorID}>
                    {v.VendorName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Maintenance Date *</label>
              <input
                type="date"
                required
                value={form.MaintenanceDate}
                onChange={(e) => setForm({ ...form, MaintenanceDate: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Issue Description *</label>
            <input
              type="text"
              required
              value={form.IssueDescription}
              onChange={(e) => setForm({ ...form, IssueDescription: e.target.value })}
              placeholder="Fault summary or preventive service description"
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Work Performed</label>
            <input
              type="text"
              value={form.WorkPerformed}
              onChange={(e) => setForm({ ...form, WorkPerformed: e.target.value })}
              placeholder="Parts replaced, diagnostics, calibration..."
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Repair Cost (INR)</label>
              <input
                type="number"
                min="0"
                value={form.Cost}
                onChange={(e) => setForm({ ...form, Cost: e.target.value })}
                placeholder="0"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Status</label>
              <select
                value={form.Status}
                onChange={(e) =>
                  setForm({ ...form, Status: e.target.value as MaintenanceStatus })
                }
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                <option value="Scheduled">Scheduled</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Maintenance'}
            </button>
          </div>
        </form>
      </Modal>

      <PageActivityLog moduleFilter="Maintenance" title="Maintenance Tracker Activity Log" />
    </div>
  );
}

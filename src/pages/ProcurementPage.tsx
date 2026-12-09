import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Download, Edit3, Trash2, Eye, ShoppingCart, Building } from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { Asset, PurchaseOrder, Vendor } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDate, formatINR } from '../utils/formatters.ts';

interface ProcurementResponse {
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
}

export function ProcurementPage() {
  const {
    activeCompanyScope,
    companies,
    isSuperAdmin,
    canManageMastersAndProcurement,
    bumpActivityLog,
  } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'pos' | 'vendors'>('pos');
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);

  // PO Assets inspection modal
  const [poAssetsModal, setPoAssetsModal] = useState<{
    po: PurchaseOrder;
    assets: Asset[];
  } | null>(null);

  // PO Add/Edit Modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null);
  const [poForm, setPoForm] = useState({
    CompanyID: '',
    PONumber: '',
    VendorID: '',
    OrderDate: new Date().toISOString().slice(0, 10),
    TotalAmount: '',
    Notes: '',
  });

  // Vendor Add/Edit Modal
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vendorForm, setVendorForm] = useState({
    CompanyID: '',
    VendorName: '',
    ContactPerson: '',
    Phone: '',
    Email: '',
    Address: '',
  });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<ProcurementResponse>('/api/procurement');
      setPurchaseOrders(res.purchaseOrders);
      setVendors(res.vendors);
    } catch (err) {
      showToast(
        'Failed to load procurement data',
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

  const inspectPOAssets = async (po: PurchaseOrder) => {
    try {
      const res = await api.get<{ purchaseOrder: PurchaseOrder; assets: Asset[] }>(
        `/api/procurement/purchase-orders/${po.PurchaseOrderID}/assets`
      );
      setPoAssetsModal({ po: res.purchaseOrder, assets: res.assets });
    } catch (err) {
      showToast('Failed to load PO assets', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const openCreatePO = () => {
    const cid =
      activeCompanyScope !== 'ALL'
        ? String(activeCompanyScope)
        : companies[0]
        ? String(companies[0].CompanyID)
        : '';
    setEditingPO(null);
    setPoForm({
      CompanyID: cid,
      PONumber: '',
      VendorID: '',
      OrderDate: new Date().toISOString().slice(0, 10),
      TotalAmount: '',
      Notes: '',
    });
    setPoModalOpen(true);
  };

  const openEditPO = (po: PurchaseOrder) => {
    setEditingPO(po);
    setPoForm({
      CompanyID: String(po.CompanyID),
      PONumber: po.PONumber,
      VendorID: String(po.VendorID),
      OrderDate: po.OrderDate,
      TotalAmount: String(po.TotalAmount),
      Notes: po.Notes,
    });
    setPoModalOpen(true);
  };

  const handleSavePO = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingPO) {
        await api.put(`/api/procurement/purchase-orders/${editingPO.PurchaseOrderID}`, {
          PONumber: poForm.PONumber,
          VendorID: Number(poForm.VendorID),
          OrderDate: poForm.OrderDate,
          TotalAmount: Number(poForm.TotalAmount) || 0,
          Notes: poForm.Notes,
        });
        showToast('PO Updated', `${poForm.PONumber} saved · Activity logged`);
      } else {
        await api.post('/api/procurement/purchase-orders', {
          CompanyID: poForm.CompanyID ? Number(poForm.CompanyID) : undefined,
          PONumber: poForm.PONumber,
          VendorID: Number(poForm.VendorID),
          OrderDate: poForm.OrderDate,
          TotalAmount: Number(poForm.TotalAmount) || 0,
          Notes: poForm.Notes,
        });
        showToast('PO Created', `${poForm.PONumber} recorded · Activity logged`);
      }
      setPoModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePO = async (po: PurchaseOrder) => {
    try {
      await api.delete(`/api/procurement/purchase-orders/${po.PurchaseOrderID}`);
      showToast('PO Deleted', `${po.PONumber} removed · Activity logged`);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const openCreateVendor = () => {
    const cid =
      activeCompanyScope !== 'ALL'
        ? String(activeCompanyScope)
        : companies[0]
        ? String(companies[0].CompanyID)
        : '';
    setEditingVendor(null);
    setVendorForm({
      CompanyID: cid,
      VendorName: '',
      ContactPerson: '',
      Phone: '',
      Email: '',
      Address: '',
    });
    setVendorModalOpen(true);
  };

  const openEditVendor = (v: Vendor) => {
    setEditingVendor(v);
    setVendorForm({
      CompanyID: String(v.CompanyID),
      VendorName: v.VendorName,
      ContactPerson: v.ContactPerson,
      Phone: v.Phone,
      Email: v.Email,
      Address: v.Address,
    });
    setVendorModalOpen(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingVendor) {
        await api.put(`/api/procurement/vendors/${editingVendor.VendorID}`, vendorForm);
        showToast('Vendor Updated', `${vendorForm.VendorName} saved · Activity logged`);
      } else {
        await api.post('/api/procurement/vendors', {
          ...vendorForm,
          CompanyID: vendorForm.CompanyID ? Number(vendorForm.CompanyID) : undefined,
        });
        showToast('Vendor Created', `${vendorForm.VendorName} added · Activity logged`);
      }
      setVendorModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVendor = async (v: Vendor) => {
    try {
      await api.delete(`/api/procurement/vendors/${v.VendorID}`);
      showToast('Vendor Deleted', `${v.VendorName} removed · Activity logged`);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleExport = async () => {
    if (tab === 'pos') {
      await exportToExcel({
        rows: purchaseOrders.map((p) => ({
          PONumber: p.PONumber,
          Vendor: p.VendorName ?? '',
          OrderDate: p.OrderDate,
          TotalAmountINR: p.TotalAmount,
          LinkedAssets: p.AssetCount ?? 0,
          Notes: p.Notes,
        })),
        sheetName: 'PurchaseOrders',
        fileName: 'AssetCore_Purchase_Orders.xlsx',
        module: 'Procurement',
        entityReference: `${purchaseOrders.length} Purchase Orders`,
        summary: `Exported ${purchaseOrders.length} Purchase Orders to Excel`,
      });
    } else {
      await exportToExcel({
        rows: vendors.map((v) => ({
          VendorName: v.VendorName,
          ContactPerson: v.ContactPerson,
          Phone: v.Phone,
          Email: v.Email,
          Address: v.Address,
        })),
        sheetName: 'Vendors',
        fileName: 'AssetCore_Vendors.xlsx',
        module: 'Procurement',
        entityReference: `${vendors.length} Vendors`,
        summary: `Exported ${vendors.length} Vendors to Excel`,
      });
    }
    bumpActivityLog();
    showToast('Excel Exported', 'Procurement data downloaded · Activity logged');
  };

  const poFormCompanyId = Number(poForm.CompanyID);
  const poFormVendors = vendors.filter((v) => !poFormCompanyId || v.CompanyID === poFormCompanyId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            Purchase Orders & Vendors
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage supplier relationships, procurement orders, and inspect assets linked to each PO.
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

          {canManageMastersAndProcurement && (
            <button
              type="button"
              onClick={tab === 'pos' ? openCreatePO : openCreateVendor}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {tab === 'pos' ? 'New Purchase Order' : 'Add Vendor'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111827] p-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090D16] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'pos'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Purchase Orders ({purchaseOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('vendors')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'vendors'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            Vendors ({vendors.length})
          </button>
        </div>
        {!canManageMastersAndProcurement && (
          <span className="text-xs text-slate-400">Read-only procurement access</span>
        )}
      </div>

      {tab === 'pos' ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">PO Number</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Vendor</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Order Date</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Total (INR)</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Linked Assets</th>
                  <th className="py-3 px-4 font-medium">Notes</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Loading purchase orders...
                    </td>
                  </tr>
                ) : purchaseOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No purchase orders found.
                    </td>
                  </tr>
                ) : (
                  purchaseOrders.map((po) => (
                    <tr key={po.PurchaseOrderID} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => inspectPOAssets(po)}
                          className="font-mono font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-4"
                        >
                          {po.PONumber}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-slate-200 whitespace-nowrap">
                        {po.VendorName}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatDate(po.OrderDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-100 whitespace-nowrap">
                        {formatINR(po.TotalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => inspectPOAssets(po)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-indigo-300 hover:bg-slate-700"
                        >
                          <Eye className="w-3 h-3" />
                          {po.AssetCount ?? 0} units
                        </button>
                      </td>
                      <td className="py-3 px-4 text-slate-400 max-w-xs truncate">{po.Notes}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canManageMastersAndProcurement ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditPO(po)}
                              className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                              title="Edit PO"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePO(po)}
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              title="Delete PO"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">View Only</span>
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
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Vendor Name</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Contact Person</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Phone</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Email</th>
                  <th className="py-3 px-4 font-medium">Address</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {vendors.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No vendors configured yet.
                    </td>
                  </tr>
                ) : (
                  vendors.map((v) => (
                    <tr key={v.VendorID} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                        {v.VendorName}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {v.ContactPerson}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                        {v.Phone}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{v.Email}</td>
                      <td className="py-3 px-4 text-slate-400 max-w-sm truncate">{v.Address}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canManageMastersAndProcurement ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditVendor(v)}
                              className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                              title="Edit Vendor"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteVendor(v)}
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              title="Delete Vendor"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">View Only</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PO Linked Assets Modal */}
      <Modal
        isOpen={Boolean(poAssetsModal)}
        onClose={() => setPoAssetsModal(null)}
        title={`Purchase Order ${poAssetsModal?.po.PONumber ?? ''} — Linked Assets`}
        subtitle={
          poAssetsModal
            ? `${poAssetsModal.po.VendorName} · ${formatDate(poAssetsModal.po.OrderDate)} · ${formatINR(
                poAssetsModal.po.TotalAmount
              )}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {poAssetsModal && (
          <div className="space-y-4 text-xs">
            {poAssetsModal.po.Notes && (
              <p className="rounded-lg border border-slate-800 bg-[#090D16] p-3 text-slate-300">
                {poAssetsModal.po.Notes}
              </p>
            )}
            {poAssetsModal.assets.length === 0 ? (
              <p className="py-6 text-center text-slate-400">
                No assets are currently linked to this Purchase Order.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#090D16] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Asset Tag</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Brand / Model</th>
                      <th className="py-2 px-3">Serial #</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {poAssetsModal.assets.map((a) => (
                      <tr key={a.AssetID}>
                        <td className="py-2 px-3 font-mono text-indigo-300">{a.AssetTag}</td>
                        <td className="py-2 px-3 text-slate-300">{a.Category}</td>
                        <td className="py-2 px-3 text-slate-100">
                          {a.Brand} {a.Model}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-300">{a.SerialNumber}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatINR(a.PurchasePrice)}
                        </td>
                        <td className="py-2 px-3">
                          <StatusBadge status={a.Status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* PO Create / Edit Modal */}
      <Modal
        isOpen={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        title={editingPO ? `Edit PO ${editingPO.PONumber}` : 'Create Purchase Order'}
      >
        <form onSubmit={handleSavePO} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingPO && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Company *</label>
              <select
                required
                value={poForm.CompanyID}
                onChange={(e) =>
                  setPoForm({ ...poForm, CompanyID: e.target.value, VendorID: '' })
                }
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName} ({c.CompanyCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">PO Number *</label>
              <input
                type="text"
                required
                value={poForm.PONumber}
                onChange={(e) =>
                  setPoForm({ ...poForm, PONumber: e.target.value.toUpperCase() })
                }
                placeholder="APEX-PO-2026-099"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono uppercase text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Vendor *</label>
              <select
                required
                value={poForm.VendorID}
                onChange={(e) => setPoForm({ ...poForm, VendorID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                <option value="">Select vendor...</option>
                {poFormVendors.map((v) => (
                  <option key={v.VendorID} value={v.VendorID}>
                    {v.VendorName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Order Date *</label>
              <input
                type="date"
                required
                value={poForm.OrderDate}
                onChange={(e) => setPoForm({ ...poForm, OrderDate: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Total Amount (INR) *</label>
              <input
                type="number"
                required
                min="0"
                value={poForm.TotalAmount}
                onChange={(e) => setPoForm({ ...poForm, TotalAmount: e.target.value })}
                placeholder="250000"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Notes</label>
            <input
              type="text"
              value={poForm.Notes}
              onChange={(e) => setPoForm({ ...poForm, Notes: e.target.value })}
              placeholder="Hardware batch description or contract reference"
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPoModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Purchase Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vendor Create / Edit Modal */}
      <Modal
        isOpen={vendorModalOpen}
        onClose={() => setVendorModalOpen(false)}
        title={editingVendor ? `Edit ${editingVendor.VendorName}` : 'Add Supplier / Service Vendor'}
      >
        <form onSubmit={handleSaveVendor} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingVendor && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Company *</label>
              <select
                required
                value={vendorForm.CompanyID}
                onChange={(e) => setVendorForm({ ...vendorForm, CompanyID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName} ({c.CompanyCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Vendor Name *</label>
              <input
                type="text"
                required
                value={vendorForm.VendorName}
                onChange={(e) => setVendorForm({ ...vendorForm, VendorName: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Contact Person *</label>
              <input
                type="text"
                required
                value={vendorForm.ContactPerson}
                onChange={(e) => setVendorForm({ ...vendorForm, ContactPerson: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Phone</label>
              <input
                type="text"
                value={vendorForm.Phone}
                onChange={(e) => setVendorForm({ ...vendorForm, Phone: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Email *</label>
              <input
                type="email"
                required
                value={vendorForm.Email}
                onChange={(e) => setVendorForm({ ...vendorForm, Email: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Address</label>
            <input
              type="text"
              value={vendorForm.Address}
              onChange={(e) => setVendorForm({ ...vendorForm, Address: e.target.value })}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVendorModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>

      <PageActivityLog moduleFilter="Procurement" title="Procurement Activity Log" />
    </div>
  );
}

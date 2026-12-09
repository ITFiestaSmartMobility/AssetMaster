import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Upload,
  Edit3,
  Trash2,
  ArrowLeftRight,
  Wrench,
  FileSpreadsheet,
} from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type {
  Asset,
  AssetCategory,
  AssetStatus,
  ClientSite,
  EmployeeUser,
  PageKey,
  PurchaseOrder,
  Vendor,
} from '../types/itam.ts';
import {
  downloadAssetImportTemplate,
  exportToExcel,
  parseAssetsExcelFile,
  type ParsedAssetImportRow,
} from '../utils/excel.ts';
import { formatDate, formatINR } from '../utils/formatters.ts';

interface AssetsResponse {
  assets: Asset[];
  categories: AssetCategory[];
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  users: EmployeeUser[];
  sites: ClientSite[];
}

interface AssetsPageProps {
  onNavigate: (page: PageKey) => void;
}

export function AssetsPage({ onNavigate }: AssetsPageProps) {
  const {
    activeCompanyScope,
    activeCompany,
    companies,
    isSuperAdmin,
    canOperateAssets,
    canDeleteRecords,
    canImportExcel,
    bumpActivityLog,
  } = useAuth();
  const { showToast } = useToast();

  const [assets, setAssets] = useState<Asset[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [users, setUsers] = useState<EmployeeUser[]>([]);
  const [sites, setSites] = useState<ClientSite[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [allocFilter, setAllocFilter] = useState('ALL');
  const [siteFilter, setSiteFilter] = useState('ALL');
  const [userFilter, setUserFilter] = useState('ALL');

  // Add / Edit Asset Modal
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [saving, setSaving] = useState(false);
  const [assetForm, setAssetForm] = useState({
    CompanyID: '',
    AssetTag: '',
    Category: 'Laptop',
    Brand: '',
    Model: '',
    SerialNumber: '',
    cpu: '',
    ram: '',
    storage: '',
    imei: '',
    os: '',
    notes: '',
    PurchaseOrderID: '',
    VendorID: '',
    PurchaseDate: new Date().toISOString().slice(0, 10),
    PurchasePrice: '',
    WarrantyExpiry: '',
    Status: 'In Stock' as AssetStatus,
  });

  // Bulk Excel Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedAssetImportRow[]>([]);
  const [importCompanyId, setImportCompanyId] = useState('');
  const [importing, setImporting] = useState(false);

  // Quick Allocate / Return Modal
  const [allocModalAsset, setAllocModalAsset] = useState<Asset | null>(null);
  const [allocType, setAllocType] = useState<'User' | 'Site'>('User');
  const [allocTargetId, setAllocTargetId] = useState('');
  const [allocRemarks, setAllocRemarks] = useState('');

  // Quick Maintenance Modal
  const [maintModalAsset, setMaintModalAsset] = useState<Asset | null>(null);
  const [maintForm, setMaintForm] = useState({
    ServiceVendorID: '',
    MaintenanceDate: new Date().toISOString().slice(0, 10),
    IssueDescription: '',
    WorkPerformed: '',
    Cost: '',
    Status: 'In Progress' as 'Scheduled' | 'In Progress' | 'Completed',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<AssetsResponse>('/api/assets');
      setAssets(res.assets);
      setCategories(res.categories);
      setVendors(res.vendors);
      setPurchaseOrders(res.purchaseOrders);
      setUsers(res.users);
      setSites(res.sites);
    } catch (err) {
      showToast('Failed to load assets', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, activeCompanyScope]);

  const uniqueCategories = Array.from(
    new Set([
      ...categories.map((c) => c.CategoryName),
      ...assets.map((a) => a.Category),
    ])
  );

  const filteredAssets = assets.filter((a) => {
    if (categoryFilter !== 'ALL' && a.Category !== categoryFilter) return false;
    if (statusFilter !== 'ALL' && a.Status !== statusFilter) return false;
    if (allocFilter !== 'ALL' && a.AllocationType !== allocFilter) return false;
    if (siteFilter !== 'ALL' && String(a.AllocatedSiteID ?? '') !== siteFilter) return false;
    if (userFilter !== 'ALL' && String(a.AllocatedUserID ?? '') !== userFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.AssetTag.toLowerCase().includes(q) ||
        a.SerialNumber.toLowerCase().includes(q) ||
        a.Brand.toLowerCase().includes(q) ||
        a.Model.toLowerCase().includes(q) ||
        (a.AllocatedUserName ?? '').toLowerCase().includes(q) ||
        (a.AllocatedSiteName ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openCreateModal = () => {
    const defaultCid =
      activeCompanyScope !== 'ALL'
        ? String(activeCompanyScope)
        : companies[0]
        ? String(companies[0].CompanyID)
        : '';
    setEditingAsset(null);
    setAssetForm({
      CompanyID: defaultCid,
      AssetTag: '',
      Category: uniqueCategories[0] ?? 'Laptop',
      Brand: '',
      Model: '',
      SerialNumber: '',
      cpu: '',
      ram: '',
      storage: '',
      imei: '',
      os: '',
      notes: '',
      PurchaseOrderID: '',
      VendorID: '',
      PurchaseDate: new Date().toISOString().slice(0, 10),
      PurchasePrice: '',
      WarrantyExpiry: '',
      Status: 'In Stock',
    });
    setAssetModalOpen(true);
  };

  const openEditModal = (asset: Asset) => {
    setEditingAsset(asset);
    setAssetForm({
      CompanyID: String(asset.CompanyID),
      AssetTag: asset.AssetTag,
      Category: asset.Category,
      Brand: asset.Brand,
      Model: asset.Model,
      SerialNumber: asset.SerialNumber,
      cpu: asset.Specifications?.cpu ?? '',
      ram: asset.Specifications?.ram ?? '',
      storage: asset.Specifications?.storage ?? '',
      imei: asset.Specifications?.imei ?? '',
      os: asset.Specifications?.os ?? '',
      notes: asset.Specifications?.notes ?? '',
      PurchaseOrderID: asset.PurchaseOrderID ? String(asset.PurchaseOrderID) : '',
      VendorID: asset.VendorID ? String(asset.VendorID) : '',
      PurchaseDate: asset.PurchaseDate,
      PurchasePrice: String(asset.PurchasePrice),
      WarrantyExpiry: asset.WarrantyExpiry,
      Status: asset.Status,
    });
    setAssetModalOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        CompanyID: assetForm.CompanyID ? Number(assetForm.CompanyID) : undefined,
        AssetTag: assetForm.AssetTag,
        Category: assetForm.Category,
        Brand: assetForm.Brand,
        Model: assetForm.Model,
        SerialNumber: assetForm.SerialNumber,
        Specifications: {
          cpu: assetForm.cpu || undefined,
          ram: assetForm.ram || undefined,
          storage: assetForm.storage || undefined,
          imei: assetForm.imei || undefined,
          os: assetForm.os || undefined,
          notes: assetForm.notes || undefined,
        },
        PurchaseOrderID: assetForm.PurchaseOrderID ? Number(assetForm.PurchaseOrderID) : null,
        VendorID: assetForm.VendorID ? Number(assetForm.VendorID) : null,
        PurchaseDate: assetForm.PurchaseDate,
        PurchasePrice: Number(assetForm.PurchasePrice) || 0,
        WarrantyExpiry: assetForm.WarrantyExpiry,
        Status: assetForm.Status,
      };

      if (editingAsset) {
        await api.put(`/api/assets/${editingAsset.AssetID}`, payload);
        showToast('Asset Updated', `${assetForm.AssetTag} updated · Activity logged`);
      } else {
        await api.post('/api/assets', payload);
        showToast('Asset Registered', `${assetForm.AssetTag} added · Activity logged`);
      }
      setAssetModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAsset = async (asset: Asset) => {
    try {
      await api.delete(`/api/assets/${asset.AssetID}`);
      showToast('Asset Deleted', `${asset.AssetTag} removed · Activity logged`);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Delete Blocked', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleExportExcel = async () => {
    await exportToExcel({
      rows: filteredAssets.map((a) => ({
        Company: a.CompanyName ?? '',
        AssetTag: a.AssetTag,
        Category: a.Category,
        Brand: a.Brand,
        Model: a.Model,
        SerialNumber: a.SerialNumber,
        CPU: a.Specifications?.cpu ?? '',
        RAM: a.Specifications?.ram ?? '',
        Storage: a.Specifications?.storage ?? '',
        IMEI: a.Specifications?.imei ?? '',
        PurchaseOrder: a.PONumber ?? '',
        Vendor: a.VendorName ?? '',
        PurchaseDate: a.PurchaseDate,
        PurchasePriceINR: a.PurchasePrice,
        WarrantyExpiry: a.WarrantyExpiry,
        Status: a.Status,
        AllocationType: a.AllocationType,
        AssignedTo: a.AllocatedUserName ?? a.AllocatedSiteName ?? 'Unassigned',
      })),
      sheetName: 'AssetInventory',
      fileName: 'AssetCore_Asset_Inventory.xlsx',
      module: 'Assets',
      entityReference: `${filteredAssets.length} Assets`,
      summary: `Exported ${filteredAssets.length} assets to Excel (.xlsx)`,
    });
    bumpActivityLog();
    showToast('Excel Exported', 'Asset inventory downloaded · Activity logged');
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseAssetsExcelFile(file);
      setImportRows(parsed);
      if (parsed.length === 0) {
        showToast('Empty Spreadsheet', 'No valid asset rows were detected.', 'error');
      }
    } catch {
      showToast('Parse Error', 'Could not read Excel file. Use the .xlsx template.', 'error');
    }
  };

  const handleConfirmImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    try {
      const targetCompany =
        activeCompanyScope !== 'ALL' ? activeCompanyScope : Number(importCompanyId);
      const res = await api.post<{ created: Asset[]; errors: string[] }>('/api/assets/import', {
        CompanyID: targetCompany,
        rows: importRows,
      });
      showToast(
        `Imported ${res.created.length} Assets`,
        res.errors.length > 0
          ? `${res.errors.length} rows skipped · Activity logged`
          : 'All rows imported cleanly · Activity logged'
      );
      setImportModalOpen(false);
      setImportRows([]);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Import Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setImporting(false);
    }
  };

  const openAllocModal = (asset: Asset) => {
    setAllocModalAsset(asset);
    setAllocType('User');
    setAllocTargetId('');
    setAllocRemarks('');
  };

  const handleAllocAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocModalAsset) return;
    setSaving(true);
    try {
      if (allocModalAsset.AllocationType !== 'None') {
        await api.post('/api/allocations/return', {
          AssetID: allocModalAsset.AssetID,
          Remarks: allocRemarks,
        });
        showToast('Asset Returned', `${allocModalAsset.AssetTag} is back In Stock · Activity logged`);
      } else {
        await api.post('/api/allocations/allocate', {
          AssetID: allocModalAsset.AssetID,
          AllocationType: allocType,
          AllocatedUserID: allocType === 'User' ? Number(allocTargetId) : null,
          AllocatedSiteID: allocType === 'Site' ? Number(allocTargetId) : null,
          Remarks: allocRemarks,
        });
        showToast(
          'Asset Allocated',
          `${allocModalAsset.AssetTag} assigned exclusively to ${allocType} · Activity logged`
        );
      }
      setAllocModalAsset(null);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Allocation Error', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openMaintModal = (asset: Asset) => {
    setMaintModalAsset(asset);
    setMaintForm({
      ServiceVendorID: asset.VendorID ? String(asset.VendorID) : '',
      MaintenanceDate: new Date().toISOString().slice(0, 10),
      IssueDescription: '',
      WorkPerformed: '',
      Cost: '',
      Status: 'In Progress',
    });
  };

  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintModalAsset) return;
    setSaving(true);
    try {
      await api.post('/api/maintenance', {
        AssetID: maintModalAsset.AssetID,
        ServiceVendorID: maintForm.ServiceVendorID ? Number(maintForm.ServiceVendorID) : null,
        MaintenanceDate: maintForm.MaintenanceDate,
        IssueDescription: maintForm.IssueDescription,
        WorkPerformed: maintForm.WorkPerformed,
        Cost: Number(maintForm.Cost) || 0,
        Status: maintForm.Status,
      });
      showToast('Maintenance Logged', `Ticket created for ${maintModalAsset.AssetTag} · Activity logged`);
      setMaintModalAsset(null);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Maintenance Error', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Filter modal options by selected company
  const formCompanyId = Number(assetForm.CompanyID) || (activeCompany?.CompanyID ?? 0);
  const companyPOs = purchaseOrders.filter((p) => !formCompanyId || p.CompanyID === formCompanyId);
  const companyVendors = vendors.filter((v) => !formCompanyId || v.CompanyID === formCompanyId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">Asset Inventory</h1>
          <p className="text-sm text-slate-400 mt-1">
            Hardware registry, technical specifications, PO linkage, and lifecycle status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredAssets.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>

          {canImportExcel && (
            <button
              type="button"
              onClick={() => {
                setImportCompanyId(
                  activeCompanyScope !== 'ALL'
                    ? String(activeCompanyScope)
                    : companies[0]
                    ? String(companies[0].CompanyID)
                    : ''
                );
                setImportRows([]);
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Excel
            </button>
          )}

          {canOperateAssets && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Asset
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Asset Tag, Serial #, Model, Assignee..."
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {uniqueCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="In Stock">In Stock</option>
            <option value="Allocated">Allocated</option>
            <option value="In Maintenance">In Maintenance</option>
            <option value="Retired">Retired</option>
          </select>

          <select
            value={allocFilter}
            onChange={(e) => setAllocFilter(e.target.value)}
            aria-label="Filter by allocation type"
            className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="ALL">All Allocation Types</option>
            <option value="None">Unassigned</option>
            <option value="User">Assigned to User</option>
            <option value="Site">Assigned to Site</option>
          </select>

          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            aria-label="Filter by client site"
            className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="ALL">All Client Sites</option>
            {sites.map((s) => (
              <option key={s.SiteID} value={s.SiteID}>
                {s.SiteName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              aria-label="Filter by employee user"
              className="rounded-lg border border-slate-800 bg-[#090D16] px-3 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              <option value="ALL">All Employees</option>
              {users.map((u) => (
                <option key={u.UserID} value={u.UserID}>
                  {u.FullName} ({u.EmployeeCode})
                </option>
              ))}
            </select>
            {(search ||
              categoryFilter !== 'ALL' ||
              statusFilter !== 'ALL' ||
              allocFilter !== 'ALL' ||
              siteFilter !== 'ALL' ||
              userFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('ALL');
                  setStatusFilter('ALL');
                  setAllocFilter('ALL');
                  setSiteFilter('ALL');
                  setUserFilter('ALL');
                }}
                className="text-indigo-300 hover:text-indigo-200 font-medium"
              >
                Reset Filters
              </button>
            )}
          </div>
          <span className="font-mono tabular-nums">
            Showing {filteredAssets.length} of {assets.length} assets
          </span>
        </div>
      </div>

      {/* Assets Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                <th className="py-3 px-3.5 font-medium whitespace-nowrap">Asset Tag</th>
                {isSuperAdmin && activeCompanyScope === 'ALL' && (
                  <th className="py-3 px-3.5 font-medium whitespace-nowrap">Company</th>
                )}
                <th className="py-3 px-3.5 font-medium whitespace-nowrap">Device</th>
                <th className="py-3 px-3.5 font-medium whitespace-nowrap">Serial / Specs</th>
                <th className="py-3 px-3.5 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 px-3.5 font-medium whitespace-nowrap">Exclusive Allocation</th>
                <th className="py-3 px-3.5 font-medium text-right whitespace-nowrap">Price (INR)</th>
                <th className="py-3 px-3.5 font-medium text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading asset inventory...
                  </td>
                </tr>
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No assets match your active filters.
                  </td>
                </tr>
              ) : (
                filteredAssets.map((a) => (
                  <tr key={a.AssetID} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-3.5 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                      <div>{a.AssetTag}</div>
                      {a.PONumber && (
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                          {a.PONumber}
                        </div>
                      )}
                    </td>
                    {isSuperAdmin && activeCompanyScope === 'ALL' && (
                      <td className="py-3 px-3.5 whitespace-nowrap text-slate-300">
                        <span className="font-mono text-slate-400">{a.CompanyCode}</span> ·{' '}
                        {a.CompanyName}
                      </td>
                    )}
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-slate-100">
                        {a.Brand} {a.Model}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{a.Category}</div>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-mono text-slate-200">{a.SerialNumber}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {[
                          a.Specifications?.cpu,
                          a.Specifications?.ram,
                          a.Specifications?.storage,
                          a.Specifications?.imei ? `IMEI: ${a.Specifications.imei}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Standard config'}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <StatusBadge status={a.Status} />
                    </td>
                    <td className="py-3 px-3.5">
                      {a.AllocationType === 'None' ? (
                        <span className="text-slate-500">Unassigned</span>
                      ) : (
                        <div className="space-y-1">
                          <StatusBadge status={a.AllocationType} />
                          <p className="text-[11px] text-slate-300 truncate max-w-[200px]">
                            {a.AllocatedUserName ?? a.AllocatedSiteName}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      <div>{formatINR(a.PurchasePrice)}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatDate(a.PurchaseDate)}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      {canOperateAssets ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAllocModal(a)}
                            disabled={a.Status === 'Retired' || a.Status === 'In Maintenance'}
                            title={a.AllocationType !== 'None' ? 'Return Asset' : 'Allocate Asset'}
                            className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-1 text-[11px] font-medium text-indigo-200 hover:bg-slate-800 disabled:opacity-40 transition-colors inline-flex items-center gap-1"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>{a.AllocationType !== 'None' ? 'Return' : 'Allocate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openMaintModal(a)}
                            title="Log Maintenance"
                            className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-amber-300 hover:bg-slate-800 transition-colors"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(a)}
                            title="Edit Asset"
                            className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAsset(a)}
                              title="Delete Asset"
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500">Read-Only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Asset Modal */}
      <Modal
        isOpen={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        title={editingAsset ? `Edit Asset ${editingAsset.AssetTag}` : 'Register New IT Asset'}
        subtitle="Track hardware specifications, vendor, Purchase Order, and warranty."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveAsset} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingAsset && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Company *</label>
              <select
                required
                value={assetForm.CompanyID}
                onChange={(e) => setAssetForm({ ...assetForm, CompanyID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName} ({c.CompanyCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Asset Tag *</label>
              <input
                type="text"
                required
                value={assetForm.AssetTag}
                onChange={(e) =>
                  setAssetForm({ ...assetForm, AssetTag: e.target.value.toUpperCase() })
                }
                placeholder="APX-LTP-012"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono uppercase text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Category *</label>
              <select
                required
                value={assetForm.Category}
                onChange={(e) => setAssetForm({ ...assetForm, Category: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {uniqueCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Status</label>
              <select
                value={assetForm.Status}
                onChange={(e) =>
                  setAssetForm({ ...assetForm, Status: e.target.value as AssetStatus })
                }
                disabled={editingAsset?.AllocationType !== 'None' && editingAsset !== null}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 disabled:opacity-50 focus:border-indigo-500 focus:outline-none"
              >
                <option value="In Stock">In Stock</option>
                {editingAsset?.Status === 'Allocated' && <option value="Allocated">Allocated</option>}
                <option value="In Maintenance">In Maintenance</option>
                <option value="Retired">Retired</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Brand *</label>
              <input
                type="text"
                required
                value={assetForm.Brand}
                onChange={(e) => setAssetForm({ ...assetForm, Brand: e.target.value })}
                placeholder="Dell / Lenovo / Apple"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Model *</label>
              <input
                type="text"
                required
                value={assetForm.Model}
                onChange={(e) => setAssetForm({ ...assetForm, Model: e.target.value })}
                placeholder="Latitude 7450"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Serial Number *</label>
              <input
                type="text"
                required
                value={assetForm.SerialNumber}
                onChange={(e) => setAssetForm({ ...assetForm, SerialNumber: e.target.value })}
                placeholder="Unique Serial #"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Technical Specifications */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3.5 space-y-3">
            <p className="font-semibold text-slate-300">Hardware Specifications</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={assetForm.cpu}
                onChange={(e) => setAssetForm({ ...assetForm, cpu: e.target.value })}
                placeholder="CPU (e.g. Core Ultra 7)"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={assetForm.ram}
                onChange={(e) => setAssetForm({ ...assetForm, ram: e.target.value })}
                placeholder="RAM (e.g. 16 GB)"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={assetForm.storage}
                onChange={(e) => setAssetForm({ ...assetForm, storage: e.target.value })}
                placeholder="Storage (e.g. 512 GB SSD)"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={assetForm.imei}
                onChange={(e) => setAssetForm({ ...assetForm, imei: e.target.value })}
                placeholder="IMEI (Phones/Dongles)"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={assetForm.os}
                onChange={(e) => setAssetForm({ ...assetForm, os: e.target.value })}
                placeholder="OS (Windows 11 / macOS)"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={assetForm.notes}
                onChange={(e) => setAssetForm({ ...assetForm, notes: e.target.value })}
                placeholder="Additional spec notes"
                className="rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Purchase Order</label>
              <select
                value={assetForm.PurchaseOrderID}
                onChange={(e) => setAssetForm({ ...assetForm, PurchaseOrderID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">No linked PO</option>
                {companyPOs.map((po) => (
                  <option key={po.PurchaseOrderID} value={po.PurchaseOrderID}>
                    {po.PONumber} ({po.VendorName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Vendor</label>
              <select
                value={assetForm.VendorID}
                onChange={(e) => setAssetForm({ ...assetForm, VendorID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Select Vendor</option>
                {companyVendors.map((v) => (
                  <option key={v.VendorID} value={v.VendorID}>
                    {v.VendorName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Purchase Date</label>
              <input
                type="date"
                value={assetForm.PurchaseDate}
                onChange={(e) => setAssetForm({ ...assetForm, PurchaseDate: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Purchase Price (INR)</label>
              <input
                type="number"
                min="0"
                value={assetForm.PurchasePrice}
                onChange={(e) => setAssetForm({ ...assetForm, PurchasePrice: e.target.value })}
                placeholder="95000"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Warranty Expiry</label>
              <input
                type="date"
                value={assetForm.WarrantyExpiry}
                onChange={(e) => setAssetForm({ ...assetForm, WarrantyExpiry: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssetModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingAsset ? 'Update Asset' : 'Register Asset'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Excel Import Modal */}
      <Modal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Bulk Import Assets from Excel (.xlsx)"
        subtitle="Automatically scoped to the active company workspace."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#090D16] p-3.5">
            <div className="flex items-center gap-2.5 text-slate-300">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Need the required column headers? Download the sample .xlsx template.</span>
            </div>
            <button
              type="button"
              onClick={downloadAssetImportTemplate}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap"
            >
              Download Template
            </button>
          </div>

          {isSuperAdmin && activeCompanyScope === 'ALL' && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Target Company *</label>
              <select
                value={importCompanyId}
                onChange={(e) => setImportCompanyId(e.target.value)}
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

          <div>
            <label className="block font-medium text-slate-300 mb-1.5">Select Excel File (.xlsx / .xls)</label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelFileSelect}
              className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3.5 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-indigo-500 cursor-pointer"
            />
          </div>

          {importRows.length > 0 && (
            <div className="rounded-lg border border-slate-800 overflow-hidden">
              <div className="bg-[#090D16] px-3 py-2 text-slate-300 font-medium border-b border-slate-800">
                Preview ({importRows.length} rows ready to import)
              </div>
              <div className="max-h-48 overflow-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-900 text-slate-400">
                    <tr>
                      <th className="py-1.5 px-2">Tag</th>
                      <th className="py-1.5 px-2">Category</th>
                      <th className="py-1.5 px-2">Brand / Model</th>
                      <th className="py-1.5 px-2">Serial #</th>
                      <th className="py-1.5 px-2 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {importRows.map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-2 font-mono text-indigo-300">{r.AssetTag}</td>
                        <td className="py-1.5 px-2 text-slate-300">{r.Category}</td>
                        <td className="py-1.5 px-2 text-slate-200">
                          {r.Brand} {r.Model}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-slate-300">{r.SerialNumber}</td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          {formatINR(r.PurchasePrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || importing}
              onClick={handleConfirmImport}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              {importing ? 'Importing...' : `Import ${importRows.length} Assets`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Quick Allocate / Return Modal */}
      <Modal
        isOpen={Boolean(allocModalAsset)}
        onClose={() => setAllocModalAsset(null)}
        title={
          allocModalAsset?.AllocationType !== 'None'
            ? `Return ${allocModalAsset?.AssetTag}`
            : `Allocate ${allocModalAsset?.AssetTag}`
        }
        subtitle="Exclusive Rule: Assign to either an Employee User OR a Client Site within the same company."
      >
        {allocModalAsset && (
          <form onSubmit={handleAllocAction} className="space-y-4 text-xs">
            {allocModalAsset.AllocationType !== 'None' ? (
              <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3.5 text-slate-300">
                Currently allocated to{' '}
                <strong className="text-white">
                  {allocModalAsset.AllocatedUserName ?? allocModalAsset.AllocatedSiteName}
                </strong>
                . Confirm return to set status back to <strong>In Stock</strong>.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#090D16] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setAllocType('User');
                      setAllocTargetId('');
                    }}
                    className={`rounded-md py-2 font-medium transition-colors ${
                      allocType === 'User'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Assign to Individual User
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAllocType('Site');
                      setAllocTargetId('');
                    }}
                    className={`rounded-md py-2 font-medium transition-colors ${
                      allocType === 'Site'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Assign to Client Site
                  </button>
                </div>

                {allocType === 'User' ? (
                  <div>
                    <label className="block font-medium text-slate-300 mb-1">
                      Select Employee ({allocModalAsset.CompanyCode}) *
                    </label>
                    <select
                      required
                      value={allocTargetId}
                      onChange={(e) => setAllocTargetId(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
                    >
                      <option value="">Choose employee...</option>
                      {users
                        .filter((u) => u.CompanyID === allocModalAsset.CompanyID && u.IsActive)
                        .map((u) => (
                          <option key={u.UserID} value={u.UserID}>
                            {u.FullName} ({u.EmployeeCode}) · {u.Department}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-medium text-slate-300 mb-1">
                      Select Client Site ({allocModalAsset.CompanyCode}) *
                    </label>
                    <select
                      required
                      value={allocTargetId}
                      onChange={(e) => setAllocTargetId(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
                    >
                      <option value="">Choose client site...</option>
                      {sites
                        .filter((s) => s.CompanyID === allocModalAsset.CompanyID && s.IsActive)
                        .map((s) => (
                          <option key={s.SiteID} value={s.SiteID}>
                            {s.SiteName} ({s.SiteCode}) · {s.ClientName}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block font-medium text-slate-300 mb-1">Remarks</label>
              <input
                type="text"
                value={allocRemarks}
                onChange={(e) => setAllocRemarks(e.target.value)}
                placeholder="Handover notes or condition remarks..."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setAllocModalAsset(null);
                  onNavigate('allocations');
                }}
                className="text-indigo-300 hover:text-indigo-200 font-medium"
              >
                Open Full Allocations View →
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAllocModalAsset(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {allocModalAsset.AllocationType !== 'None' ? 'Confirm Return' : 'Confirm Allocate'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Maintenance Modal */}
      <Modal
        isOpen={Boolean(maintModalAsset)}
        onClose={() => setMaintModalAsset(null)}
        title={`Log Maintenance — ${maintModalAsset?.AssetTag ?? ''}`}
        subtitle="Record service vendor, repair description, and maintenance cost (INR)."
      >
        {maintModalAsset && (
          <form onSubmit={handleCreateMaintenance} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Service Vendor</label>
                <select
                  value={maintForm.ServiceVendorID}
                  onChange={(e) =>
                    setMaintForm({ ...maintForm, ServiceVendorID: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
                >
                  <option value="">Internal IT Bench</option>
                  {vendors
                    .filter((v) => v.CompanyID === maintModalAsset.CompanyID)
                    .map((v) => (
                      <option key={v.VendorID} value={v.VendorID}>
                        {v.VendorName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-300 mb-1">Maintenance Date</label>
                <input
                  type="date"
                  value={maintForm.MaintenanceDate}
                  onChange={(e) =>
                    setMaintForm({ ...maintForm, MaintenanceDate: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-300 mb-1">Issue Description *</label>
              <input
                type="text"
                required
                value={maintForm.IssueDescription}
                onChange={(e) =>
                  setMaintForm({ ...maintForm, IssueDescription: e.target.value })
                }
                placeholder="Describe hardware fault or service reason..."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-300 mb-1">Work Performed</label>
              <input
                type="text"
                value={maintForm.WorkPerformed}
                onChange={(e) => setMaintForm({ ...maintForm, WorkPerformed: e.target.value })}
                placeholder="Parts replaced or diagnostics completed..."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Cost (INR)</label>
                <input
                  type="number"
                  min="0"
                  value={maintForm.Cost}
                  onChange={(e) => setMaintForm({ ...maintForm, Cost: e.target.value })}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-300 mb-1">Status</label>
                <select
                  value={maintForm.Status}
                  onChange={(e) =>
                    setMaintForm({
                      ...maintForm,
                      Status: e.target.value as 'Scheduled' | 'In Progress' | 'Completed',
                    })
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
                onClick={() => setMaintModalAsset(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {saving ? 'Logging...' : 'Save Maintenance Log'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <PageActivityLog moduleFilter="Assets" title="Asset Inventory Activity Log" />
    </div>
  );
}

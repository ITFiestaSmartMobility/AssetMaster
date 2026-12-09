import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Plus,
  Edit3,
  PauseCircle,
  PlayCircle,
  ArrowRightCircle,
  Download,
  Search,
} from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { Company, PageKey } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDate } from '../utils/formatters.ts';

interface EnrichedCompany extends Company {
  assetCount: number;
  activeUserCount: number;
  loginAccountCount: number;
}

interface CompaniesResponse {
  companies: EnrichedCompany[];
  stats: {
    totalCompanies: number;
    activeCompanies: number;
    totalAssetsAcrossPlatform: number;
    totalActiveUsers: number;
  };
}

interface CompaniesPageProps {
  onNavigate: (page: PageKey) => void;
}

export function CompaniesPage({ onNavigate }: CompaniesPageProps) {
  const { switchCompanyScope, refreshCompanies, bumpActivityLog } = useAuth();
  const { showToast } = useToast();

  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);
  const [stats, setStats] = useState({
    totalCompanies: 0,
    activeCompanies: 0,
    totalAssetsAcrossPlatform: 0,
    totalActiveUsers: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedCompany | null>(null);
  const [form, setForm] = useState({
    CompanyCode: '',
    CompanyName: '',
    Industry: '',
    PrimaryContact: '',
    Email: '',
    provisionAdmin: true,
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });
  const [saving, setSaving] = useState(false);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<CompaniesResponse>('/api/companies');
      setCompanies(res.companies);
      setStats(res.stats);
    } catch (err) {
      showToast(
        'Failed to load companies',
        err instanceof Error ? err.message : undefined,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      CompanyCode: '',
      CompanyName: '',
      Industry: '',
      PrimaryContact: '',
      Email: '',
      provisionAdmin: true,
      adminName: '',
      adminEmail: '',
      adminPassword: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (company: EnrichedCompany) => {
    setEditing(company);
    setForm({
      CompanyCode: company.CompanyCode,
      CompanyName: company.CompanyName,
      Industry: company.Industry,
      PrimaryContact: company.PrimaryContact,
      Email: company.Email,
      provisionAdmin: false,
      adminName: '',
      adminEmail: '',
      adminPassword: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/companies/${editing.CompanyID}`, {
          CompanyName: form.CompanyName,
          Industry: form.Industry,
          PrimaryContact: form.PrimaryContact,
          Email: form.Email,
        });
        showToast('Company Updated', `${form.CompanyName} saved · Activity logged`);
      } else {
        await api.post('/api/companies', {
          CompanyCode: form.CompanyCode,
          CompanyName: form.CompanyName,
          Industry: form.Industry,
          PrimaryContact: form.PrimaryContact,
          Email: form.Email,
          adminAccount:
            form.provisionAdmin && form.adminEmail && form.adminPassword
              ? {
                  FullName: form.adminName || form.PrimaryContact,
                  Email: form.adminEmail,
                  Password: form.adminPassword,
                }
              : undefined,
        });
        showToast('Company Created', `${form.CompanyName} onboarded · Activity logged`);
      }
      setModalOpen(false);
      await loadCompanies();
      await refreshCompanies();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (company: EnrichedCompany) => {
    const nextStatus = company.Status === 'Active' ? 'Suspended' : 'Active';
    try {
      await api.put(`/api/companies/${company.CompanyID}`, { Status: nextStatus });
      showToast(
        nextStatus === 'Suspended' ? 'Company Suspended' : 'Company Activated',
        `${company.CompanyName} is now ${nextStatus} · Activity logged`
      );
      await loadCompanies();
      await refreshCompanies();
      bumpActivityLog();
    } catch (err) {
      showToast('Action Failed', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleManageWorkspace = async (company: EnrichedCompany) => {
    await switchCompanyScope(company.CompanyID);
    onNavigate('dashboard');
  };

  const filtered = companies.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.CompanyName.toLowerCase().includes(q) ||
      c.CompanyCode.toLowerCase().includes(q) ||
      c.Industry.toLowerCase().includes(q) ||
      c.PrimaryContact.toLowerCase().includes(q)
    );
  });

  const handleExport = async () => {
    await exportToExcel({
      rows: filtered.map((c) => ({
        CompanyCode: c.CompanyCode,
        CompanyName: c.CompanyName,
        Industry: c.Industry,
        PrimaryContact: c.PrimaryContact,
        Email: c.Email,
        Status: c.Status,
        Assets: c.assetCount,
        ActiveEmployees: c.activeUserCount,
        LoginAccounts: c.loginAccountCount,
        CreatedAt: formatDate(c.CreatedAt),
      })),
      sheetName: 'Companies',
      fileName: 'AssetCore_Companies_Directory.xlsx',
      module: 'Companies',
      entityReference: 'All Tenant Companies',
      summary: `Exported ${filtered.length} tenant companies to Excel`,
    });
    bumpActivityLog();
    showToast('Excel Exported', 'Companies directory exported · Recorded in Activity Log');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            Company & Tenant Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Provision organizations, manage tenant status, and enter any company workspace.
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
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Company
          </button>
        </div>
      </div>

      {/* 4 Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-400">Total Companies</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-2">
            {stats.totalCompanies}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-400">Active Companies</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-2">
            {stats.activeCompanies}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-400">Total Assets Across Platform</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-indigo-400 mt-2">
            {stats.totalAssetsAcrossPlatform}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-400">Total Active Users</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-2">
            {stats.totalActiveUsers}
          </p>
        </div>
      </div>

      {/* Search & Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter companies by code, name, or industry..."
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {filtered.length} tenants
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                <th className="py-3 px-4 font-medium whitespace-nowrap">Code</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Company Name</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Industry</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Primary Contact</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Assets</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Users</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading tenant directory...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No companies match your search criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.CompanyID} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-indigo-300 whitespace-nowrap">
                      {c.CompanyCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 font-medium text-slate-100">
                        <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{c.CompanyName}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{c.Email}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{c.Industry}</td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {c.PrimaryContact}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {c.assetCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {c.activeUserCount}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={c.Status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleManageWorkspace(c)}
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-600/20 border border-indigo-500/30 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-600/30 transition-colors"
                        >
                          <span>Manage Workspace</span>
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                          title="Edit Company"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(c)}
                          className={`rounded-md border p-1.5 transition-colors ${
                            c.Status === 'Active'
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                          title={c.Status === 'Active' ? 'Suspend Company' : 'Activate Company'}
                        >
                          {c.Status === 'Active' ? (
                            <PauseCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Company Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.CompanyName}` : 'Onboard New Tenant Company'}
        subtitle={
          editing
            ? 'Update organization profile and primary contact.'
            : 'Creates isolated tenant data, default asset categories, and optional initial Company Admin.'
        }
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Company Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={form.CompanyCode}
                onChange={(e) => setForm({ ...form, CompanyCode: e.target.value.toUpperCase() })}
                placeholder="e.g. NOVA"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 font-mono uppercase disabled:opacity-50 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-300 mb-1">Company Name *</label>
              <input
                type="text"
                required
                value={form.CompanyName}
                onChange={(e) => setForm({ ...form, CompanyName: e.target.value })}
                placeholder="Nova FinServe Pvt. Ltd."
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Industry *</label>
              <input
                type="text"
                required
                value={form.Industry}
                onChange={(e) => setForm({ ...form, Industry: e.target.value })}
                placeholder="Financial Services"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Primary Contact *</label>
              <input
                type="text"
                required
                value={form.PrimaryContact}
                onChange={(e) => setForm({ ...form, PrimaryContact: e.target.value })}
                placeholder="Contact Full Name"
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Organization Email *</label>
            <input
              type="email"
              required
              value={form.Email}
              onChange={(e) => setForm({ ...form, Email: e.target.value })}
              placeholder="it-ops@company.in"
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {!editing && (
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
              <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-medium">
                <input
                  type="checkbox"
                  checked={form.provisionAdmin}
                  onChange={(e) => setForm({ ...form, provisionAdmin: e.target.checked })}
                  className="rounded border-slate-700 bg-slate-900 text-indigo-600"
                />
                Provision initial Company Admin login account
              </label>

              {form.provisionAdmin && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-slate-400 mb-1">Admin Name</label>
                    <input
                      type="text"
                      value={form.adminName}
                      onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                      placeholder="Admin Full Name"
                      className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Admin Email *</label>
                    <input
                      type="email"
                      required={form.provisionAdmin}
                      value={form.adminEmail}
                      onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                      placeholder="admin@company.in"
                      className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Initial Password *</label>
                    <input
                      type="password"
                      required={form.provisionAdmin}
                      minLength={6}
                      value={form.adminPassword}
                      onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                      placeholder="Min 6 chars"
                      className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Company'}
            </button>
          </div>
        </form>
      </Modal>

      <PageActivityLog moduleFilter="Companies" title="Company Management Activity Log" />
    </div>
  );
}

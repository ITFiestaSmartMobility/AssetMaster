import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit3, Download, ShieldCheck } from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { AppAccount, Company, Role } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';
import { formatDateTime, getRoleBadgeClasses } from '../utils/formatters.ts';

interface UserManagementResponse {
  accounts: AppAccount[];
  companies: Company[];
}

export function UserManagementPage() {
  const { activeCompanyScope, isSuperAdmin, user: currentUser, bumpActivityLog } = useAuth();
  const { showToast } = useToast();

  const [accounts, setAccounts] = useState<AppAccount[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    FullName: '',
    Email: '',
    Password: '',
    Role: 'IT Technician' as Role,
    CompanyID: '',
    IsActive: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<UserManagementResponse>('/api/user-management');
      setAccounts(res.accounts);
      setCompanies(res.companies);
    } catch (err) {
      showToast('Failed to load accounts', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, activeCompanyScope]);

  const openCreate = () => {
    const defaultCid =
      activeCompanyScope !== 'ALL'
        ? String(activeCompanyScope)
        : companies[0]
        ? String(companies[0].CompanyID)
        : '';
    setEditing(null);
    setForm({
      FullName: '',
      Email: '',
      Password: '',
      Role: 'IT Technician',
      CompanyID: defaultCid,
      IsActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (acc: AppAccount) => {
    setEditing(acc);
    setForm({
      FullName: acc.FullName,
      Email: acc.Email,
      Password: '',
      Role: acc.Role,
      CompanyID: acc.CompanyID ? String(acc.CompanyID) : '',
      IsActive: acc.IsActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/user-management/${editing.AccountID}`, {
          FullName: form.FullName,
          Role: form.Role,
          IsActive: form.IsActive,
          Password: form.Password || undefined,
          CompanyID:
            isSuperAdmin && form.Role !== 'Super Admin' && form.CompanyID
              ? Number(form.CompanyID)
              : undefined,
        });
        showToast('Account Updated', `${form.FullName} (${form.Role}) saved · Activity logged`);
      } else {
        await api.post('/api/user-management', {
          FullName: form.FullName,
          Email: form.Email,
          Password: form.Password,
          Role: form.Role,
          CompanyID:
            form.Role === 'Super Admin' ? null : form.CompanyID ? Number(form.CompanyID) : null,
          IsActive: form.IsActive,
        });
        showToast('Account Provisioned', `${form.Email} created · Activity logged`);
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

  const handleExport = async () => {
    await exportToExcel({
      rows: accounts.map((a) => ({
        AccountID: a.AccountID,
        FullName: a.FullName,
        Email: a.Email,
        Role: a.Role,
        Company: a.CompanyName ?? 'Global Platform',
        Status: a.IsActive ? 'Active' : 'Inactive',
        LastLogin: a.LastLogin ? formatDateTime(a.LastLogin) : 'Never',
      })),
      sheetName: 'AppAccounts',
      fileName: 'AssetCore_User_Accounts.xlsx',
      module: 'UserManagement',
      entityReference: `${accounts.length} Accounts`,
      summary: `Exported ${accounts.length} application login accounts to Excel`,
    });
    bumpActivityLog();
    showToast('Excel Exported', 'User accounts exported · Activity logged');
  };

  const availableRoles: Role[] = isSuperAdmin
    ? ['Super Admin', 'Admin', 'IT Technician', 'Read-Only Viewer']
    : ['Admin', 'IT Technician', 'Read-Only Viewer'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            User & Role Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {isSuperAdmin
              ? 'Provision platform Super Admins and company-scoped Admin, IT Technician, and Read-Only Viewer accounts.'
              : 'Manage login accounts and role permissions strictly within your organization.'}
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
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Login Account
          </button>
        </div>
      </div>

      {/* RBAC Matrix Reference Card */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3">
          <div className="flex items-center gap-1.5 font-semibold text-indigo-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            Super Admin
          </div>
          <p className="text-slate-400 mt-1">
            Global access, tenant provisioning, and cross-company workspace switcher.
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3">
          <div className="font-semibold text-emerald-300">Admin (Company)</div>
          <p className="text-slate-400 mt-1">
            Full CRUD, Excel bulk import, Procurement, Masters, and own-company user access.
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3">
          <div className="font-semibold text-amber-300">IT Technician</div>
          <p className="text-slate-400 mt-1">
            Add/Edit assets, Allocate/Return, Log Maintenance, and Export Excel. No deletes.
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3">
          <div className="font-semibold text-slate-200">Read-Only Viewer</div>
          <p className="text-slate-400 mt-1">
            View-only across company modules and export Reports to Excel.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                <th className="py-3 px-4 font-medium whitespace-nowrap">Full Name</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Email</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Company Scope</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Role</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">Last Login</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading user accounts...
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.AccountID} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {acc.FullName}
                      {currentUser?.AccountID === acc.AccountID && (
                        <span className="ml-2 text-[11px] text-indigo-300">(You)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{acc.Email}</td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {acc.CompanyName}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${getRoleBadgeClasses(
                          acc.Role
                        )}`}
                      >
                        {acc.Role}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={acc.IsActive ? 'Active' : 'Inactive'} />
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {acc.LastLogin ? formatDateTime(acc.LastLogin) : 'Never'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(acc)}
                        className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                        title="Edit Account & Role"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Account Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account — ${editing.Email}` : 'Provision Application Login Account'}
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.FullName}
                onChange={(e) => setForm({ ...form, FullName: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Email *</label>
              <input
                type="email"
                required
                disabled={Boolean(editing)}
                value={form.Email}
                onChange={(e) => setForm({ ...form, Email: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Role *</label>
              <select
                value={form.Role}
                onChange={(e) => setForm({ ...form, Role: e.target.value as Role })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {availableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {isSuperAdmin && form.Role !== 'Super Admin' && (
              <div>
                <label className="block font-medium text-slate-300 mb-1">Assigned Company *</label>
                <select
                  required
                  value={form.CompanyID}
                  onChange={(e) => setForm({ ...form, CompanyID: e.target.value })}
                  className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
                >
                  <option value="">Select Company...</option>
                  {companies.map((c) => (
                    <option key={c.CompanyID} value={c.CompanyID}>
                      {c.CompanyName} ({c.CompanyCode})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              {editing ? 'Reset Password (leave blank to keep current)' : 'Initial Password *'}
            </label>
            <input
              type="password"
              required={!editing}
              minLength={6}
              value={form.Password}
              onChange={(e) => setForm({ ...form, Password: e.target.value })}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={form.IsActive}
              onChange={(e) => setForm({ ...form, IsActive: e.target.checked })}
            />
            Account Active
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white"
            >
              {saving ? 'Saving...' : editing ? 'Save Account' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      <PageActivityLog
        moduleFilter="UserManagement,Auth"
        title="User Management & Authentication Activity Log"
      />
    </div>
  );
}

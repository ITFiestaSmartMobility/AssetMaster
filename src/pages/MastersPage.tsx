import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Download, Edit3, Trash2, Users, MapPin, Tags } from 'lucide-react';
import { Modal } from '../components/Modal.tsx';
import { PageActivityLog } from '../components/PageActivityLog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { AssetCategory, ClientSite, EmployeeUser } from '../types/itam.ts';
import { exportToExcel } from '../utils/excel.ts';

interface MastersResponse {
  users: EmployeeUser[];
  sites: ClientSite[];
  categories: AssetCategory[];
}

export function MastersPage() {
  const {
    activeCompanyScope,
    companies,
    isSuperAdmin,
    canManageMastersAndProcurement,
    bumpActivityLog,
  } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'users' | 'sites' | 'categories'>('users');
  const [users, setUsers] = useState<EmployeeUser[]>([]);
  const [sites, setSites] = useState<ClientSite[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Employee User Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<EmployeeUser | null>(null);
  const [userForm, setUserForm] = useState({
    CompanyID: '',
    EmployeeCode: '',
    FullName: '',
    Department: '',
    Email: '',
    Phone: '',
    IsActive: true,
  });

  // Client Site Modal
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<ClientSite | null>(null);
  const [siteForm, setSiteForm] = useState({
    CompanyID: '',
    SiteCode: '',
    SiteName: '',
    ClientName: '',
    Location: '',
    SiteContact: '',
    IsActive: true,
  });

  // Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<AssetCategory | null>(null);
  const [catForm, setCatForm] = useState({
    CompanyID: '',
    CategoryName: '',
    Description: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<MastersResponse>('/api/masters');
      setUsers(res.users);
      setSites(res.sites);
      setCategories(res.categories);
    } catch (err) {
      showToast(
        'Failed to load master data',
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

  const defaultCid =
    activeCompanyScope !== 'ALL'
      ? String(activeCompanyScope)
      : companies[0]
      ? String(companies[0].CompanyID)
      : '';

  const openAdd = () => {
    if (tab === 'users') {
      setEditingUser(null);
      setUserForm({
        CompanyID: defaultCid,
        EmployeeCode: '',
        FullName: '',
        Department: '',
        Email: '',
        Phone: '',
        IsActive: true,
      });
      setUserModalOpen(true);
    } else if (tab === 'sites') {
      setEditingSite(null);
      setSiteForm({
        CompanyID: defaultCid,
        SiteCode: '',
        SiteName: '',
        ClientName: '',
        Location: '',
        SiteContact: '',
        IsActive: true,
      });
      setSiteModalOpen(true);
    } else {
      setEditingCat(null);
      setCatForm({ CompanyID: defaultCid, CategoryName: '', Description: '' });
      setCatModalOpen(true);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        await api.put(`/api/masters/users/${editingUser.UserID}`, userForm);
        showToast('Employee Updated', `${userForm.FullName} saved · Activity logged`);
      } else {
        await api.post('/api/masters/users', {
          ...userForm,
          CompanyID: userForm.CompanyID ? Number(userForm.CompanyID) : undefined,
        });
        showToast('Employee Added', `${userForm.FullName} created · Activity logged`);
      }
      setUserModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingSite) {
        await api.put(`/api/masters/sites/${editingSite.SiteID}`, siteForm);
        showToast('Client Site Updated', `${siteForm.SiteName} saved · Activity logged`);
      } else {
        await api.post('/api/masters/sites', {
          ...siteForm,
          CompanyID: siteForm.CompanyID ? Number(siteForm.CompanyID) : undefined,
        });
        showToast('Client Site Added', `${siteForm.SiteName} created · Activity logged`);
      }
      setSiteModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingCat) {
        await api.put(`/api/masters/categories/${editingCat.CategoryID}`, catForm);
        showToast('Category Updated', `${catForm.CategoryName} saved · Activity logged`);
      } else {
        await api.post('/api/masters/categories', {
          ...catForm,
          CompanyID: catForm.CompanyID ? Number(catForm.CompanyID) : undefined,
        });
        showToast('Category Added', `${catForm.CategoryName} created · Activity logged`);
      }
      setCatModalOpen(false);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (type: 'users' | 'sites' | 'categories', id: number, label: string) => {
    try {
      await api.delete(`/api/masters/${type}/${id}`);
      showToast('Record Deleted', `${label} removed · Activity logged`);
      await loadData();
      bumpActivityLog();
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : undefined, 'error');
    }
  };

  const handleExport = async () => {
    if (tab === 'users') {
      await exportToExcel({
        rows: users.map((u) => ({
          EmployeeCode: u.EmployeeCode,
          FullName: u.FullName,
          Department: u.Department,
          Email: u.Email,
          Phone: u.Phone,
          Status: u.IsActive ? 'Active' : 'Inactive',
        })),
        sheetName: 'Employees',
        fileName: 'AssetCore_Employees_Master.xlsx',
        module: 'Masters',
        entityReference: `${users.length} Employees`,
        summary: `Exported ${users.length} employees to Excel`,
      });
    } else if (tab === 'sites') {
      await exportToExcel({
        rows: sites.map((s) => ({
          SiteCode: s.SiteCode,
          SiteName: s.SiteName,
          ClientName: s.ClientName,
          Location: s.Location,
          SiteContact: s.SiteContact,
          Status: s.IsActive ? 'Active' : 'Inactive',
        })),
        sheetName: 'ClientSites',
        fileName: 'AssetCore_ClientSites_Master.xlsx',
        module: 'Masters',
        entityReference: `${sites.length} Client Sites`,
        summary: `Exported ${sites.length} client sites to Excel`,
      });
    } else {
      await exportToExcel({
        rows: categories.map((c) => ({
          CategoryID: c.CategoryID,
          CategoryName: c.CategoryName,
          Description: c.Description,
        })),
        sheetName: 'AssetCategories',
        fileName: 'AssetCore_Categories_Master.xlsx',
        module: 'Masters',
        entityReference: `${categories.length} Categories`,
        summary: `Exported ${categories.length} asset categories to Excel`,
      });
    }
    bumpActivityLog();
    showToast('Excel Exported', 'Master data downloaded · Activity logged');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 font-display">
            Master Data (Users, Client Sites, Categories)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Company-isolated employee directory, client deployment sites, and hardware category definitions.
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
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {tab === 'users'
                ? 'Add Employee'
                : tab === 'sites'
                ? 'Add Client Site'
                : 'Add Category'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090D16] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'users'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Users / Employees ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sites')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'sites'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            Client Sites ({sites.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'categories'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Tags className="w-3.5 h-3.5" />
            Asset Categories ({categories.length})
          </button>
        </div>

        {!canManageMastersAndProcurement && (
          <span className="text-xs text-slate-400">Read-only master data view</span>
        )}
      </div>

      {/* Tab Content */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'users' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Emp Code</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Full Name</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Department</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Email</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Phone</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Loading employees...
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.UserID} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4 font-mono text-indigo-300 whitespace-nowrap">
                        {u.EmployeeCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                        {u.FullName}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{u.Department}</td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{u.Email}</td>
                      <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                        {u.Phone}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={u.IsActive ? 'Active' : 'Inactive'} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canManageMastersAndProcurement ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUser(u);
                                setUserForm({
                                  CompanyID: String(u.CompanyID),
                                  EmployeeCode: u.EmployeeCode,
                                  FullName: u.FullName,
                                  Department: u.Department,
                                  Email: u.Email,
                                  Phone: u.Phone,
                                  IsActive: u.IsActive,
                                });
                                setUserModalOpen(true);
                              }}
                              className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete('users', u.UserID, u.FullName)}
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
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
          )}

          {tab === 'sites' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Site Code</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Site Name</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Client Name</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Location</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Site Contact</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {sites.map((s) => (
                  <tr key={s.SiteID} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono text-indigo-300 whitespace-nowrap">
                      {s.SiteCode}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {s.SiteName}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{s.ClientName}</td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{s.Location}</td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{s.SiteContact}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={s.IsActive ? 'Active' : 'Inactive'} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canManageMastersAndProcurement ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSite(s);
                              setSiteForm({
                                CompanyID: String(s.CompanyID),
                                SiteCode: s.SiteCode,
                                SiteName: s.SiteName,
                                ClientName: s.ClientName,
                                Location: s.Location,
                                SiteContact: s.SiteContact,
                                IsActive: s.IsActive,
                              });
                              setSiteModalOpen(true);
                            }}
                            className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete('sites', s.SiteID, s.SiteName)}
                            className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-500">View Only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'categories' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#090D16] text-slate-400">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Category Name</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {categories.map((c) => (
                  <tr key={c.CategoryID} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {c.CategoryName}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{c.Description}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canManageMastersAndProcurement ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat(c);
                              setCatForm({
                                CompanyID: String(c.CompanyID),
                                CategoryName: c.CategoryName,
                                Description: c.Description,
                              });
                              setCatModalOpen(true);
                            }}
                            className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDelete('categories', c.CategoryID, c.CategoryName)
                            }
                            className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-500">View Only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Employee User Modal */}
      <Modal
        isOpen={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit ${editingUser.FullName}` : 'Add Employee User'}
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingUser && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Company *</label>
              <select
                required
                value={userForm.CompanyID}
                onChange={(e) => setUserForm({ ...userForm, CompanyID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Employee Code *</label>
              <input
                type="text"
                required
                value={userForm.EmployeeCode}
                onChange={(e) =>
                  setUserForm({ ...userForm, EmployeeCode: e.target.value.toUpperCase() })
                }
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono uppercase text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={userForm.FullName}
                onChange={(e) => setUserForm({ ...userForm, FullName: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Department *</label>
              <input
                type="text"
                required
                value={userForm.Department}
                onChange={(e) => setUserForm({ ...userForm, Department: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Phone</label>
              <input
                type="text"
                value={userForm.Phone}
                onChange={(e) => setUserForm({ ...userForm, Phone: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-300 mb-1">Email *</label>
            <input
              type="email"
              required
              value={userForm.Email}
              onChange={(e) => setUserForm({ ...userForm, Email: e.target.value })}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>
          <label className="flex items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={userForm.IsActive}
              onChange={(e) => setUserForm({ ...userForm, IsActive: e.target.checked })}
            />
            Active Employee
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white"
            >
              Save Employee
            </button>
          </div>
        </form>
      </Modal>

      {/* Client Site Modal */}
      <Modal
        isOpen={siteModalOpen}
        onClose={() => setSiteModalOpen(false)}
        title={editingSite ? `Edit ${editingSite.SiteName}` : 'Add Client Site'}
      >
        <form onSubmit={handleSaveSite} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingSite && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Company *</label>
              <select
                required
                value={siteForm.CompanyID}
                onChange={(e) => setSiteForm({ ...siteForm, CompanyID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Site Code *</label>
              <input
                type="text"
                required
                value={siteForm.SiteCode}
                onChange={(e) =>
                  setSiteForm({ ...siteForm, SiteCode: e.target.value.toUpperCase() })
                }
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 font-mono uppercase text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Site Name *</label>
              <input
                type="text"
                required
                value={siteForm.SiteName}
                onChange={(e) => setSiteForm({ ...siteForm, SiteName: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Client Name *</label>
              <input
                type="text"
                required
                value={siteForm.ClientName}
                onChange={(e) => setSiteForm({ ...siteForm, ClientName: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">Location *</label>
              <input
                type="text"
                required
                value={siteForm.Location}
                onChange={(e) => setSiteForm({ ...siteForm, Location: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-300 mb-1">Site Contact</label>
            <input
              type="text"
              value={siteForm.SiteContact}
              onChange={(e) => setSiteForm({ ...siteForm, SiteContact: e.target.value })}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>
          <label className="flex items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={siteForm.IsActive}
              onChange={(e) => setSiteForm({ ...siteForm, IsActive: e.target.checked })}
            />
            Active Client Site
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSiteModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white"
            >
              Save Site
            </button>
          </div>
        </form>
      </Modal>

      {/* Asset Category Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? `Edit ${editingCat.CategoryName}` : 'Add Asset Category'}
      >
        <form onSubmit={handleSaveCat} className="space-y-4 text-xs">
          {isSuperAdmin && activeCompanyScope === 'ALL' && !editingCat && (
            <div>
              <label className="block font-medium text-slate-300 mb-1">Company *</label>
              <select
                required
                value={catForm.CompanyID}
                onChange={(e) => setCatForm({ ...catForm, CompanyID: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID}>
                    {c.CompanyName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-300 mb-1">Category Name *</label>
            <input
              type="text"
              required
              value={catForm.CategoryName}
              onChange={(e) => setCatForm({ ...catForm, CategoryName: e.target.value })}
              placeholder="e.g. Barcode Scanner"
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-300 mb-1">Description</label>
            <input
              type="text"
              value={catForm.Description}
              onChange={(e) => setCatForm({ ...catForm, Description: e.target.value })}
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2 text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white"
            >
              Save Category
            </button>
          </div>
        </form>
      </Modal>

      <PageActivityLog moduleFilter="Masters" title="Master Data Activity Log" />
    </div>
  );
}

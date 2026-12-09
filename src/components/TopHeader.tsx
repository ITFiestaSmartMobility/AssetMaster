import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Globe,
  Laptop,
  LogOut,
  MapPin,
  Menu,
  Search,
  User as UserIcon,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import type { GlobalSearchResult, PageKey } from '../types/itam.ts';
import { getRoleBadgeClasses } from '../utils/formatters.ts';

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
  onNavigate: (page: PageKey) => void;
}

export function TopHeader({ onOpenMobileMenu, onNavigate }: TopHeaderProps) {
  const {
    user,
    companies,
    activeCompanyScope,
    activeCompany,
    isSuperAdmin,
    switchCompanyScope,
    logout,
  } = useAuth();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.get<GlobalSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`
        );
        setResults(res);
        setSearchOpen(true);
      } catch {
        setResults(null);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, activeCompanyScope]);

  const hasResults =
    results &&
    (results.companies.length > 0 ||
      results.assets.length > 0 ||
      results.users.length > 0 ||
      results.sites.length > 0);

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-[#0C1220]/95 backdrop-blur-md border-b border-slate-800/90">
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 h-16">
        {/* Left: Mobile drawer trigger + Global Search */}
        <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div ref={searchRef} className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => query.trim() && setSearchOpen(true)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isSuperAdmin
                  ? 'Global search across tenants, assets, serials, users, sites...'
                  : 'Search assets, serials, employees, client sites...'
              }
              className="w-full rounded-lg border border-slate-800 bg-[#090D16] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />

            {searchOpen && query.trim() && (
              <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-700 bg-[#111827] shadow-2xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                {!hasResults ? (
                  <div className="p-4 text-xs text-slate-400 text-center">
                    No matching tenants, assets, users, or sites for "{query.trim()}".
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {results!.companies.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Tenant Companies
                        </p>
                        {results!.companies.map((c) => (
                          <button
                            key={c.CompanyID}
                            type="button"
                            onClick={async () => {
                              await switchCompanyScope(c.CompanyID);
                              onNavigate('dashboard');
                              setSearchOpen(false);
                              setQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800/70 transition-colors"
                          >
                            <span className="flex items-center gap-2 text-slate-100 font-medium truncate">
                              <Building2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                              {c.CompanyName}
                            </span>
                            <span className="font-mono text-slate-400 shrink-0">
                              {c.CompanyCode}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {results!.assets.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Hardware Assets
                        </p>
                        {results!.assets.map((a) => (
                          <button
                            key={a.AssetID}
                            type="button"
                            onClick={() => {
                              onNavigate('assets');
                              setSearchOpen(false);
                              setQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800/70 transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Laptop className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="font-mono text-indigo-300 shrink-0">
                                {a.AssetTag}
                              </span>
                              <span className="text-slate-200 truncate">
                                {a.Brand} {a.Model}
                              </span>
                            </span>
                            <span className="text-slate-400 shrink-0 flex items-center gap-1">
                              {a.CompanyCode}
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {results!.users.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Employees
                        </p>
                        {results!.users.map((u) => (
                          <button
                            key={u.UserID}
                            type="button"
                            onClick={() => {
                              onNavigate('masters');
                              setSearchOpen(false);
                              setQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800/70 transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <UserIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              <span className="text-slate-200 font-medium truncate">
                                {u.FullName}
                              </span>
                              <span className="text-slate-400 truncate">· {u.Department}</span>
                            </span>
                            <span className="font-mono text-slate-400 shrink-0">
                              {u.EmployeeCode}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {results!.sites.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Client Sites
                        </p>
                        {results!.sites.map((s) => (
                          <button
                            key={s.SiteID}
                            type="button"
                            onClick={() => {
                              onNavigate('masters');
                              setSearchOpen(false);
                              setQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800/70 transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span className="text-slate-200 font-medium truncate">
                                {s.SiteName}
                              </span>
                              <span className="text-slate-400 truncate">· {s.Location}</span>
                            </span>
                            <span className="font-mono text-slate-400 shrink-0">{s.SiteCode}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Tenant Switcher / Company Label + User Profile + Role Badge + Logout */}
        <div className="flex items-center gap-3 shrink-0">
          {isSuperAdmin ? (
            <div className="relative flex items-center">
              <Globe className="w-3.5 h-3.5 text-indigo-400 absolute left-2.5 pointer-events-none" />
              <select
                value={activeCompanyScope === 'ALL' ? 'ALL' : String(activeCompanyScope)}
                onChange={(e) => {
                  const val = e.target.value;
                  switchCompanyScope(val === 'ALL' ? 'ALL' : Number(val));
                }}
                aria-label="Global Company Switcher"
                className="appearance-none rounded-lg border border-indigo-500/40 bg-indigo-950/30 pl-8 pr-8 py-1.5 text-xs font-medium text-indigo-100 focus:border-indigo-400 focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-[#0C1220] text-slate-100">
                  All Companies (Global Overview)
                </option>
                {companies.map((c) => (
                  <option key={c.CompanyID} value={c.CompanyID} className="bg-[#0C1220] text-slate-100">
                    {c.CompanyName} ({c.CompanyCode}) — {c.Status}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-indigo-300 absolute right-2.5 pointer-events-none" />
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap">
              <Building2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>{user?.CompanyName}</span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-slate-800">
            <div className="text-right leading-tight">
              <p className="text-xs font-medium text-slate-100 whitespace-nowrap">
                {user?.FullName}
              </p>
              <p className="text-[11px] text-slate-400 whitespace-nowrap">{user?.Email}</p>
            </div>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${getRoleBadgeClasses(
                user?.Role ?? ''
              )}`}
            >
              {user?.Role === 'Read-Only Viewer' ? 'Viewer' : user?.Role}
            </span>
          </div>

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>

      {/* Super Admin Active Tenant Workspace Banner */}
      {isSuperAdmin && activeCompany && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-950/50 border-t border-indigo-500/30 px-4 sm:px-6 py-2 text-xs">
          <div className="flex items-center gap-2 text-indigo-200">
            <Building2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>
              Viewing Tenant Workspace:{' '}
              <strong className="text-white font-semibold">
                {activeCompany.CompanyName} ({activeCompany.CompanyCode})
              </strong>
            </span>
            <span className="text-indigo-400">·</span>
            <span className="text-indigo-300">All creates & edits target this company</span>
          </div>
          <button
            type="button"
            onClick={() => switchCompanyScope('ALL')}
            className="rounded-md bg-indigo-500/20 border border-indigo-400/30 px-2.5 py-1 text-[11px] font-medium text-indigo-100 hover:bg-indigo-500/30 transition-colors whitespace-nowrap"
          >
            Return to Global Overview
          </button>
        </div>
      )}
    </header>
  );
}

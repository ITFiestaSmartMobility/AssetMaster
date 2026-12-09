import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar.tsx';
import { TopHeader } from './components/TopHeader.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { AllocationsPage } from './pages/AllocationsPage.tsx';
import { AssetsPage } from './pages/AssetsPage.tsx';
import { CompaniesPage } from './pages/CompaniesPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { MaintenancePage } from './pages/MaintenancePage.tsx';
import { MastersPage } from './pages/MastersPage.tsx';
import { ProcurementPage } from './pages/ProcurementPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { UserManagementPage } from './pages/UserManagementPage.tsx';
import type { PageKey } from './types/itam.ts';

function WorkspaceShell() {
  const { user, companies, canManageCompanies, canManageUsers } = useAuth();
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Land Super Admin on Company Management when no tenants exist yet,
  // and guard restricted pages if role changes.
  useEffect(() => {
    if (!user) return;
    if (canManageCompanies && companies.length === 0 && activePage === 'dashboard') {
      setActivePage('companies');
      return;
    }
    if (activePage === 'companies' && !canManageCompanies) {
      setActivePage('dashboard');
    } else if (activePage === 'users' && !canManageUsers) {
      setActivePage('dashboard');
    }
  }, [user, companies.length, activePage, canManageCompanies, canManageUsers]);

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'companies':
        return canManageCompanies ? (
          <CompaniesPage onNavigate={setActivePage} />
        ) : (
          <DashboardPage onNavigate={setActivePage} />
        );
      case 'dashboard':
        return <DashboardPage onNavigate={setActivePage} />;
      case 'assets':
        return <AssetsPage onNavigate={setActivePage} />;
      case 'allocations':
        return <AllocationsPage />;
      case 'maintenance':
        return <MaintenancePage />;
      case 'procurement':
        return <ProcurementPage />;
      case 'masters':
        return <MastersPage />;
      case 'reports':
        return <ReportsPage />;
      case 'users':
        return canManageUsers ? (
          <UserManagementPage />
        ) : (
          <DashboardPage onNavigate={setActivePage} />
        );
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#090D16] text-slate-100">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        <TopHeader
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActivePage}
        />

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="mx-auto max-w-[1380px]">{renderPage()}</div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </ToastProvider>
  );
}

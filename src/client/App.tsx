import { useCallback, useEffect, useState } from 'react';
import { Building2, Shield } from 'lucide-react';
import { api, ApiError } from './lib/api';
import type { HomeDTO, LedgerResponse, UserDTO } from '../shared/types';
import { LoginPage } from './components/LoginPage';
import { Navbar, type AppView } from './components/Navbar';
import { LedgerTable } from './components/LedgerTable';
import { AdminPanel } from './components/AdminPanel';
import { FilePreviewModal, type PreviewFile } from './components/FilePreviewModal';

export default function App() {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [homes, setHomes] = useState<HomeDTO[]>([]);
  const [selectedHomeId, setSelectedHomeId] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>('ledger');
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);

  const loadHomes = useCallback(async () => {
    const res = await api.homes.list();
    setHomes(res.homes);
    setSelectedHomeId((prev) => {
      if (prev && res.homes.some((h) => h.id === prev)) return prev;
      return res.homes[0]?.id ?? null;
    });
  }, []);

  const loadLedger = useCallback(async (homeId: string, year?: number) => {
    setLoadingLedger(true);
    setLedgerError(null);
    try {
      const data = await api.homes.ledger(homeId, year);
      setLedger(data);
    } catch (err) {
      setLedgerError(err instanceof ApiError ? err.message : 'Failed to load HOA ledger');
      setLedger(null);
    } finally {
      setLoadingLedger(false);
    }
  }, []);

  useEffect(() => {
    api.auth
      .me()
      .then(async (res) => {
        setUser(res.user);
        await loadHomes();
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, [loadHomes]);

  useEffect(() => {
    if (!user || !selectedHomeId || activeView !== 'ledger') {
      return;
    }
    loadLedger(selectedHomeId, selectedYear);
  }, [user, selectedHomeId, selectedYear, activeView, loadLedger]);

  async function handleLoginSuccess(loggedInUser: UserDTO) {
    setUser(loggedInUser);
    setActiveView('ledger');
    setSelectedYear(undefined);
    await loadHomes();
  }

  async function handleLogout() {
    await api.auth.logout();
    setUser(null);
    setHomes([]);
    setSelectedHomeId(null);
    setLedger(null);
    setSelectedYear(undefined);
    setActiveView('ledger');
  }

  function handleSelectHome(homeId: string) {
    setSelectedHomeId(homeId);
    setSelectedYear(undefined);
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500 dark:text-slate-400">
        Loading HOA Tracker...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar
        user={user}
        homes={homes}
        selectedHomeId={selectedHomeId}
        onSelectHome={handleSelectHome}
        activeView={activeView}
        onChangeView={setActiveView}
        onLogout={handleLogout}
      />

      {activeView === 'admin' && user.isAdmin ? (
        <AdminPanel currentUser={user} onDataChanged={loadHomes} />
      ) : homes.length === 0 ? (
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">No Homes Assigned Yet</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {user.isAdmin
              ? 'Create your first home in the Admin Panel to start tracking monthly HOA fees.'
              : 'Ask an administrator to assign your account as a User or Guest on a home.'}
          </p>
          {user.isAdmin && (
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Shield className="h-4 w-4" />
              Open Admin Panel
            </button>
          )}
        </div>
      ) : ledgerError ? (
        <div className="mx-auto max-w-3xl px-4 py-10">
          <div className="rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-700 dark:text-red-300">
            {ledgerError}
          </div>
        </div>
      ) : loadingLedger && !ledger ? (
        <div className="mx-auto max-w-[1920px] px-3 sm:px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading monthly ledger...
        </div>
      ) : ledger ? (
        <LedgerTable
          ledger={ledger}
          onChangeYear={(y) => setSelectedYear(y)}
          onRefresh={async () => {
            if (selectedHomeId) {
              await loadLedger(selectedHomeId, selectedYear ?? ledger.year);
            }
          }}
          onPreviewFile={setPreviewFile}
        />
      ) : null}

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

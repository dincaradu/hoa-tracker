import { Building2, LogOut, Shield, Table2, UserCheck, Eye } from 'lucide-react';
import type { EffectiveHomeRole, HomeDTO, UserDTO } from '../../shared/types';
import { ThemeSelector } from './ThemeSelector';

export type AppView = 'ledger' | 'admin';

interface NavbarProps {
  user: UserDTO;
  homes: HomeDTO[];
  selectedHomeId: string | null;
  onSelectHome: (homeId: string) => void;
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onLogout: () => void;
}

function RoleBadge({ role }: { role: EffectiveHomeRole }) {
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
        <Shield className="h-3 w-3" />
        Admin
      </span>
    );
  }
  if (role === 'user') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <UserCheck className="h-3 w-3" />
        Home Manager
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
      <Eye className="h-3 w-3" />
      Guest (Read-Only)
    </span>
  );
}

export function Navbar({
  user,
  homes,
  selectedHomeId,
  onSelectHome,
  activeView,
  onChangeView,
  onLogout,
}: NavbarProps) {
  const currentHome = homes.find((h) => h.id === selectedHomeId) ?? null;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">HOA Tracker</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Fees, Utilities &amp; Proofs</div>
            </div>
          </div>

          {homes.length > 0 && activeView === 'ledger' && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Select home"
                value={selectedHomeId ?? ''}
                onChange={(e) => onSelectHome(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-medium text-slate-800 dark:text-slate-100 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {homes.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.currency})
                  </option>
                ))}
              </select>
              {currentHome && <RoleBadge role={currentHome.role} />}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {user.isAdmin && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => onChangeView('ledger')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  activeView === 'ledger'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Monthly Table
              </button>
              <button
                type="button"
                onClick={() => onChangeView('admin')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  activeView === 'admin'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Admin Panel
              </button>
            </div>
          )}

          <ThemeSelector />

          <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 dark:border-slate-800 pl-3">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{user.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{user.email}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}

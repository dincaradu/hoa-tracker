import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { AdminHomeDTO, AdminUserDTO, HomeRole, UserDTO } from '../../shared/types';

interface AdminPanelProps {
  currentUser: UserDTO;
  onDataChanged: () => Promise<void>;
}

export function AdminPanel({ currentUser, onDataChanged }: AdminPanelProps) {
  const [tab, setTab] = useState<'homes' | 'users'>('homes');
  const [homes, setHomes] = useState<AdminHomeDTO[]>([]);
  const [users, setUsers] = useState<AdminUserDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Home form
  const [homeName, setHomeName] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [homeCurrency, setHomeCurrency] = useState('EUR');
  const [seedDefaultCols, setSeedDefaultCols] = useState(true);

  // Edit Home state
  const [editingHomeId, setEditingHomeId] = useState<string | null>(null);
  const [editHomeName, setEditHomeName] = useState('');
  const [editHomeAddress, setEditHomeAddress] = useState('');
  const [editHomeCurrency, setEditHomeCurrency] = useState('EUR');

  // Add Member form per home
  const [memberUserByHome, setMemberUserByHome] = useState<Record<string, string>>({});
  const [memberRoleByHome, setMemberRoleByHome] = useState<Record<string, HomeRole>>({});

  // Create User form
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userIsAdmin, setUserIsAdmin] = useState(false);

  // Edit User state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [editUserIsAdmin, setEditUserIsAdmin] = useState(false);

  async function loadAdminData() {
    setLoading(true);
    setError(null);
    try {
      const [homesRes, usersRes] = await Promise.all([
        api.admin.listHomes(),
        api.admin.listUsers(),
      ]);
      setHomes(homesRes.homes);
      setUsers(usersRes.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function refreshAll() {
    await Promise.all([loadAdminData(), onDataChanged()]);
  }

  async function handleCreateHome(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.admin.createHome({
        name: homeName,
        address: homeAddress.trim() || null,
        currency: homeCurrency.trim() || 'EUR',
        seedDefaultColumns: seedDefaultCols,
      });
      setHomeName('');
      setHomeAddress('');
      setHomeCurrency('EUR');
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create home');
    } finally {
      setBusy(false);
    }
  }

  function startEditHome(h: AdminHomeDTO) {
    setEditingHomeId(h.id);
    setEditHomeName(h.name);
    setEditHomeAddress(h.address ?? '');
    setEditHomeCurrency(h.currency);
  }

  async function handleSaveHome(homeId: string) {
    setBusy(true);
    setError(null);
    try {
      await api.admin.updateHome(homeId, {
        name: editHomeName,
        address: editHomeAddress.trim() || null,
        currency: editHomeCurrency,
      });
      setEditingHomeId(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update home');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteHome(h: AdminHomeDTO) {
    if (!window.confirm(`Delete home "${h.name}" and ALL its monthly records, photos, and proofs?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.admin.deleteHome(h.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete home');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(homeId: string, candidateUsers: AdminUserDTO[]) {
    const selectedUserId = memberUserByHome[homeId] || candidateUsers[0]?.id;
    const role = memberRoleByHome[homeId] || 'user';
    if (!selectedUserId) return;

    setBusy(true);
    setError(null);
    try {
      await api.admin.addHomeMember(homeId, selectedUserId, role);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to assign member');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeMemberRole(homeId: string, userId: string, role: HomeRole) {
    setBusy(true);
    setError(null);
    try {
      await api.admin.updateHomeMember(homeId, userId, role);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update member role');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(homeId: string, userId: string) {
    setBusy(true);
    setError(null);
    try {
      await api.admin.removeHomeMember(homeId, userId);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove member');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.admin.createUser({
        name: userName,
        email: userEmail,
        password: userPassword,
        isAdmin: userIsAdmin,
      });
      setUserName('');
      setUserEmail('');
      setUserPassword('');
      setUserIsAdmin(false);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create user');
    } finally {
      setBusy(false);
    }
  }

  function startEditUser(u: AdminUserDTO) {
    setEditingUserId(u.id);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserPassword('');
    setEditUserIsAdmin(u.isAdmin);
  }

  async function handleSaveUser(userId: string) {
    setBusy(true);
    setError(null);
    try {
      await api.admin.updateUser(userId, {
        name: editUserName,
        email: editUserEmail,
        password: editUserPassword || undefined,
        isAdmin: editUserIsAdmin,
      });
      setEditingUserId(null);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update user');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(u: AdminUserDTO) {
    if (!window.confirm(`Delete account "${u.name}" (${u.email})?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.deleteUser(u.id);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete user');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Admin Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create homes, manage user &amp; guest accounts, and assign home permissions.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setTab('homes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === 'homes' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Homes &amp; Members ({homes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === 'users' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            User Accounts ({users.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading admin console...
        </div>
      ) : tab === 'homes' ? (
        <div className="space-y-6">
          {/* Create Home */}
          <form
            onSubmit={handleCreateHome}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Create New Home
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Home Name</label>
                <input
                  type="text"
                  required
                  value={homeName}
                  onChange={(e) => setHomeName(e.target.value)}
                  placeholder="e.g. Apt 8 - Oak Residence"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Address</label>
                <input
                  type="text"
                  value={homeAddress}
                  onChange={(e) => setHomeAddress(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Currency</label>
                <input
                  type="text"
                  required
                  value={homeCurrency}
                  onChange={(e) => setHomeCurrency(e.target.value)}
                  placeholder="EUR"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm uppercase"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedDefaultCols}
                  onChange={(e) => setSeedDefaultCols(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                />
                Create starter HOA columns (Water/Electricity indexes, HOA &amp; utility fees)
              </label>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Create Home
              </button>
            </div>
          </form>

          {/* Homes List */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {homes.map((h) => {
              const memberIds = new Set(h.members.map((m) => m.userId));
              const availableUsers = users.filter((u) => !u.isAdmin && !memberIds.has(u.id));
              const isEditing = editingHomeId === h.id;

              return (
                <div
                  key={h.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={editHomeName}
                          onChange={(e) => setEditHomeName(e.target.value)}
                          className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm"
                        />
                        <input
                          type="text"
                          value={editHomeCurrency}
                          onChange={(e) => setEditHomeCurrency(e.target.value)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm uppercase"
                        />
                      </div>
                      <input
                        type="text"
                        value={editHomeAddress}
                        onChange={(e) => setEditHomeAddress(e.target.value)}
                        placeholder="Address"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingHomeId(null)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveHome(h.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{h.name}</h3>
                          <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {h.currency}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{h.address || 'No address set'}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditHome(h)}
                          className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          title="Edit home"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteHome(h)}
                          className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          title="Delete home"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Assigned Users &amp; Guests ({h.members.length})
                    </div>

                    {h.members.length === 0 ? (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        No users or guests assigned yet. Admins always have access.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {h.members.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {m.name}
                              </div>
                              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{m.email}</div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={m.role}
                                disabled={busy}
                                onChange={(e) =>
                                  handleChangeMemberRole(h.id, m.userId, e.target.value as HomeRole)
                                }
                                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2 py-1 text-xs font-medium"
                              >
                                <option value="user">User (Manager)</option>
                                <option value="guest">Guest (Read-only)</option>
                              </select>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveMember(h.id, m.userId)}
                                title="Remove from home"
                                className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {availableUsers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          value={memberUserByHome[h.id] ?? availableUsers[0].id}
                          onChange={(e) =>
                            setMemberUserByHome((prev) => ({ ...prev, [h.id]: e.target.value }))
                          }
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs"
                        >
                          {availableUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.email})
                            </option>
                          ))}
                        </select>
                        <select
                          value={memberRoleByHome[h.id] ?? 'user'}
                          onChange={(e) =>
                            setMemberRoleByHome((prev) => ({
                              ...prev,
                              [h.id]: e.target.value as HomeRole,
                            }))
                          }
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs"
                        >
                          <option value="user">User (Manager)</option>
                          <option value="guest">Guest (Read-only)</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAddMember(h.id, availableUsers)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-500 cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Assign
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Create User */}
          <form
            onSubmit={handleCreateUser}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Create User Account
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userIsAdmin}
                  onChange={(e) => setUserIsAdmin(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                />
                Global Administrator (can create/manage all homes and accounts)
              </label>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                Create Account
              </button>
            </div>
          </form>

          {/* Users Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isEditing = editingUserId === u.id;

                return (
                  <div key={u.id} className="p-4">
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={editUserName}
                            onChange={(e) => setEditUserName(e.target.value)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm"
                          />
                          <input
                            type="email"
                            value={editUserEmail}
                            onChange={(e) => setEditUserEmail(e.target.value)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm"
                          />
                          <input
                            type="password"
                            value={editUserPassword}
                            onChange={(e) => setEditUserPassword(e.target.value)}
                            placeholder="New password (leave blank to keep)"
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-sm"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              disabled={isSelf}
                              checked={editUserIsAdmin}
                              onChange={(e) => setEditUserIsAdmin(e.target.checked)}
                            />
                            Global Admin {isSelf ? '(cannot remove from yourself)' : ''}
                          </label>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveUser(u.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{u.name}</span>
                            {u.isAdmin ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                                <Shield className="h-3 w-3" />
                                Admin
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                Standard Account
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">(You)</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{u.email}</div>
                          {!u.isAdmin && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {u.memberships.length === 0 ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                  Not assigned to any home
                                </span>
                              ) : (
                                u.memberships.map((m) => (
                                  <span
                                    key={m.homeId}
                                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                      m.role === 'user'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/80'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {m.homeName}: {m.role}
                                  </span>
                                ))
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditUser(u)}
                            className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            title="Edit account"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteUser(u)}
                              className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                              title="Delete account"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

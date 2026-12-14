import { useState } from 'react';
import { Check, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import type {
  AppUserRole,
  PagePlatform,
  SalesPage,
  StaffMember,
  UserProfile,
} from '../types.ts';
import type { PageInput, StaffInput } from '../hooks/useRealtimeStore.ts';

interface StaffAndPagesManagerProps {
  currentUserUid: string;
  currentUserRole: AppUserRole;
  teamUsers: UserProfile[];
  staff: StaffMember[];
  pages: SalesPage[];
  onUpdateUserRoleAndStaff: (
    targetUid: string,
    role: AppUserRole,
    staffId?: string,
  ) => Promise<void>;
  onCreateStaff: (input: StaffInput) => Promise<StaffMember>;
  onUpdateStaff: (id: string, patch: Partial<StaffInput>) => Promise<StaffMember>;
  onDeleteStaff: (id: string) => Promise<void>;
  onCreatePage: (input: PageInput) => Promise<SalesPage>;
  onUpdatePage: (id: string, patch: Partial<PageInput>) => Promise<SalesPage>;
  onDeletePage: (id: string) => Promise<void>;
}

const ROLE_LABELS: Record<AppUserRole, string> = {
  admin: 'ប្រធាន / Admin (សិទ្ធិពេញលេញ)',
  manager: 'អ្នកត្រួតពិនិត្យ / Manager',
  staff: 'បុគ្គលិកកាន់ Page / Staff',
};

export function StaffAndPagesManager({
  currentUserUid,
  currentUserRole,
  teamUsers,
  staff,
  pages,
  onUpdateUserRoleAndStaff,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  onCreatePage,
  onUpdatePage,
  onDeletePage,
}: StaffAndPagesManagerProps) {
  const isAdmin = currentUserRole === 'admin';

  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('បុគ្គលិកលក់ និងឆ្លើយឆាត');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);

  const [pageName, setPageName] = useState('');
  const [pagePlatform, setPagePlatform] = useState<PagePlatform>('Facebook');
  const [pageStaffId, setPageStaffId] = useState(staff[0]?.id ?? '');
  const [pageCategory, setPageCategory] = useState('');
  const [pageBusy, setPageBusy] = useState(false);

  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(
    null,
  );
  const [confirmDeletePageId, setConfirmDeletePageId] = useState<string | null>(
    null,
  );
  const [savingUserUid, setSavingUserUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) return;
    setErrorMsg(null);
    setStaffBusy(true);
    try {
      const created = await onCreateStaff({
        name: staffName.trim(),
        role: staffRole.trim() || 'បុគ្គលិកលក់',
        phone: staffPhone.trim(),
        status: 'active',
      });
      setStaffName('');
      setStaffPhone('');
      if (!pageStaffId) setPageStaffId(created.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចបន្ថែមបុគ្គលិកបានទេ។',
      );
    } finally {
      setStaffBusy(false);
    }
  };

  const handleAddPage = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStaffId = pageStaffId || staff[0]?.id || '';
    if (!pageName.trim() || !targetStaffId) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះ Page និងជ្រើសរើសបុគ្គលិក។');
      return;
    }
    setErrorMsg(null);
    setPageBusy(true);
    try {
      await onCreatePage({
        name: pageName.trim(),
        platform: pagePlatform,
        staffId: targetStaffId,
        category: pageCategory.trim(),
        isActive: true,
      });
      setPageName('');
      setPageCategory('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចបន្ថែម Page បានទេ។');
    } finally {
      setPageBusy(false);
    }
  };

  const handleRoleChange = async (
    targetUser: UserProfile,
    nextRole: AppUserRole,
    nextStaffId: string | undefined,
  ) => {
    setSavingUserUid(targetUser.uid);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onUpdateUserRoleAndStaff(targetUser.uid, nextRole, nextStaffId);
      setSuccessMsg(`បានកែប្រែតួនាទីសម្រាប់ ${targetUser.displayName} ដោយជោគជ័យ!`);
      window.setTimeout(() => setSuccessMsg(null), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចកែប្រែតួនាទីបានទេ។',
      );
    } finally {
      setSavingUserUid(null);
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Role-Based Access Control (RBAC) User Management Section */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ការបែងចែកតួនាទីអ្នកប្រើប្រាស់ (Role Management · {teamUsers.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Admin គ្រប់គ្រងទាំងអស់ · Manager មើល និងកែសម្រួលទិន្នន័យ Page · Staff បញ្ចូល និងតាមដានតែ Page ដែលបានភ្ជាប់ជូនខ្លួនប៉ុណ្ណោះ
              </p>
            </div>
          </div>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            តួនាទីរបស់អ្នក៖ {ROLE_LABELS[currentUserRole]}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="px-5 py-3">គណនីអ្នកប្រើប្រាស់</th>
                <th className="px-4 py-3">តួនាទី (Role)</th>
                <th className="px-4 py-3">ភ្ជាប់ជាមួយឈ្មោះបុគ្គលិកកាន់ Page</th>
                <th className="px-5 py-3">សិទ្ធិប្រើប្រាស់</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teamUsers.map((u) => {
                const isSelf = u.uid === currentUserUid;
                const busy = savingUserUid === u.uid;
                const linkedStaff = staff.find((s) => s.id === u.staffId);
                return (
                  <tr key={u.uid} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">
                        {u.displayName}{' '}
                        {isSelf && (
                          <span className="ml-1 text-[11px] font-medium text-indigo-600">
                            (គណនីអ្នក)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin && !isSelf ? (
                        <select
                          value={u.role}
                          disabled={busy}
                          onChange={(e) =>
                            void handleRoleChange(
                              u,
                              e.target.value as AppUserRole,
                              u.staffId,
                            )
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="admin">Admin (ប្រធាន)</option>
                          <option value="manager">Manager (អ្នកត្រួតពិនិត្យ)</option>
                          <option value="staff">Staff (បុគ្គលិក)</option>
                        </select>
                      ) : (
                        <span className="font-semibold text-slate-800">
                          {ROLE_LABELS[u.role]}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin ? (
                        <select
                          value={u.staffId ?? ''}
                          disabled={busy}
                          onChange={(e) =>
                            void handleRoleChange(u, u.role, e.target.value)
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="">— មិនទាន់ភ្ជាប់បុគ្គលិក —</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-700">
                          {linkedStaff?.name ?? '—'}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-[11px] text-slate-600">
                      {u.role === 'admin'
                        ? 'គ្រប់គ្រងពេញលេញ (លុប, កំណត់តួនាទី, Telegram Cron)'
                        : u.role === 'manager'
                          ? 'មើលទិន្នន័យរួមទាំងអស់, បន្ថែម/កែបុគ្គលិក និង Page'
                          : linkedStaff
                            ? `មើល និងបញ្ចូលទិន្នន័យតែ Page របស់ ${linkedStaff.name}`
                            : 'ត្រូវការភ្ជាប់ឈ្មោះបុគ្គលិកដើម្បីបញ្ចូលទិន្នន័យ'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Staff Column */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              បញ្ជីបុគ្គលិកកាន់ Page ({staff.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              បន្ថែម ឬកែប្រែស្ថានភាពបុគ្គលិកលក់ក្នុងក្រុម
            </p>
          </div>

          <form
            onSubmit={handleAddStaff}
            className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-3"
          >
            <input
              type="text"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="ឈ្មោះបុគ្គលិក..."
              required
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value)}
              placeholder="តួនាទី..."
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="លេខទូរស័ព្ទ"
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={staffBusy}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>បន្ថែម</span>
              </button>
            </div>
          </form>

          <ul className="divide-y divide-slate-100">
            {staff.map((member) => {
              const assignedPages = pages.filter(
                (p) => p.staffId === member.id,
              );
              return (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {member.name}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span
                        className={`text-xs font-medium ${
                          member.status === 'active'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {member.status === 'active' ? 'កំពុងធ្វើការ' : 'សម្រាក'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {member.role}
                      {member.phone ? ` · ${member.phone}` : ''}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        កាន់ {assignedPages.length} Page
                      </span>
                    </div>
                    {assignedPages.length > 0 && (
                      <div className="mt-1 truncate text-[11px] text-indigo-700">
                        Page៖ {assignedPages.map((p) => p.name).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateStaff(member.id, {
                          status: member.status === 'active' ? 'off' : 'active',
                        })
                      }
                      className="h-8 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {member.status === 'active' ? 'ដាក់សម្រាក' : 'ដាក់សកម្ម'}
                    </button>

                    {isAdmin &&
                      (confirmDeleteStaffId === member.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteStaff(member.id);
                              setConfirmDeleteStaffId(null);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-600 text-white hover:bg-rose-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStaffId(null)}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteStaffId(member.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          title="លុបបុគ្គលិក"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Sales Pages Column */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              បញ្ជី Page លក់ទាំងអស់ ({pages.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              បែងចែក និងផ្ទេរការគ្រប់គ្រង Page ទៅបុគ្គលិកម្នាក់ៗ
            </p>
          </div>

          <form
            onSubmit={handleAddPage}
            className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2"
          >
            <input
              type="text"
              value={pageName}
              onChange={(e) => setPageName(e.target.value)}
              placeholder="ឈ្មោះ Page លក់..."
              required
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={pagePlatform}
              onChange={(e) => setPagePlatform(e.target.value as PagePlatform)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="Facebook">Facebook Page</option>
              <option value="TikTok">TikTok Shop</option>
              <option value="Instagram">Instagram</option>
              <option value="Telegram">Telegram Channel</option>
            </select>
            <select
              value={pageStaffId || staff[0]?.id || ''}
              onChange={(e) => setPageStaffId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  កាន់ដោយ៖ {s.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={pageCategory}
                onChange={(e) => setPageCategory(e.target.value)}
                placeholder="ប្រភេទផលិតផល..."
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={pageBusy || staff.length === 0}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>បន្ថែម Page</span>
              </button>
            </div>
          </form>

          <ul className="divide-y divide-slate-100">
            {pages.map((pg) => (
              <li
                key={pg.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {pg.name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {pg.platform}
                    {pg.category ? ` · ${pg.category}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={pg.staffId}
                    onChange={(e) =>
                      void onUpdatePage(pg.id, { staffId: e.target.value })
                    }
                    className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    aria-label={`ប្តូរបុគ្គលិកកាន់ ${pg.name}`}
                  >
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>

                  {isAdmin &&
                    (confirmDeletePageId === pg.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeletePage(pg.id);
                            setConfirmDeletePageId(null);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-600 text-white hover:bg-rose-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePageId(null)}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePageId(pg.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        title="លុប Page"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Database,
  FileSpreadsheet,
  LogIn,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  useRealtimeStore,
  type BatchEntryInput,
  type EntryInput,
} from './hooks/useRealtimeStore.ts';
import { EntryFormCard } from './components/EntryFormCard.tsx';
import { PageTrackingTable } from './components/PageTrackingTable.tsx';
import { SalesCharts } from './components/SalesCharts.tsx';
import { DailySummaryReport } from './components/DailySummaryReport.tsx';
import { StaffAndPagesManager } from './components/StaffAndPagesManager.tsx';
import type { AppUserRole, DailyPageMetric } from './types.ts';

type ActiveTab = 'overview' | 'tracking' | 'report' | 'manage';

const ROLE_SHORT_LABELS: Record<AppUserRole, string> = {
  admin: 'ប្រធាន (Admin)',
  manager: 'អ្នកត្រួតពិនិត្យ (Manager)',
  staff: 'បុគ្គលិក (Staff)',
};

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const {
    authReady,
    firebaseUser,
    profile,
    authBusy,
    authError,
    signIn,
    signOut,
    data,
    teamUsers,
    loading,
    error,
    wsConnected,
    refresh,
    createEntry,
    createEntriesBatch,
    updateEntry,
    deleteEntry,
    createStaff,
    updateStaff,
    deleteStaff,
    createPage,
    updatePage,
    deletePage,
    updateUserRoleAndStaff,
    seedInitialDemoData,
    updateTelegramAutoConfig,
    triggerTelegramAutoSend,
    snapshotSyncState,
    syncSnapshotNow,
  } = useRealtimeStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString);
  const [dateRangeMode, setDateRangeMode] = useState<'day' | '7d' | 'all'>('day');
  const [showFormCardModal, setShowFormCardModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DailyPageMetric | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  const userRole: AppUserRole = profile?.role ?? 'staff';
  const isAdmin = userRole === 'admin';
  const isPrivileged = userRole === 'admin' || userRole === 'manager';

  const kpiSummary = useMemo(() => {
    const scopeEntries =
      dateRangeMode === 'day'
        ? data.entries.filter((e) => e.date === selectedDate)
        : dateRangeMode === '7d'
          ? data.entries.filter((e) => {
              const diff =
                (new Date(selectedDate).getTime() - new Date(e.date).getTime()) /
                (1000 * 60 * 60 * 24);
              return diff >= 0 && diff <= 6;
            })
          : data.entries;

    return scopeEntries.reduce(
      (acc, e) => ({
        botAbandoned: acc.botAbandoned + e.botAbandonedCount,
        replied: acc.replied + e.customerRepliedCount,
        noReply: acc.noReply + e.customerNoReplyCount,
        slowReply: acc.slowReply + e.staffSlowReplyCount,
        commentPosted: acc.commentPosted + e.commentImagePostedCount,
        commentMissed: acc.commentMissed + e.commentImageNotPostedCount,
      }),
      {
        botAbandoned: 0,
        replied: 0,
        noReply: 0,
        slowReply: 0,
        commentPosted: 0,
        commentMissed: 0,
      },
    );
  }, [data.entries, dateRangeMode, selectedDate]);

  const handleSingleSubmit = async (input: EntryInput, editId?: string) => {
    if (editId) {
      await updateEntry(editId, input);
      setEditingEntry(null);
      setShowFormCardModal(false);
    } else {
      await createEntry(input);
      if (showFormCardModal) {
        setShowFormCardModal(false);
      }
    }
  };

  const handleBatchSubmit = async (input: BatchEntryInput) => {
    await createEntriesBatch(input);
    if (showFormCardModal) {
      setShowFormCardModal(false);
    }
  };

  const openEditModal = (entry: DailyPageMetric) => {
    setEditingEntry(entry);
    setShowFormCardModal(true);
  };

  const openNewFormModal = () => {
    setEditingEntry(null);
    setShowFormCardModal(true);
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setSeedError(null);
    try {
      await seedInitialDemoData();
    } catch (err) {
      setSeedError(
        err instanceof Error ? err.message : 'មិនអាចបញ្ចូលទិន្នន័យគំរូបានទេ។',
      );
    } finally {
      setSeedingDemo(false);
    }
  };

  useEffect(() => {
    if (!showFormCardModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowFormCardModal(false);
        setEditingEntry(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showFormCardModal]);

  useEffect(() => {
    if (!isPrivileged && activeTab === 'manage') {
      setActiveTab('overview');
    }
  }, [isPrivileged, activeTab]);

  // 1. Auth Loading Gate
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="text-sm font-medium text-slate-600">
          កំពុងត្រួតពិនិត្យសិទ្ធិចូលប្រើប្រាស់...
        </div>
      </div>
    );
  }

  // 2. Clean Sign-In Screen (Google Auth via Firebase)
  if (!firebaseUser || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">PageFlow KH</h1>
              <p className="text-xs text-slate-500">
                ប្រព័ន្ធតាមដាន Page លក់ប្រចាំថ្ងៃ (Real-Time)
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-600">
            <div className="font-semibold text-slate-800">
              ការបែងចែកតួនាទីត្រឹមត្រូវ (Role-Based Access)
            </div>
            <p>
              • <strong className="text-slate-800">Admin</strong>៖ គ្រប់គ្រងបុគ្គលិក Page, កំណត់តួនាទី និងផ្ញើ Telegram ស្វ័យប្រវត្តិ
            </p>
            <p>
              • <strong className="text-slate-800">Manager</strong>៖ ត្រួតពិនិត្យរបាយការណ៍ Page ទាំងអស់ និងកែសម្រួលទិន្នន័យ
            </p>
            <p>
              • <strong className="text-slate-800">Staff</strong>៖ បញ្ចូល និងតាមដានតែ Page លក់ដែលបានកំណត់ជូនខ្លួន
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void signIn()}
            disabled={authBusy}
            className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            <span>
              {authBusy ? 'កំពុងភ្ជាប់គណនី...' : 'ចូលប្រើប្រាស់ដោយគណនី Google'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof BarChart3;
  }> = [
    { id: 'overview', label: 'ទិដ្ឋភាពទូទៅ & ក្រាហ្វ', icon: BarChart3 },
    { id: 'tracking', label: 'តាមដាន Page បុគ្គលិក', icon: ClipboardList },
    { id: 'report', label: 'របាយការណ៍ប្រចាំថ្ងៃ', icon: FileSpreadsheet },
    ...(isPrivileged
      ? [
          {
            id: 'manage' as const,
            label: 'បុគ្គលិក · Page · តួនាទី',
            icon: Users,
          },
        ]
      : []),
  ];

  const currentTabTitle =
    navItems.find((item) => item.id === activeTab)?.label ?? '';

  const totalComments = kpiSummary.commentPosted + kpiSummary.commentMissed;
  const commentPercent =
    totalComments > 0
      ? Math.round((kpiSummary.commentPosted / totalComments) * 100)
      : 0;

  const isWorkspaceEmpty =
    data.staff.length === 0 &&
    data.pages.length === 0 &&
    data.entries.length === 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            PageFlow KH
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="បិទម៉ឺនុយ"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="ម៉ឺនុយមេ">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-slate-200 p-4 text-xs text-slate-500">
          <div>
            <div className="truncate font-semibold text-slate-900">
              {profile.displayName}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              {profile.email}
            </div>
            <div className="mt-1 inline-flex rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
              {ROLE_SHORT_LABELS[userRole]}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2">
            <div className="font-medium text-slate-700">
              {wsConnected
                ? 'ភ្ជាប់ Cloud Real-Time រួចរាល់'
                : 'កំពុងភ្ជាប់ឡើងវិញ...'}
            </div>
            <div className="mt-0.5 tabular-nums text-[11px]">
              {data.staff.length} បុគ្គលិក · {data.pages.length} Page
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>ចាកចេញ</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary CTA on Right */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="បើកម៉ឺនុយ"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">
                គ្រប់គ្រង Page លក់
              </span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-bold text-slate-900">
                {currentTabTitle}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={openNewFormModal}
            disabled={data.pages.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>បន្ថែម Form Card</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 space-y-6 p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void refresh()}
                className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                សាកល្បងម្តងទៀត
              </button>
            </div>
          )}

          {seedError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              {seedError}
            </div>
          )}

          {!loading && isWorkspaceEmpty && (
            <div className="rounded-xl border border-indigo-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                    <Database className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      {isAdmin
                        ? 'ចាប់ផ្តើមប្រើប្រាស់ប្រព័ន្ធ Real-Time Cloud Database'
                        : 'មិនទាន់មាន Page លក់ភ្ជាប់មកគណនីរបស់អ្នកនៅឡើយទេ'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {isAdmin
                        ? 'លោកអ្នកអាចបញ្ចូលទិន្នន័យគំរូដំបូង ឬបន្ថែមបុគ្គលិក និង Page លក់ដោយផ្ទាល់នៅផ្ទាំង បុគ្គលិក · Page · តួនាទី។'
                        : 'សូមទាក់ទង Admin ដើម្បីភ្ជាប់ឈ្មោះបុគ្គលិក និង Page លក់មកកាន់គណនី Google របស់អ្នក។'}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('manage')}
                      className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      រៀបចំបុគ្គលិក & Page
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSeedDemo()}
                      disabled={seedingDemo}
                      className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {seedingDemo
                        ? 'កំពុងបញ្ចូលទិន្នន័យគំរូ...'
                        : 'បញ្ចូលទិន្នន័យគំរូដំបូង'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* 4-Column Unified KPI Strip */}
                  <section
                    aria-label="ស្ថិតិសង្ខេប"
                    className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0"
                  >
                    <div className="p-5">
                      <div className="text-xs font-medium text-slate-500">
                        អតិថិជនតបឆាត · មិនតបឆាត
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                        <span className="text-2xl font-bold text-emerald-700">
                          {kpiSummary.replied}
                        </span>
                        <span className="text-sm text-slate-400">/</span>
                        <span className="text-lg font-semibold text-slate-700">
                          {kpiSummary.noReply}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500 tabular-nums">
                        អតិថិជនឆ្លើយតប និងមិនតបឆាតសរុប
                      </div>
                    </div>

                    <div className="p-5">
                      <div className="text-xs font-medium text-slate-500">
                        អតិថិជនចុចឆាតបតចោល
                      </div>
                      <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-700">
                        {kpiSummary.botAbandoned}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        ចុចចូល Chatbot រួចបិទចោលមិនបន្ត
                      </div>
                    </div>

                    <div className="p-5">
                      <div className="text-xs font-medium text-slate-500">
                        បុគ្គលិកតបឆាតយឺត
                      </div>
                      <div
                        className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                          kpiSummary.slowReply > 10
                            ? 'text-rose-600'
                            : 'text-slate-900'
                        }`}
                      >
                        {kpiSummary.slowReply}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {kpiSummary.slowReply > 10
                          ? 'ត្រូវជំរុញល្បឿនតបឆាតបន្ថែម'
                          : 'ស្ថិតក្នុងកម្រិតគ្រប់គ្រងបាន'}
                      </div>
                    </div>

                    <div className="p-5">
                      <div className="text-xs font-medium text-slate-500">
                        ការផុស Comment រូបភាពក្នុង Page
                      </div>
                      <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-indigo-700">
                        {commentPercent}%
                      </div>
                      <div className="mt-1 text-xs text-slate-500 tabular-nums">
                        បានផុស {kpiSummary.commentPosted} · មិនបានផុស{' '}
                        {kpiSummary.commentMissed}
                      </div>
                    </div>
                  </section>

                  {/* Sales & Chat Analytics Charts */}
                  <SalesCharts
                    entries={data.entries}
                    pages={data.pages}
                    staff={data.staff}
                  />

                  {/* Live Tracking Table */}
                  <PageTrackingTable
                    entries={data.entries}
                    staff={data.staff}
                    pages={data.pages}
                    selectedDate={selectedDate}
                    onDateChange={setSelectedDate}
                    dateRangeMode={dateRangeMode}
                    onDateRangeModeChange={setDateRangeMode}
                    onQuickPatch={async (id, patch) => {
                      await updateEntry(id, patch);
                    }}
                    onEditEntry={openEditModal}
                    onDeleteEntry={deleteEntry}
                    canDelete={isAdmin}
                  />
                </div>
              )}

              {activeTab === 'tracking' && (
                <div className="space-y-6">
                  <PageTrackingTable
                    entries={data.entries}
                    staff={data.staff}
                    pages={data.pages}
                    selectedDate={selectedDate}
                    onDateChange={setSelectedDate}
                    dateRangeMode={dateRangeMode}
                    onDateRangeModeChange={setDateRangeMode}
                    onQuickPatch={async (id, patch) => {
                      await updateEntry(id, patch);
                    }}
                    onEditEntry={openEditModal}
                    onDeleteEntry={deleteEntry}
                    canDelete={isAdmin}
                  />
                </div>
              )}

              {activeTab === 'report' && (
                <DailySummaryReport
                  entries={data.entries}
                  staff={data.staff}
                  pages={data.pages}
                  selectedDate={selectedDate}
                  onDateChange={setSelectedDate}
                  telegramAutoConfig={data.telegramAutoConfig}
                  showTelegramScheduler={isPrivileged}
                  canEditTelegramConfig={isAdmin}
                  onUpdateTelegramAutoConfig={updateTelegramAutoConfig}
                  onTriggerTelegramAutoSend={triggerTelegramAutoSend}
                  snapshotSyncState={snapshotSyncState}
                  onSyncSnapshotNow={syncSnapshotNow}
                />
              )}

              {activeTab === 'manage' && isPrivileged && (
                <StaffAndPagesManager
                  currentUserUid={profile.uid}
                  currentUserRole={userRole}
                  teamUsers={teamUsers}
                  staff={data.staff}
                  pages={data.pages}
                  onUpdateUserRoleAndStaff={updateUserRoleAndStaff}
                  onCreateStaff={createStaff}
                  onUpdateStaff={updateStaff}
                  onDeleteStaff={deleteStaff}
                  onCreatePage={createPage}
                  onUpdatePage={updatePage}
                  onDeletePage={deletePage}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modal Form Card for Quick Add / Edit from any tab */}
      {showFormCardModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowFormCardModal(false);
              setEditingEntry(null);
            }
          }}
        >
          <div className="w-full max-w-5xl rounded-xl shadow-2xl">
            <EntryFormCard
              staff={data.staff}
              pages={data.pages}
              entries={data.entries}
              editingEntry={editingEntry}
              defaultDate={selectedDate}
              onSubmitSingle={handleSingleSubmit}
              onSubmitBatch={handleBatchSubmit}
              onCancel={() => {
                setShowFormCardModal(false);
                setEditingEntry(null);
              }}
              mode="modal"
            />
          </div>
        </div>
      )}
    </div>
  );
}

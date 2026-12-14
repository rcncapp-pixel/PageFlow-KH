import { useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Pencil,
  Plus,
  Search,
  Send,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { DailyPageMetric, SalesPage, StaffMember } from '../types.ts';
import type { EntryInput } from '../hooks/useRealtimeStore.ts';
import {
  exportAlbumToExcel,
  exportAlbumToPng,
  exportAlbumToWord,
  type ReportAlbum,
} from '../utils/albumExport.ts';
import { TelegramShareModal } from './TelegramShareModal.tsx';

interface PageTrackingTableProps {
  entries: DailyPageMetric[];
  staff: StaffMember[];
  pages: SalesPage[];
  selectedDate: string;
  onDateChange: (date: string) => void;
  dateRangeMode: 'day' | '7d' | 'all';
  onDateRangeModeChange: (mode: 'day' | '7d' | 'all') => void;
  onQuickPatch: (id: string, patch: Partial<EntryInput>) => Promise<void>;
  onEditEntry: (entry: DailyPageMetric) => void;
  onDeleteEntry: (id: string) => Promise<void>;
  canDelete?: boolean;
}

type MetricKey =
  | 'botAbandonedCount'
  | 'customerRepliedCount'
  | 'customerNoReplyCount'
  | 'staffSlowReplyCount'
  | 'commentImagePostedCount'
  | 'commentImageNotPostedCount';

export function PageTrackingTable({
  entries,
  staff,
  pages,
  selectedDate,
  onDateChange,
  dateRangeMode,
  onDateRangeModeChange,
  onQuickPatch,
  onEditEntry,
  onDeleteEntry,
  canDelete = true,
}: PageTrackingTableProps) {
  const [viewMode, setViewMode] = useState<'album' | 'table'>('album');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('all');
  const [selectedPageId, setSelectedPageId] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [telegramAlbum, setTelegramAlbum] = useState<ReportAlbum | null>(null);

  const staffMap = useMemo(
    () => new Map(staff.map((s) => [s.id, s])),
    [staff],
  );
  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((entry) => {
        if (selectedStaffId !== 'all' && entry.staffId !== selectedStaffId) {
          return false;
        }
        if (selectedPageId !== 'all' && entry.pageId !== selectedPageId) {
          return false;
        }
        if (dateRangeMode === 'day' && entry.date !== selectedDate) {
          return false;
        }
        if (dateRangeMode === '7d') {
          const entryTime = new Date(entry.date).getTime();
          const refTime = new Date(selectedDate).getTime();
          const diffDays = (refTime - entryTime) / (1000 * 60 * 60 * 24);
          if (diffDays < 0 || diffDays > 6) return false;
        }
        if (q) {
          const staffName = staffMap.get(entry.staffId)?.name.toLowerCase() ?? '';
          const pageName = pageMap.get(entry.pageId)?.name.toLowerCase() ?? '';
          const note = entry.note.toLowerCase();
          if (
            !staffName.includes(q) &&
            !pageName.includes(q) &&
            !note.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [
    entries,
    selectedStaffId,
    selectedPageId,
    dateRangeMode,
    selectedDate,
    searchQuery,
    staffMap,
    pageMap,
  ]);

  // Group filtered entries into unified Albums (by batchId, or date+staffId fallback)
  const albums = useMemo<ReportAlbum[]>(() => {
    const map = new Map<string, ReportAlbum>();

    for (const entry of filteredEntries) {
      const albumKey = entry.batchId
        ? entry.batchId
        : `${entry.date}__${entry.staffId}`;

      const existing = map.get(albumKey) ?? {
        albumKey,
        date: entry.date,
        staffId: entry.staffId,
        staff: staffMap.get(entry.staffId),
        updatedAt: entry.updatedAt,
        items: [],
        totals: {
          botAbandonedCount: 0,
          customerRepliedCount: 0,
          customerNoReplyCount: 0,
          staffSlowReplyCount: 0,
          commentImagePostedCount: 0,
          commentImageNotPostedCount: 0,
        },
      };

      existing.items.push({
        entry,
        page: pageMap.get(entry.pageId),
        staff: staffMap.get(entry.staffId),
      });
      existing.totals.botAbandonedCount += entry.botAbandonedCount;
      existing.totals.customerRepliedCount += entry.customerRepliedCount;
      existing.totals.customerNoReplyCount += entry.customerNoReplyCount;
      existing.totals.staffSlowReplyCount += entry.staffSlowReplyCount;
      existing.totals.commentImagePostedCount += entry.commentImagePostedCount;
      existing.totals.commentImageNotPostedCount += entry.commentImageNotPostedCount;
      if (entry.updatedAt > existing.updatedAt) {
        existing.updatedAt = entry.updatedAt;
      }

      map.set(albumKey, existing);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [filteredEntries, staffMap, pageMap]);

  // Combined album object for exporting all currently filtered rows together
  const combinedFilteredAlbum = useMemo<ReportAlbum | null>(() => {
    if (filteredEntries.length === 0) return null;
    const totals = filteredEntries.reduce(
      (acc, e) => ({
        botAbandonedCount: acc.botAbandonedCount + e.botAbandonedCount,
        customerRepliedCount: acc.customerRepliedCount + e.customerRepliedCount,
        customerNoReplyCount: acc.customerNoReplyCount + e.customerNoReplyCount,
        staffSlowReplyCount: acc.staffSlowReplyCount + e.staffSlowReplyCount,
        commentImagePostedCount:
          acc.commentImagePostedCount + e.commentImagePostedCount,
        commentImageNotPostedCount:
          acc.commentImageNotPostedCount + e.commentImageNotPostedCount,
      }),
      {
        botAbandonedCount: 0,
        customerRepliedCount: 0,
        customerNoReplyCount: 0,
        staffSlowReplyCount: 0,
        commentImagePostedCount: 0,
        commentImageNotPostedCount: 0,
      },
    );
    const targetStaff =
      selectedStaffId !== 'all'
        ? staffMap.get(selectedStaffId)
        : {
            id: 'all',
            name: 'បុគ្គលិកទាំងអស់',
            role: '',
            phone: '',
            status: 'active' as const,
            createdAt: '',
          };
    return {
      albumKey: 'filtered_all',
      date: dateRangeMode === 'day' ? selectedDate : 'ច្រើនថ្ងៃ',
      staffId: selectedStaffId,
      staff: targetStaff,
      updatedAt: new Date().toISOString(),
      items: filteredEntries.map((entry) => ({
        entry,
        page: pageMap.get(entry.pageId),
        staff: staffMap.get(entry.staffId),
      })),
      totals,
    };
  }, [
    filteredEntries,
    selectedStaffId,
    staffMap,
    pageMap,
    dateRangeMode,
    selectedDate,
  ]);

  const handleIncrement = (entry: DailyPageMetric, field: MetricKey) => {
    void onQuickPatch(entry.id, { [field]: entry[field] + 1 });
  };

  const renderEntryRow = (entry: DailyPageMetric, showStaffMeta: boolean) => {
    const member = staffMap.get(entry.staffId);
    const page = pageMap.get(entry.pageId);
    const isSlowAlert = entry.staffSlowReplyCount >= 4;
    const isMissingPhotoComment = entry.commentImageNotPostedCount > 0;

    return (
      <tr key={entry.id} className="transition-colors hover:bg-slate-50/80">
        <td className="px-4 py-3 align-top">
          <div className="font-semibold text-slate-900">
            {page?.name ?? 'Page មិនស្គាល់'}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            {showStaffMeta && (
              <>
                <span>{member?.name ?? 'បុគ្គលិក'}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{page?.platform ?? 'Facebook'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{entry.date}</span>
          </div>
          {entry.note && (
            <p className="mt-1 max-w-xs truncate text-[11px] text-slate-500">
              {entry.note}
            </p>
          )}
        </td>

        {/* 1. Bot Abandoned */}
        <td className="px-3 py-3 text-right align-middle">
          <div className="inline-flex items-center justify-end gap-1.5">
            <span className="font-mono text-sm font-semibold tabular-nums text-amber-700">
              {entry.botAbandonedCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(entry, 'botAbandonedCount')}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
              title="បន្ថែម +1"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </td>

        {/* 2. Customer Replied */}
        <td className="px-3 py-3 text-right align-middle">
          <div className="inline-flex items-center justify-end gap-1.5">
            <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700">
              {entry.customerRepliedCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(entry, 'customerRepliedCount')}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
              title="បន្ថែម +1"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </td>

        {/* 3. Customer No Reply */}
        <td className="px-3 py-3 text-right align-middle">
          <div className="inline-flex items-center justify-end gap-1.5">
            <span className="font-mono text-sm font-semibold tabular-nums text-slate-700">
              {entry.customerNoReplyCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(entry, 'customerNoReplyCount')}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
              title="បន្ថែម +1"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </td>

        {/* 4. Staff Slow Reply */}
        <td className="px-3 py-3 text-right align-middle">
          <div className="inline-flex items-center justify-end gap-1.5">
            <span
              className={`font-mono text-sm font-semibold tabular-nums ${
                isSlowAlert ? 'text-rose-600' : 'text-slate-700'
              }`}
            >
              {entry.staffSlowReplyCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(entry, 'staffSlowReplyCount')}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
              title="បន្ថែម +1"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </td>

        {/* 5 & 6. Comment Image Posted / Not Posted */}
        <td className="px-3 py-3 text-right align-middle">
          <div className="inline-flex items-center justify-end gap-1.5 font-mono text-xs tabular-nums">
            <button
              type="button"
              onClick={() => handleIncrement(entry, 'commentImagePostedCount')}
              className="rounded border border-emerald-200 bg-emerald-50/70 px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
              title="ចុចដើម្បីបូក +1 បានផុស Comment រូបភាព"
            >
              បាន {entry.commentImagePostedCount}
            </button>
            <button
              type="button"
              onClick={() =>
                handleIncrement(entry, 'commentImageNotPostedCount')
              }
              className={`rounded border px-2 py-1 font-semibold ${
                isMissingPhotoComment
                  ? 'border-rose-200 bg-rose-50/80 text-rose-700 hover:bg-rose-100'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
              title="ចុចដើម្បីបូក +1 មិនបានផុស Comment រូបភាព"
            >
              អត់ {entry.commentImageNotPostedCount}
            </button>
          </div>
        </td>

        {/* Explicit Status */}
        <td className="px-4 py-3 align-middle">
          <div className="space-y-0.5 text-[11px]">
            <div
              className={
                isSlowAlert
                  ? 'font-semibold text-rose-700'
                  : 'font-medium text-emerald-700'
              }
            >
              {isSlowAlert ? 'តបឆាតយឺតច្រើន' : 'ល្បឿនតបល្អ'}
            </div>
            <div
              className={
                isMissingPhotoComment ? 'text-amber-700' : 'text-slate-500'
              }
            >
              {isMissingPhotoComment
                ? `ខ្វះរូប Comment ${entry.commentImageNotPostedCount}`
                : 'ផុសរូបភាពគ្រប់'}
            </div>
          </div>
        </td>

        {/* Actions */}
        <td className="px-4 py-3 text-right align-middle">
          {confirmDeleteId === entry.id ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  void onDeleteEntry(entry.id);
                  setConfirmDeleteId(null);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-600 text-white hover:bg-rose-700"
                title="បញ្ជាក់ការលុប"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                title="បោះបង់"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEditEntry(entry)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                title="កែសម្រួល"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(entry.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  title="លុប"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <section className="space-y-4">
      {/* Header & Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              តារាងតាមដាន Page បុគ្គលិកម្នាក់ៗ
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              បង្ហាញរបាយការណ៍ជា Album តែមួយតាមការរក្សាទុក និងអាចទាញយក Excel, Word, PNG ឬផ្ញើទៅ Telegram Group
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Album vs Flat Table Switcher */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode('album')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'album'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>បង្ហាញជា Album ({albums.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>តារាងជួរ ({filteredEntries.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Filters + Global Export Actions */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'day', label: 'តាមថ្ងៃ' },
                  { id: '7d', label: '៧ ថ្ងៃ' },
                  { id: 'all', label: 'ទាំងអស់' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onDateRangeModeChange(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    dateRangeMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {dateRangeMode !== 'all' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => onDateChange(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                aria-label="ជ្រើសរើសថ្ងៃ"
              />
            )}

            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              aria-label="ច្រោះតាមបុគ្គលិក"
            >
              <option value="all">បុគ្គលិកទាំងអស់</option>
              {staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>

            <select
              value={selectedPageId}
              onChange={(e) => setSelectedPageId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              aria-label="ច្រោះតាម Page លក់"
            >
              <option value="all">Page លក់ទាំងអស់</option>
              {pages.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ស្វែងរក Page ឬបុគ្គលិក..."
                className="h-9 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {combinedFilteredAlbum && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => exportAlbumToExcel(combinedFilteredAlbum)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportAlbumToWord(combinedFilteredAlbum)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5 text-blue-700" />
                <span>Word</span>
              </button>
              <button
                type="button"
                onClick={() => void exportAlbumToPng(combinedFilteredAlbum)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <ImageIcon className="h-3.5 w-3.5 text-indigo-700" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setTelegramAlbum(combinedFilteredAlbum)}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Telegram (PNG)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-700">
            មិនមានកំណត់ត្រាសម្រាប់តម្រងនេះទេ
          </p>
          <p className="mt-1 text-xs text-slate-500">
            សូមប្តូរកាលបរិច្ឆេទ ឬប្រើ Form Card ខាងលើដើម្បីបន្ថែមទិន្នន័យ Page ថ្មី។
          </p>
        </div>
      ) : viewMode === 'album' ? (
        /* ALBUM MODE: All Pages saved together appear in ONE unified Album Card */
        <div className="space-y-4">
          {albums.map((album) => {
            const totalCommentPosts =
              album.totals.commentImagePostedCount +
              album.totals.commentImageNotPostedCount;
            const commentRate =
              totalCommentPosts > 0
                ? Math.round(
                    (album.totals.commentImagePostedCount / totalCommentPosts) *
                      100,
                  )
                : 0;

            return (
              <article
                key={album.albumKey}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                {/* Album Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Album៖ {album.staff?.name ?? 'បុគ្គលិក'}
                      </h3>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                        {album.items.length} Page លក់
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="font-mono text-xs text-slate-600 tabular-nums">
                        {album.date}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-[11px] tabular-nums text-slate-600">
                      <span>តបឆាត {album.totals.customerRepliedCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>ឆាតបតចោល {album.totals.botAbandonedCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>មិនតប {album.totals.customerNoReplyCount}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          album.totals.staffSlowReplyCount > 0
                            ? 'font-semibold text-rose-700'
                            : ''
                        }
                      >
                        តបយឺត {album.totals.staffSlowReplyCount}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Comment រូប {commentRate}%</span>
                    </div>
                  </div>

                  {/* Per-Album Export Actions: Excel, Word, PNG, Send To Telegram Group PNG */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => exportAlbumToExcel(album)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      title="Save Album to Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAlbumToWord(album)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      title="Save Album to Word (.doc)"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-700" />
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void exportAlbumToPng(album)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      title="Save Album to PNG"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-indigo-700" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTelegramAlbum(album)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                      title="Send To Telegram Group ជា PNG ស្តង់ដារ"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Send To Telegram (PNG)</span>
                    </button>
                  </div>
                </div>

                {/* All Pages inside this Album */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500">
                        <th className="px-4 py-2.5">Page លក់ក្នុង Album</th>
                        <th className="px-3 py-2.5 text-right">ឆាតបតចោល</th>
                        <th className="px-3 py-2.5 text-right">អតិថិជនតប</th>
                        <th className="px-3 py-2.5 text-right">មិនតបឆាត</th>
                        <th className="px-3 py-2.5 text-right">បុគ្គលិកតបយឺត</th>
                        <th className="px-3 py-2.5 text-right">Comment រូបភាព (បាន/អត់)</th>
                        <th className="px-4 py-2.5">ស្ថានភាព</th>
                        <th className="px-4 py-2.5 text-right">សកម្មភាព</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {album.items.map((item) =>
                        renderEntryRow(item.entry, false),
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-indigo-200 bg-indigo-50/40 font-mono text-xs font-bold tabular-nums text-slate-900">
                        <td className="px-4 py-2.5 font-sans">
                          សរុប Album ({album.items.length} Page)
                        </td>
                        <td className="px-3 py-2.5 text-right text-amber-800">
                          {album.totals.botAbandonedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right text-emerald-800">
                          {album.totals.customerRepliedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-800">
                          {album.totals.customerNoReplyCount}
                        </td>
                        <td className="px-3 py-2.5 text-right text-rose-700">
                          {album.totals.staffSlowReplyCount}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="text-emerald-800">
                            បាន {album.totals.commentImagePostedCount}
                          </span>{' '}
                          <span className="text-slate-400">/</span>{' '}
                          <span className="text-rose-700">
                            អត់ {album.totals.commentImageNotPostedCount}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-sans font-medium text-indigo-700" colSpan={2}>
                          រក្សាទុកជា Album រួមតែមួយ
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* FLAT TABLE MODE */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-4 py-3">ថ្ងៃ · Page &amp; បុគ្គលិក</th>
                  <th className="px-3 py-3 text-right">ឆាតបតចោល</th>
                  <th className="px-3 py-3 text-right">អតិថិជនតប</th>
                  <th className="px-3 py-3 text-right">មិនតបឆាត</th>
                  <th className="px-3 py-3 text-right">បុគ្គលិកតបយឺត</th>
                  <th className="px-3 py-3 text-right">Comment រូបភាព (បាន/អត់)</th>
                  <th className="px-4 py-3">ស្ថានភាព</th>
                  <th className="px-4 py-3 text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map((entry) => renderEntryRow(entry, true))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Telegram Standard PNG Share Modal */}
      {telegramAlbum && (
        <TelegramShareModal
          album={telegramAlbum}
          onClose={() => setTelegramAlbum(null)}
        />
      )}
    </section>
  );
}

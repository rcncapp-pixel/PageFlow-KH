import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Printer,
  Send,
} from 'lucide-react';
import type {
  DailyPageMetric,
  SalesPage,
  StaffMember,
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
} from '../types.ts';
import { exportAlbumToPng, type ReportAlbum } from '../utils/albumExport.ts';
import { TelegramShareModal } from './TelegramShareModal.tsx';
import { TelegramAutoSettingsCard } from './TelegramAutoSettingsCard.tsx';
import type { SnapshotSyncState } from '../hooks/useRealtimeStore.ts';

interface DailySummaryReportProps {
  entries: DailyPageMetric[];
  staff: StaffMember[];
  pages: SalesPage[];
  selectedDate: string;
  onDateChange: (date: string) => void;
  telegramAutoConfig: TelegramAutoScheduleConfig | undefined;
  showTelegramScheduler?: boolean;
  canEditTelegramConfig?: boolean;
  onUpdateTelegramAutoConfig: (
    patch: Partial<TelegramAutoScheduleConfig>,
  ) => Promise<TelegramAutoScheduleConfig>;
  onTriggerTelegramAutoSend: (options?: {
    date?: string;
    mode?: TelegramAutoMode;
    scale?: 2 | 3;
  }) => Promise<{
    ok: boolean;
    sentCount: number;
    date: string;
    summary: string;
    config: TelegramAutoScheduleConfig;
  }>;
  snapshotSyncState?: SnapshotSyncState;
  onSyncSnapshotNow?: () => Promise<{ persisted: boolean; backend?: string }>;
}

interface AggregatedPageRow {
  key: string;
  staffId: string;
  pageId: string;
  staff: StaffMember | undefined;
  page: SalesPage | undefined;
  botAbandonedCount: number;
  customerRepliedCount: number;
  customerNoReplyCount: number;
  staffSlowReplyCount: number;
  commentImagePostedCount: number;
  commentImageNotPostedCount: number;
  notes: string[];
  submissionCount: number;
}

export function DailySummaryReport({
  entries,
  staff,
  pages,
  selectedDate,
  onDateChange,
  telegramAutoConfig,
  showTelegramScheduler = true,
  canEditTelegramConfig = true,
  onUpdateTelegramAutoConfig,
  onTriggerTelegramAutoSend,
  snapshotSyncState,
  onSyncSnapshotNow,
}: DailySummaryReportProps) {
  const [copied, setCopied] = useState(false);
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [viewMode, setViewMode] = useState<'by_staff' | 'by_page'>('by_staff');
  const [filterStaffId, setFilterStaffId] = useState<string>('all');
  const [filterPageId, setFilterPageId] = useState<string>('all');

  const staffMap = useMemo(
    () => new Map(staff.map((s) => [s.id, s])),
    [staff],
  );
  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);

  const dayEntries = useMemo(() => {
    return entries.filter((e) => {
      if (e.date !== selectedDate) return false;
      if (filterStaffId !== 'all' && e.staffId !== filterStaffId) return false;
      if (filterPageId !== 'all' && e.pageId !== filterPageId) return false;
      return true;
    });
  }, [entries, selectedDate, filterStaffId, filterPageId]);

  const aggregatedByPage = useMemo(() => {
    const map = new Map<string, AggregatedPageRow>();
    for (const e of dayEntries) {
      const key = `${e.staffId}__${e.pageId}`;
      const existing = map.get(key) ?? {
        key,
        staffId: e.staffId,
        pageId: e.pageId,
        staff: staffMap.get(e.staffId),
        page: pageMap.get(e.pageId),
        botAbandonedCount: 0,
        customerRepliedCount: 0,
        customerNoReplyCount: 0,
        staffSlowReplyCount: 0,
        commentImagePostedCount: 0,
        commentImageNotPostedCount: 0,
        notes: [],
        submissionCount: 0,
      };
      existing.botAbandonedCount += e.botAbandonedCount;
      existing.customerRepliedCount += e.customerRepliedCount;
      existing.customerNoReplyCount += e.customerNoReplyCount;
      existing.staffSlowReplyCount += e.staffSlowReplyCount;
      existing.commentImagePostedCount += e.commentImagePostedCount;
      existing.commentImageNotPostedCount += e.commentImageNotPostedCount;
      if (e.note && !existing.notes.includes(e.note)) {
        existing.notes.push(e.note);
      }
      existing.submissionCount += 1;
      map.set(key, existing);
    }
    return Array.from(map.values());
  }, [dayEntries, staffMap, pageMap]);

  const totals = useMemo(() => {
    return dayEntries.reduce(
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
  }, [dayEntries]);

  const staffGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        staff: StaffMember | undefined;
        items: AggregatedPageRow[];
        botAbandoned: number;
        replied: number;
        noReply: number;
        slowReply: number;
        commentPosted: number;
        commentMissed: number;
      }
    >();

    for (const row of aggregatedByPage) {
      const existing = groups.get(row.staffId) ?? {
        staff: row.staff,
        items: [],
        botAbandoned: 0,
        replied: 0,
        noReply: 0,
        slowReply: 0,
        commentPosted: 0,
        commentMissed: 0,
      };
      existing.items.push(row);
      existing.botAbandoned += row.botAbandonedCount;
      existing.replied += row.customerRepliedCount;
      existing.noReply += row.customerNoReplyCount;
      existing.slowReply += row.staffSlowReplyCount;
      existing.commentPosted += row.commentImagePostedCount;
      existing.commentMissed += row.commentImageNotPostedCount;
      groups.set(row.staffId, existing);
    }

    return Array.from(groups.values());
  }, [aggregatedByPage]);

  const handleCopyTelegramSummary = async () => {
    const lines: string[] = [
      `របាយការណ៍សង្ខេបប្រចាំថ្ងៃ (${selectedDate})`,
      `--------------------------------`,
      `សរុបរួមប្រចាំថ្ងៃ៖`,
      `- អតិថិជនតបឆាតចំនួន៖ ${totals.replied}`,
      `- អតិថិជនចុចឆាតបតចោលចំនួន៖ ${totals.botAbandoned}`,
      `- អតិថិជនមិនតបឆាតចំនួន៖ ${totals.noReply}`,
      `- បុគ្គលិកតបឆាតយឺតជាមួយអតិថិជនចំនួន៖ ${totals.slowReply}`,
      `- បានផុស Comment រូបភាព៖ ${totals.commentPosted} | មិនបានផុស៖ ${totals.commentMissed}`,
      ``,
      `លម្អិតតាមបុគ្គលិក និង Page លក់នីមួយៗ៖`,
    ];

    for (const group of staffGroups) {
      lines.push(`* ${group.staff?.name ?? 'បុគ្គលិក'} (${group.items.length} Page):`);
      for (const item of group.items) {
        const pageName = item.page?.name ?? 'Page';
        const noteSuffix = item.notes.length > 0 ? ` | ចំណាំ៖ ${item.notes.join('; ')}` : '';
        lines.push(
          `  - ${pageName}: តប ${item.customerRepliedCount} | បតចោល ${item.botAbandonedCount} | មិនតប ${item.customerNoReplyCount} | តបយឺត ${item.staffSlowReplyCount} | Comment រូប (${item.commentImagePostedCount}/${item.commentImageNotPostedCount})${noteSuffix}`,
        );
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'កាលបរិច្ឆេទ',
      'បុគ្គលិក',
      'Page លក់',
      'Platform',
      'អតិថិជនចុចឆាតបតចោលចំនួន',
      'អតិថិជនតបឆាតចំនួន',
      'អតិថិជនមិនតបឆាតចំនួន',
      'បុគ្គលិកតបឆាតយឺតជាមួយអតិថិជនចំនួន',
      'បុគ្គលិកបានផុស Comment រូបភាពក្នុង Page ចំនួន',
      'មិនបានផុស Comment រូបភាពក្នុង Page ចំនួន',
      'កំណត់ចំណាំបន្ថែម',
    ];
    const rows = aggregatedByPage.map((row) => [
      selectedDate,
      row.staff?.name ?? '',
      row.page?.name ?? '',
      row.page?.platform ?? '',
      row.botAbandonedCount,
      row.customerRepliedCount,
      row.customerNoReplyCount,
      row.staffSlowReplyCount,
      row.commentImagePostedCount,
      row.commentImageNotPostedCount,
      `"${row.notes.join('; ').replace(/"/g, '""')}"`,
    ].join(','));
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daily-page-report-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const totalCommentPosts = totals.commentPosted + totals.commentMissed;
  const commentComplianceRate =
    totalCommentPosts > 0
      ? Math.round((totals.commentPosted / totalCommentPosts) * 100)
      : 0;

  const dailyReportAlbum = useMemo<ReportAlbum | null>(() => {
    if (aggregatedByPage.length === 0) return null;
    const targetStaff =
      filterStaffId !== 'all'
        ? staffMap.get(filterStaffId)
        : {
            id: 'all',
            name: 'បុគ្គលិកទាំងអស់',
            role: '',
            phone: '',
            status: 'active' as const,
            createdAt: '',
          };

    return {
      albumKey: `daily_${selectedDate}_${filterStaffId}_${filterPageId}`,
      date: selectedDate,
      staffId: filterStaffId,
      staff: targetStaff,
      updatedAt: new Date().toISOString(),
      items: aggregatedByPage.map((row) => ({
        entry: {
          id: row.key,
          date: selectedDate,
          staffId: row.staffId,
          pageId: row.pageId,
          botAbandonedCount: row.botAbandonedCount,
          customerRepliedCount: row.customerRepliedCount,
          customerNoReplyCount: row.customerNoReplyCount,
          staffSlowReplyCount: row.staffSlowReplyCount,
          commentImagePostedCount: row.commentImagePostedCount,
          commentImageNotPostedCount: row.commentImageNotPostedCount,
          note: row.notes.join(' · '),
          updatedAt: new Date().toISOString(),
        },
        page: row.page,
        staff: row.staff,
      })),
      totals: {
        botAbandonedCount: totals.botAbandoned,
        customerRepliedCount: totals.replied,
        customerNoReplyCount: totals.noReply,
        staffSlowReplyCount: totals.slowReply,
        commentImagePostedCount: totals.commentPosted,
        commentImageNotPostedCount: totals.commentMissed,
      },
    };
  }, [
    aggregatedByPage,
    filterStaffId,
    filterPageId,
    staffMap,
    selectedDate,
    totals,
  ]);

  return (
    <div className="space-y-5">
      {/* Header & Filter/Export Toolbar */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              របាយការណ៍សង្ខេបប្រចាំថ្ងៃតាម Page លក់នីមួយៗ
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              សរុបលទ្ធផលបុគ្គលិកម្នាក់ៗ និងបង្ហាញដាច់ដោយឡែកតាម Page លក់ផ្សេងៗគ្នា
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTelegramSummary()}
              disabled={aggregatedByPage.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">បានចម្លង!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>ចម្លងរបាយការណ៍ Telegram</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => dailyReportAlbum && void exportAlbumToPng(dailyReportAlbum, 3)}
              disabled={!dailyReportAlbum}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ImageIcon className="h-3.5 w-3.5 text-indigo-700" />
              <span>ទាញយក PNG កម្រិតច្បាស់</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTelegramModal(true)}
              disabled={!dailyReportAlbum}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>ផ្ញើទៅ Telegram Group (PNG)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={aggregatedByPage.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ទាញយក CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>បោះពុម្ព</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('by_staff')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'by_staff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              បែងចែកតាមបុគ្គលិក → Page
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by_page')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'by_page'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              បង្ហាញតាម Page លក់នីមួយៗ
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <select
              value={filterStaffId}
              onChange={(e) => setFilterStaffId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <option value="all">បុគ្គលិកទាំងអស់</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={filterPageId}
              onChange={(e) => setFilterPageId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <option value="all">Page លក់ទាំងអស់</option>
              {pages.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name} ({pg.platform})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Server-side & Vercel Automatic Telegram PNG Scheduler */}
      {showTelegramScheduler && (
        <div className="no-print">
          <TelegramAutoSettingsCard
            config={telegramAutoConfig}
            selectedDate={selectedDate}
            canEditConfig={canEditTelegramConfig}
            onUpdateConfig={onUpdateTelegramAutoConfig}
            onTriggerAutoSend={onTriggerTelegramAutoSend}
            snapshotSyncState={snapshotSyncState}
            onSyncSnapshotNow={onSyncSnapshotNow}
          />
        </div>
      )}

      {/* Executive Summary Grid */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">អតិថិជនតប · មិនតបឆាត</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
            {totals.replied}{' '}
            <span className="text-sm font-normal text-slate-400">/</span>{' '}
            <span className="text-slate-700">{totals.noReply}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            អតិថិជនឆ្លើយតប និងមិនតបឆាត
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">អតិថិជនចុចឆាតបតចោល</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700">
            {totals.botAbandoned}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            ចុចចូល Chatbot រួចបិទចោល
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">បុគ្គលិកតបឆាតយឺត</div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              totals.slowReply > 5 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {totals.slowReply}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            ករណីឆ្លើយតបយឺតក្នុងថ្ងៃ
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Comment រូបភាពក្នុង Page</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-indigo-700">
            {commentComplianceRate}%
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            បានផុស {totals.commentPosted} · មិនបានផុស {totals.commentMissed}
          </div>
        </div>
      </div>

      {/* Report Body */}
      {aggregatedByPage.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          មិនទាន់មានរបាយការណ៍សម្រាប់ថ្ងៃ {selectedDate} តាមតម្រងដែលបានជ្រើសរើសនៅឡើយទេ។
        </div>
      ) : viewMode === 'by_staff' ? (
        <div className="space-y-4">
          {staffGroups.map((group) => (
            <div
              key={group.staff?.id ?? 'unknown'}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {group.staff?.name ?? 'បុគ្គលិក'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {group.staff?.role} · រាយការណ៍ {group.items.length} Page លក់
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-slate-700">
                  <span>តបឆាត៖ {group.replied}</span>
                  <span aria-hidden="true">·</span>
                  <span>បតចោល៖ {group.botAbandoned}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      group.slowReply > 0 ? 'font-semibold text-rose-700' : ''
                    }
                  >
                    តបយឺត៖ {group.slowReply}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-indigo-700">
                    Comment រូប៖ បាន {group.commentPosted} / អត់ {group.commentMissed}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                      <th className="px-5 py-2.5">Page លក់</th>
                      <th className="px-3 py-2.5 text-right">ឆាតបតចោល</th>
                      <th className="px-3 py-2.5 text-right">អតិថិជនតប</th>
                      <th className="px-3 py-2.5 text-right">មិនតបឆាត</th>
                      <th className="px-3 py-2.5 text-right">បុគ្គលិកតបយឺត</th>
                      <th className="px-3 py-2.5 text-right">បានផុសរូប Comment</th>
                      <th className="px-3 py-2.5 text-right">មិនបានផុសរូប</th>
                      <th className="px-5 py-2.5">កំណត់ចំណាំបន្ថែម</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {group.items.map((item) => (
                      <tr key={item.key}>
                        <td className="px-5 py-3">
                          <div className="font-semibold text-slate-900">
                            {item.page?.name ?? 'Page'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.page?.platform}
                            {item.submissionCount > 1
                              ? ` · បញ្ចូល ${item.submissionCount} ដង`
                              : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700">
                          {item.botAbandonedCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                          {item.customerRepliedCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                          {item.customerNoReplyCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-rose-700">
                          {item.staffSlowReplyCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {item.commentImagePostedCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-rose-700">
                          {item.commentImageNotPostedCount}
                        </td>
                        <td className="px-5 py-3 text-[11px] text-slate-600">
                          {item.notes.length > 0 ? item.notes.join(' · ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Per-Page Dedicated Flat Table View */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-5 py-3">Page លក់ · បុគ្គលិកកាន់</th>
                  <th className="px-3 py-3 text-right">ឆាតបតចោល</th>
                  <th className="px-3 py-3 text-right">អតិថិជនតប</th>
                  <th className="px-3 py-3 text-right">មិនតបឆាត</th>
                  <th className="px-3 py-3 text-right">បុគ្គលិកតបយឺត</th>
                  <th className="px-3 py-3 text-right">បានផុសរូប Comment</th>
                  <th className="px-3 py-3 text-right">មិនបានផុសរូប</th>
                  <th className="px-5 py-3">កំណត់ចំណាំបន្ថែម</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aggregatedByPage.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">
                        {item.page?.name ?? 'Page'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.staff?.name ?? 'បុគ្គលិក'} · {item.page?.platform}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700">
                      {item.botAbandonedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      {item.customerRepliedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                      {item.customerNoReplyCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-rose-700">
                      {item.staffSlowReplyCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700">
                      {item.commentImagePostedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-rose-700">
                      {item.commentImageNotPostedCount}
                    </td>
                    <td className="px-5 py-3 text-[11px] text-slate-600">
                      {item.notes.length > 0 ? item.notes.join(' · ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showTelegramModal && dailyReportAlbum && (
        <TelegramShareModal
          album={dailyReportAlbum}
          onClose={() => setShowTelegramModal(false)}
        />
      )}
    </div>
  );
}

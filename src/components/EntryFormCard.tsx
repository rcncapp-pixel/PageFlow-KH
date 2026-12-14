import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Minus, Plus, X } from 'lucide-react';
import type { DailyPageMetric, SalesPage, StaffMember } from '../types.ts';
import type {
  BatchEntryInput,
  BatchEntryItemInput,
  EntryInput,
} from '../hooks/useRealtimeStore.ts';

interface EntryFormCardProps {
  staff: StaffMember[];
  pages: SalesPage[];
  entries: DailyPageMetric[];
  editingEntry?: DailyPageMetric | null;
  defaultDate: string;
  onSubmitSingle: (input: EntryInput, editId?: string) => Promise<void>;
  onSubmitBatch: (input: BatchEntryInput) => Promise<void>;
  onCancel?: () => void;
  mode?: 'inline' | 'modal';
}

interface PageDraft {
  botAbandonedCount: number;
  customerRepliedCount: number;
  customerNoReplyCount: number;
  staffSlowReplyCount: number;
  commentImagePostedCount: number;
  commentImageNotPostedCount: number;
  note: string;
}

const EMPTY_DRAFT: PageDraft = {
  botAbandonedCount: 0,
  customerRepliedCount: 0,
  customerNoReplyCount: 0,
  staffSlowReplyCount: 0,
  commentImagePostedCount: 0,
  commentImageNotPostedCount: 0,
  note: '',
};

interface CounterFieldProps {
  label: string;
  hint: string;
  value: number;
  beforeValue?: number;
  showBeforeAfter?: boolean;
  onChange: (val: number) => void;
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose';
}

function CounterField({
  label,
  hint,
  value,
  beforeValue = 0,
  showBeforeAfter = false,
  onChange,
  tone = 'neutral',
}: CounterFieldProps) {
  const toneBorder =
    tone === 'emerald'
      ? 'focus-within:border-emerald-500'
      : tone === 'amber'
        ? 'focus-within:border-amber-500'
        : tone === 'rose'
          ? 'focus-within:border-rose-500'
          : 'focus-within:border-indigo-500';

  const afterValue = beforeValue + value;

  return (
    <div
      className={`flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 transition-colors ${toneBorder}`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <label className="block text-[12px] font-semibold leading-snug text-slate-900">
            {label}
          </label>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>
      </div>

      <div className="flex items-center justify-between gap-1.5 pt-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-2 focus-visible:outline-indigo-600"
          aria-label={`ដក 1 ${label}`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          type="number"
          min={0}
          value={value}
          onChange={(e) => {
            const parsed = parseInt(e.target.value, 10);
            onChange(Number.isNaN(parsed) || parsed < 0 ? 0 : parsed);
          }}
          className="h-9 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-2 focus-visible:outline-indigo-600"
          aria-label={`បូក 1 ${label}`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {showBeforeAfter && (
        <div className="flex items-center justify-between border-t border-slate-100 pt-1.5 font-mono text-[11px] tabular-nums text-slate-500">
          <span>មុន៖ {beforeValue}</span>
          <span className={value > 0 ? 'font-semibold text-indigo-700' : ''}>
            ក្រោយបន្ថែម៖ {afterValue}
          </span>
        </div>
      )}
    </div>
  );
}

export function EntryFormCard({
  staff,
  pages,
  entries,
  editingEntry,
  defaultDate,
  onSubmitSingle,
  onSubmitBatch,
  onCancel,
  mode = 'inline',
}: EntryFormCardProps) {
  const isEditMode = Boolean(editingEntry);

  const [date, setDate] = useState(editingEntry?.date ?? defaultDate);
  const [staffId, setStaffId] = useState(
    editingEntry?.staffId ?? staff[0]?.id ?? '',
  );
  const [showAllPagesPool, setShowAllPagesPool] = useState(false);

  // Selected page IDs for multi-page batch submission
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  // Per-page draft state keyed by pageId
  const [draftsByPage, setDraftsByPage] = useState<Record<string, PageDraft>>({});

  // Single edit state
  const [editPageId, setEditPageId] = useState(editingEntry?.pageId ?? '');
  const [editDraft, setEditDraft] = useState<PageDraft>(EMPTY_DRAFT);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const assignedPages = useMemo(
    () => pages.filter((p) => p.staffId === staffId),
    [pages, staffId],
  );

  const availablePages = useMemo(() => {
    if (showAllPagesPool || assignedPages.length === 0) return pages;
    return assignedPages;
  }, [showAllPagesPool, assignedPages, pages]);

  // Existing day totals BEFORE adding, grouped per pageId on the selected date
  const beforeTotalsByPage = useMemo(() => {
    const map = new Map<
      string,
      {
        botAbandonedCount: number;
        customerRepliedCount: number;
        customerNoReplyCount: number;
        staffSlowReplyCount: number;
        commentImagePostedCount: number;
        commentImageNotPostedCount: number;
        logsCount: number;
      }
    >();

    for (const entry of entries) {
      if (entry.date !== date) continue;
      const cur = map.get(entry.pageId) ?? {
        botAbandonedCount: 0,
        customerRepliedCount: 0,
        customerNoReplyCount: 0,
        staffSlowReplyCount: 0,
        commentImagePostedCount: 0,
        commentImageNotPostedCount: 0,
        logsCount: 0,
      };
      cur.botAbandonedCount += entry.botAbandonedCount;
      cur.customerRepliedCount += entry.customerRepliedCount;
      cur.customerNoReplyCount += entry.customerNoReplyCount;
      cur.staffSlowReplyCount += entry.staffSlowReplyCount;
      cur.commentImagePostedCount += entry.commentImagePostedCount;
      cur.commentImageNotPostedCount += entry.commentImageNotPostedCount;
      cur.logsCount += 1;
      map.set(entry.pageId, cur);
    }
    return map;
  }, [entries, date]);

  useEffect(() => {
    if (editingEntry) {
      setDate(editingEntry.date);
      setStaffId(editingEntry.staffId);
      setEditPageId(editingEntry.pageId);
      setEditDraft({
        botAbandonedCount: editingEntry.botAbandonedCount,
        customerRepliedCount: editingEntry.customerRepliedCount,
        customerNoReplyCount: editingEntry.customerNoReplyCount,
        staffSlowReplyCount: editingEntry.staffSlowReplyCount,
        commentImagePostedCount: editingEntry.commentImagePostedCount,
        commentImageNotPostedCount: editingEntry.commentImageNotPostedCount,
        note: editingEntry.note,
      });
    }
  }, [editingEntry]);

  useEffect(() => {
    if (!staffId && staff.length > 0) {
      setStaffId(staff[0].id);
    }
  }, [staff, staffId]);

  // Whenever staffId changes in Add mode, auto-select all pages managed by that staff member
  useEffect(() => {
    if (isEditMode) return;
    const ownedIds = pages
      .filter((p) => p.staffId === staffId)
      .map((p) => p.id);
    const initialIds =
      ownedIds.length > 0 ? ownedIds : pages.slice(0, 1).map((p) => p.id);
    setSelectedPageIds(initialIds);
  }, [staffId, pages, isEditMode]);

  const getDraft = (pageId: string): PageDraft =>
    draftsByPage[pageId] ?? EMPTY_DRAFT;

  const updatePageDraft = (
    pageId: string,
    patch: Partial<PageDraft>,
  ) => {
    setDraftsByPage((prev) => ({
      ...prev,
      [pageId]: {
        ...(prev[pageId] ?? EMPTY_DRAFT),
        ...patch,
      },
    }));
  };

  const togglePageSelection = (pageId: string) => {
    setSelectedPageIds((prev) =>
      prev.includes(pageId)
        ? prev.filter((id) => id !== pageId)
        : [...prev, pageId],
    );
  };

  const selectAllAvailablePages = () => {
    setSelectedPageIds(availablePages.map((p) => p.id));
  };

  const clearAllAvailablePages = () => {
    setSelectedPageIds([]);
  };

  const selectedPagesList = useMemo(
    () =>
      selectedPageIds
        .map((id) => pages.find((p) => p.id === id))
        .filter((p): p is SalesPage => Boolean(p)),
    [selectedPageIds, pages],
  );

  const batchSummary = useMemo(() => {
    return selectedPagesList.reduce(
      (acc, pg) => {
        const d = draftsByPage[pg.id] ?? EMPTY_DRAFT;
        return {
          newBotAbandoned: acc.newBotAbandoned + d.botAbandonedCount,
          newReplied: acc.newReplied + d.customerRepliedCount,
          newNoReply: acc.newNoReply + d.customerNoReplyCount,
          newSlowReply: acc.newSlowReply + d.staffSlowReplyCount,
          newCommentPosted: acc.newCommentPosted + d.commentImagePostedCount,
          newCommentMissed: acc.newCommentMissed + d.commentImageNotPostedCount,
        };
      },
      {
        newBotAbandoned: 0,
        newReplied: 0,
        newNoReply: 0,
        newSlowReply: 0,
        newCommentPosted: 0,
        newCommentMissed: 0,
      },
    );
  }, [selectedPagesList, draftsByPage]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!staffId) {
      setFormError('សូមជ្រើសរើសបុគ្គលិកជាមុនសិន។');
      return;
    }

    setSubmitting(true);
    try {
      if (isEditMode && editingEntry) {
        if (!editPageId) {
          setFormError('សូមជ្រើសរើស Page លក់។');
          setSubmitting(false);
          return;
        }
        await onSubmitSingle(
          {
            date,
            staffId,
            pageId: editPageId,
            ...editDraft,
          },
          editingEntry.id,
        );
        setSavedToast('បានកែប្រែទិន្នន័យ Page ដោយជោគជ័យ!');
      } else {
        if (selectedPagesList.length === 0) {
          setFormError('សូមជ្រើសរើសយ៉ាងហោចណាស់ ១ Page លក់ដើម្បីបញ្ចូលទិន្នន័យ។');
          setSubmitting(false);
          return;
        }

        const items: BatchEntryItemInput[] = selectedPagesList.map((pg) => {
          const d = getDraft(pg.id);
          return {
            pageId: pg.id,
            botAbandonedCount: d.botAbandonedCount,
            customerRepliedCount: d.customerRepliedCount,
            customerNoReplyCount: d.customerNoReplyCount,
            staffSlowReplyCount: d.staffSlowReplyCount,
            commentImagePostedCount: d.commentImagePostedCount,
            commentImageNotPostedCount: d.commentImageNotPostedCount,
            note: d.note,
          };
        });

        await onSubmitBatch({
          date,
          staffId,
          items,
        });

        // Reset drafts for submitted pages
        setDraftsByPage((prev) => {
          const next = { ...prev };
          for (const pg of selectedPagesList) {
            delete next[pg.id];
          }
          return next;
        });
        setSavedToast(
          `បានរក្សាទុកទិន្នន័យសម្រាប់ ${selectedPagesList.length} Page និងផ្សាយ Real-Time រួចរាល់!`,
        );
      }

      window.setTimeout(() => setSavedToast(null), 3000);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'មិនអាចរក្សាទុកទិន្នន័យបានទេ។',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedStaffName =
    staff.find((s) => s.id === staffId)?.name ?? 'បុគ្គលិក';

  const isModal = mode === 'modal';

  return (
    <form
      onSubmit={handleFormSubmit}
      className={
        isModal
          ? 'flex max-h-[92vh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white'
          : 'rounded-xl border border-slate-200 bg-white p-5 sm:p-6'
      }
    >
      {/* Header */}
      <div
        className={`flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 ${
          isModal ? 'shrink-0 bg-white px-5 py-4 sm:px-6' : 'pb-4'
        }`}
      >
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isEditMode
              ? 'កែសម្រួល Form Card ទិន្នន័យ Page'
              : 'Form Card ជ្រើសរើស Page លក់ដើម្បីបញ្ចូលទិន្នន័យ (អាចធីកច្រើន Page ព្រមគ្នា)'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEditMode
              ? 'កែសម្រួលស្ថិតិសម្រាប់ Page នេះ'
              : 'ជ្រើសរើសបុគ្គលិក និងធីក Page លក់ទាំងអស់ដែលគាត់កាន់ ដើម្បីបំពេញទិន្នន័យក្នុងពេលតែមួយ ជាមួយការប្រៀបធៀបមុន និងក្រោយពេលបន្ថែម'}
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
          {!isEditMode && (
            <span>
              បានជ្រើស៖{' '}
              <strong className="font-mono text-indigo-700">
                {selectedPagesList.length} Page
              </strong>
            </span>
          )}
          {isModal && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              aria-label="បិទផ្ទាំង"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body (modal) or standard body */}
      <div className={isModal ? 'flex-1 overflow-y-auto px-5 py-4 sm:px-6' : ''}>

      {formError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          {formError}
        </div>
      )}

      {savedToast && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Top Selection Row: Date + Staff + (Single Page in Edit mode OR Multi-Page Toggle in Add mode) */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            កាលបរិច្ឆេទ
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            បុគ្គលិកកាន់ Page
          </label>
          <select
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
            required
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            {staff.length === 0 && <option value="">មិនទាន់មានបុគ្គលិក</option>}
            {staff.map((member) => {
              const count = pages.filter((p) => p.staffId === member.id).length;
              return (
                <option key={member.id} value={member.id}>
                  {member.name} ({count} Page)
                </option>
              );
            })}
          </select>
        </div>

        {isEditMode ? (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Page លក់
            </label>
            <select
              value={editPageId}
              onChange={(e) => setEditPageId(e.target.value)}
              required
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              {pages.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name} ({pg.platform})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex flex-col justify-end">
            <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700">
              <span className="truncate font-medium">
                {selectedStaffName} កាន់ {assignedPages.length} Page
              </span>
              <button
                type="button"
                onClick={() => setShowAllPagesPool((v) => !v)}
                className="font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0"
              >
                {showAllPagesPool
                  ? 'បង្ហាញតែ Page គាត់'
                  : `+ បង្ហាញ Page ទាំងអស់ (${pages.length})`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Multi-Page Selector Checklist (Add Mode) */}
      {!isEditMode && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Layers className="h-3.5 w-3.5 text-indigo-600" />
              <span>
                ជ្រើសរើស Page លក់ដើម្បីបញ្ចូលទិន្នន័យ (អាចធីកច្រើន Page ព្រមគ្នា)
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={selectAllAvailablePages}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
              >
                ជ្រើសរើសទាំងអស់ ({availablePages.length})
              </button>
              {selectedPageIds.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllAvailablePages}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap"
                >
                  ដកការធីកទាំងអស់
                </button>
              )}
            </div>
          </div>

          {availablePages.length === 0 ? (
            <p className="text-xs text-slate-500">
              មិនទាន់មាន Page លក់សម្រាប់បុគ្គលិកនេះទេ។ សូមបន្ថែម Page ក្នុងផ្នែក «បុគ្គលិក &amp; Page លក់»។
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {availablePages.map((pg) => {
                const checked = selectedPageIds.includes(pg.id);
                const before = beforeTotalsByPage.get(pg.id);
                const ownerName =
                  showAllPagesPool && pg.staffId !== staffId
                    ? staff.find((s) => s.id === pg.staffId)?.name
                    : undefined;
                return (
                  <label
                    key={pg.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-indigo-500 bg-white text-slate-900 shadow-2xs'
                        : 'border-slate-200 bg-white/60 text-slate-600 hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePageSelection(pg.id)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{pg.name}</div>
                        <div className="truncate text-[11px] text-slate-500">
                          {pg.platform}
                          {ownerName ? ` · ${ownerName}` : ''}
                          {before
                            ? ` · ថ្ងៃនេះមាន ${before.logsCount} កំណត់ត្រា`
                            : ' · មិនទាន់មានទិន្នន័យថ្ងៃនេះ'}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Single Edit Form Fields */}
      {isEditMode ? (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <CounterField
              label="អតិថិជនចុចឆាតបតចោលចំនួន"
              hint="ចុចចូល Chatbot រួចបិទចោលមិនបន្ត"
              value={editDraft.botAbandonedCount}
              onChange={(v) =>
                setEditDraft((prev) => ({ ...prev, botAbandonedCount: v }))
              }
              tone="amber"
            />
            <CounterField
              label="អតិថិជនតបឆាតចំនួន"
              hint="អតិថិជនឆ្លើយតបសារជាមួយបុគ្គលិក"
              value={editDraft.customerRepliedCount}
              onChange={(v) =>
                setEditDraft((prev) => ({ ...prev, customerRepliedCount: v }))
              }
              tone="emerald"
            />
            <CounterField
              label="អតិថិជនមិនតបឆាតចំនួន"
              hint="បុគ្គលិកសួរនាំ តែអតិថិជនអត់តបវិញ"
              value={editDraft.customerNoReplyCount}
              onChange={(v) =>
                setEditDraft((prev) => ({ ...prev, customerNoReplyCount: v }))
              }
              tone="neutral"
            />
            <CounterField
              label="បុគ្គលិកតបឆាតយឺតជាមួយអតិថិជនចំនួន"
              hint="ករណីបុគ្គលិកឆ្លើយតបយឺតយ៉ាវ"
              value={editDraft.staffSlowReplyCount}
              onChange={(v) =>
                setEditDraft((prev) => ({ ...prev, staffSlowReplyCount: v }))
              }
              tone="rose"
            />
            <CounterField
              label="បុគ្គលិកបានផុស Comment រូបភាពក្នុង Page ចំនួន"
              hint="ចំនួនផុសដែលបានដាក់រូបភាពក្នុង Comment"
              value={editDraft.commentImagePostedCount}
              onChange={(v) =>
                setEditDraft((prev) => ({
                  ...prev,
                  commentImagePostedCount: v,
                }))
              }
              tone="emerald"
            />
            <CounterField
              label="មិនបានផុស Comment រូបភាពក្នុង Page ចំនួន"
              hint="ចំនួនផុសដែលខ្វះរូបភាពក្នុង Comment"
              value={editDraft.commentImageNotPostedCount}
              onChange={(v) =>
                setEditDraft((prev) => ({
                  ...prev,
                  commentImageNotPostedCount: v,
                }))
              }
              tone="rose"
            />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              កំណត់ចំណាំបន្ថែម
            </label>
            <input
              type="text"
              maxLength={500}
              value={editDraft.note}
              onChange={(e) =>
                setEditDraft((prev) => ({ ...prev, note: e.target.value }))
              }
              placeholder="ឧ. ម៉ោងមមាញឹក ឬបញ្ហាឆាតបត..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      ) : (
        /* Multi-Page Sections (One Per Selected Page) with Before vs After Preview */
        <div className="mt-5 space-y-5">
          {selectedPagesList.map((pg, idx) => {
            const draft = getDraft(pg.id);
            const before = beforeTotalsByPage.get(pg.id);

            return (
              <div
                key={pg.id}
                className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5"
              >
                {/* Page Header + Before/After Summary Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {idx + 1}. {pg.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {pg.platform}
                      {pg.category ? ` · ${pg.category}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-slate-600">
                    <span>
                      មុនបន្ថែម ({date})៖{' '}
                      <strong className="text-slate-800">
                        តប {before?.customerRepliedCount ?? 0} · Comment{' '}
                        {before?.commentImagePostedCount ?? 0}
                      </strong>
                    </span>
                    <span aria-hidden="true">→</span>
                    <span className="font-semibold text-indigo-700">
                      ក្រោយបន្ថែម៖ តប{' '}
                      {(before?.customerRepliedCount ?? 0) +
                        draft.customerRepliedCount}{' '}
                      · Comment{' '}
                      {(before?.commentImagePostedCount ?? 0) +
                        draft.commentImagePostedCount}
                    </span>
                  </div>
                </div>

                {/* 6 Required Tracking Metrics */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <CounterField
                    label="អតិថិជនចុចឆាតបតចោលចំនួន"
                    hint="ចុចចូល Chatbot រួចបិទចោល"
                    value={draft.botAbandonedCount}
                    beforeValue={before?.botAbandonedCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { botAbandonedCount: v })
                    }
                    tone="amber"
                  />
                  <CounterField
                    label="អតិថិជនតបឆាតចំនួន"
                    hint="អតិថិជនឆ្លើយតបសារជាមួយបុគ្គលិក"
                    value={draft.customerRepliedCount}
                    beforeValue={before?.customerRepliedCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { customerRepliedCount: v })
                    }
                    tone="emerald"
                  />
                  <CounterField
                    label="អតិថិជនមិនតបឆាតចំនួន"
                    hint="បុគ្គលិកសួរនាំ តែអតិថិជនអត់តប"
                    value={draft.customerNoReplyCount}
                    beforeValue={before?.customerNoReplyCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { customerNoReplyCount: v })
                    }
                    tone="neutral"
                  />
                  <CounterField
                    label="បុគ្គលិកតបឆាតយឺតជាមួយអតិថិជនចំនួន"
                    hint="ករណីបុគ្គលិកឆ្លើយតបយឺតយ៉ាវ"
                    value={draft.staffSlowReplyCount}
                    beforeValue={before?.staffSlowReplyCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { staffSlowReplyCount: v })
                    }
                    tone="rose"
                  />
                  <CounterField
                    label="បុគ្គលិកបានផុស Comment រូបភាពក្នុង Page ចំនួន"
                    hint="ចំនួនផុសដែលបានដាក់រូបភាព"
                    value={draft.commentImagePostedCount}
                    beforeValue={before?.commentImagePostedCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { commentImagePostedCount: v })
                    }
                    tone="emerald"
                  />
                  <CounterField
                    label="មិនបានផុស Comment រូបភាពក្នុង Page ចំនួន"
                    hint="ចំនួនផុសដែលខ្វះរូបភាព"
                    value={draft.commentImageNotPostedCount}
                    beforeValue={before?.commentImageNotPostedCount ?? 0}
                    showBeforeAfter
                    onChange={(v) =>
                      updatePageDraft(pg.id, { commentImageNotPostedCount: v })
                    }
                    tone="rose"
                  />
                </div>

                {/* Note per specific Page */}
                <div className="mt-3.5">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    កំណត់ចំណាំបន្ថែម ({pg.name})
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={draft.note}
                    onChange={(e) =>
                      updatePageDraft(pg.id, { note: e.target.value })
                    }
                    placeholder={`កំណត់ចំណាំសម្រាប់ ${pg.name}...`}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      </div>

      {/* Batch Summary + Submit Footer */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 ${
          isModal
            ? 'shrink-0 bg-slate-50/90 px-5 py-3.5 sm:px-6'
            : 'mt-5 pt-4'
        }`}
      >
        {!isEditMode ? (
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-slate-600">
            <span>
              សរុបបន្ថែមថ្មី៖{' '}
              <strong className="text-slate-900">
                តប {batchSummary.newReplied}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>បតចោល {batchSummary.newBotAbandoned}</span>
            <span aria-hidden="true">·</span>
            <span>មិនតប {batchSummary.newNoReply}</span>
            <span aria-hidden="true">·</span>
            <span>តបយឺត {batchSummary.newSlowReply}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-indigo-700">
              Comment រូប {batchSummary.newCommentPosted}/{batchSummary.newCommentMissed}
            </span>
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              បោះបង់
            </button>
          )}
          <button
            type="submit"
            disabled={
              submitting ||
              !staffId ||
              (isEditMode ? !editPageId : selectedPagesList.length === 0)
            }
            className="h-10 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting
              ? 'កំពុងរក្សាទុក...'
              : isEditMode
                ? 'រក្សាទុកការកែប្រែ'
                : `រក្សាទុកទិន្នន័យ (${selectedPagesList.length} Page)`}
          </button>
        </div>
      </div>
    </form>
  );
}

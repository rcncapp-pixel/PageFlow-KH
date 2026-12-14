import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Eye,
  RefreshCw,
  Send,
  Settings2,
} from 'lucide-react';
import type {
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
} from '../types.ts';
import type { SnapshotSyncState } from '../hooks/useRealtimeStore.ts';

interface TelegramAutoSettingsCardProps {
  config: TelegramAutoScheduleConfig | undefined;
  selectedDate: string;
  canEditConfig?: boolean;
  onUpdateConfig: (
    patch: Partial<TelegramAutoScheduleConfig>,
  ) => Promise<TelegramAutoScheduleConfig>;
  onTriggerAutoSend: (options?: {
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

const DEFAULT_CONFIG: TelegramAutoScheduleConfig = {
  enabled: false,
  sendTime: '20:00',
  mode: 'per_staff',
  scale: 3,
  sendOnSubmit: false,
  skipIfEmpty: true,
};

export function TelegramAutoSettingsCard({
  config,
  selectedDate,
  canEditConfig = true,
  onUpdateConfig,
  onTriggerAutoSend,
  snapshotSyncState,
  onSyncSnapshotNow,
}: TelegramAutoSettingsCardProps) {
  const effective = config ?? DEFAULT_CONFIG;
  const [expanded, setExpanded] = useState(false);
  const [botConfigured, setBotConfigured] = useState<boolean | null>(null);
  const [snapshotBackendConfigured, setSnapshotBackendConfigured] = useState<
    boolean | null
  >(null);
  const [snapshotBackendName, setSnapshotBackendName] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [sendingNow, setSendingNow] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedScheduleCron, setCopiedScheduleCron] = useState(false);
  const [copiedVercelCron, setCopiedVercelCron] = useState(false);
  const [showServerPreview, setShowServerPreview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/telegram/status')
      .then((r) => r.json())
      .then(
        (json: {
          configured?: boolean;
          snapshotStorage?: { configured?: boolean; backend?: string };
        }) => {
          if (cancelled) return;
          setBotConfigured(Boolean(json.configured));
          if (json.snapshotStorage) {
            setSnapshotBackendConfigured(
              Boolean(json.snapshotStorage.configured),
            );
            setSnapshotBackendName(json.snapshotStorage.backend ?? '');
          }
        },
      )
      .catch(() => {
        if (!cancelled) setBotConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePatch = async (patch: Partial<TelegramAutoScheduleConfig>) => {
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onUpdateConfig(patch);
      setStatusMessage('បានរក្សាទុកការកំណត់ផ្ញើស្វ័យប្រវត្តិរួចរាល់!');
      window.setTimeout(() => setStatusMessage(null), 2500);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'មិនអាចរក្សាទុកការកំណត់បានទេ។',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSendNow = async () => {
    setSendingNow(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await onTriggerAutoSend({
        date: selectedDate,
        mode: effective.mode,
        scale: effective.scale,
      });
      setStatusMessage(res.summary);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ការផ្ញើស្វ័យប្រវត្តិបរាជ័យ។',
      );
    } finally {
      setSendingNow(false);
    }
  };

  const handleManualSync = async () => {
    if (!onSyncSnapshotNow) return;
    setSyncingNow(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await onSyncSnapshotNow();
      if (res.persisted) {
        setStatusMessage(
          'បាន Sync ទិន្នន័យចុងក្រោយទៅកាន់ Server សម្រាប់ Vercel Cron ដោយជោគជ័យ!',
        );
      } else {
        setErrorMessage(
          'មិនទាន់ភ្ជាប់ Cloud Snapshot Storage (KV_REST_API_URL / BLOB_READ_WRITE_TOKEN / PAGEFLOW_API_URL) លើ Vercel ទេ។',
        );
      }
    } finally {
      setSyncingNow(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const vercelDailyCronUrl = origin
    ? `${origin}/api/cron/telegram-report`
    : '/api/cron/telegram-report';
  const scheduleCheckCronUrl = origin
    ? `${origin}/api/cron/telegram-report?checkSchedule=1`
    : '/api/cron/telegram-report?checkSchedule=1';

  const handleCopyScheduleCron = async () => {
    try {
      await navigator.clipboard.writeText(scheduleCheckCronUrl);
      setCopiedScheduleCron(true);
      window.setTimeout(() => setCopiedScheduleCron(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyVercelCron = async () => {
    try {
      await navigator.clipboard.writeText(vercelDailyCronUrl);
      setCopiedVercelCron(true);
      window.setTimeout(() => setCopiedVercelCron(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const previewUrl = `/api/telegram/preview.png?date=${encodeURIComponent(
    selectedDate,
  )}&mode=${effective.mode}&scale=${effective.scale}&t=${encodeURIComponent(
    effective.lastSentAt ?? '0',
  )}`;

  const hasCloudSync =
    snapshotSyncState?.status === 'persisted' ||
    snapshotBackendConfigured === true;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                ផ្ញើរបាយការណ៍ទៅ Telegram Group ជា PNG កម្រិតច្បាស់ដោយស្វ័យប្រវត្តិ
              </h3>
              <span className="text-xs font-medium text-slate-500">
                ·{' '}
                {effective.enabled
                  ? `បើកដំណើរការ (${effective.sendTime} ម៉ោងកម្ពុជា)`
                  : 'កំពុងបិទ'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              ផ្ញើស្វ័យប្រវត្តិដល់ម៉ោងកំណត់ (ពេលបើក Tab នេះ ឬតាម Vercel Cron + External Cron ពេលបិទ Browser) ជា PNG 3x Ultra-HD
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
            <input
              type="checkbox"
              checked={effective.enabled}
              disabled={saving || !canEditConfig}
              onChange={(e) => void handlePatch({ enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>បើកផ្ញើស្វ័យប្រវត្តិ</span>
          </label>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>{expanded ? 'បង្រួមការកំណត់' : 'កំណត់ម៉ោង និង Vercel Cron'}</span>
          </button>
        </div>
      </div>

      {/* Expanded Configuration Panel */}
      {expanded && (
        <div className="space-y-4 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
          {botConfigured === false && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
            >
              សូមកំណត់ <strong className="font-mono">TELEGRAM_BOT_TOKEN</strong> និង{' '}
              <strong className="font-mono">TELEGRAM_CHAT_ID</strong> នៅក្នុងផ្ទាំង Secrets
              របស់ម៉ាស៊ីនមេ ឬ Vercel Environment Variables ដើម្បីឲ្យផ្ញើ PNG ទៅ Telegram Group ដោយស្វ័យប្រវត្តិបាន។
            </div>
          )}

          {snapshotBackendConfigured === false && (
            <div
              role="note"
              className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-950"
            >
              <strong>ចំណាំសម្រាប់ការផ្ញើពេលបិទ Browser លើ Vercel៖</strong> ដោយសារទិន្នន័យរក្សាទុកក្នុង Cloud Firestore ផ្ទាល់ ដើម្បីឲ្យ Vercel Cron អានទិន្នន័យបានពេលបិទ Browser សូមភ្ជាប់{' '}
              <strong className="font-mono">Vercel KV / Upstash Redis</strong> (ឬ{' '}
              <strong className="font-mono">Vercel Blob</strong> ឬ{' '}
              <strong className="font-mono">PAGEFLOW_API_URL</strong>) នៅក្នុង Vercel Project Settings → Storage / Environment Variables។ (ពេលបើក Tab នេះទុក ប្រព័ន្ធនឹងផ្ញើតាមម៉ោងកំណត់ដោយស្វ័យប្រវត្តិភ្លាមៗ!)
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                ម៉ោងផ្ញើប្រចាំថ្ងៃ (ម៉ោងកម្ពុជា UTC+7)
              </label>
              <input
                type="time"
                value={effective.sendTime}
                disabled={saving || !canEditConfig}
                onChange={(e) => {
                  if (e.target.value) {
                    void handlePatch({ sendTime: e.target.value });
                  }
                }}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                ទម្រង់ផ្ញើរបាយការណ៍ PNG
              </label>
              <select
                value={effective.mode}
                disabled={saving || !canEditConfig}
                onChange={(e) =>
                  void handlePatch({
                    mode: e.target.value as TelegramAutoMode,
                  })
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value="per_staff">
                  បំបែកតាម Album បុគ្គលិកម្នាក់ៗ
                </option>
                <option value="combined">សរុបរួម ១ PNG សម្រាប់ថ្ងៃ</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                កម្រិតរូបភាព PNG ស្តង់ដារ
              </label>
              <select
                value={effective.scale}
                disabled={saving || !canEditConfig}
                onChange={(e) =>
                  void handlePatch({
                    scale: Number(e.target.value) === 2 ? 2 : 3,
                  })
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
              >
                <option value={3}>3x ច្បាស់ខ្លាំង (Ultra-HD 4440px)</option>
                <option value={2}>2x HD (2960px)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={effective.sendOnSubmit}
                disabled={saving || !canEditConfig}
                onChange={(e) =>
                  void handlePatch({ sendOnSubmit: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                ផ្ញើ PNG ស្វ័យប្រវត្តិភ្លាមៗរាល់ពេលរក្សាទុក Form Card ថ្មី
              </span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={effective.skipIfEmpty}
                disabled={saving || !canEditConfig}
                onChange={(e) =>
                  void handlePatch({ skipIfEmpty: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>រំលងការផ្ញើប្រសិនបើថ្ងៃនោះមិនទាន់មានទិន្នន័យ</span>
            </label>
          </div>

          {/* Vercel Cron & Exact-Time Automation Box */}
          <div className="space-y-3 rounded-lg border border-indigo-100 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900">
                  ១. ផ្ញើតាមម៉ោងដែលអ្នករើស ({effective.sendTime} កម្ពុជា) ទោះបិទ Browser (ប្រើជាមួយ Cron ឥតគិតថ្លៃ cron-job.org / Vercel Pro)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  គម្រោង Vercel Free (Hobby) មិនអនុញ្ញាតឲ្យ Cron រត់រៀងរាល់នាទីទេ។ ដើម្បីឲ្យ Vercel ផ្ញើចំម៉ោង <strong className="font-mono text-slate-700">{effective.sendTime}</strong> ទោះបិទ Browser សូមដាក់តំណខាងក្រោមនេះក្នុង <span className="font-semibold text-slate-700">cron-job.org</span> (រត់រៀងរាល់ ១ នាទី)៖
                </p>
                <div className="mt-1.5 truncate font-mono text-[11px] text-indigo-700">
                  GET {scheduleCheckCronUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyScheduleCron()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
              >
                {copiedScheduleCron ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-700">បានចម្លង URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>ចម្លង Cron តាមម៉ោង</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-slate-800">
                  ២. Vercel Cron ប្រចាំថ្ងៃក្នុង vercel.json (Hobby Free: ម៉ោង 20:00 កម្ពុជា / 0 13 * * * UTC)
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  GET {vercelDailyCronUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyVercelCron()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                {copiedVercelCron ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-700">បានចម្លង URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>ចម្លង Vercel URL</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
              <div className="min-w-0 flex-1">
                <span className="font-semibold text-slate-800">
                  ស្ថានភាព Sync ទិន្នន័យសម្រាប់ Vercel Cron៖
                </span>{' '}
                {hasCloudSync ? (
                  <span className="font-semibold text-emerald-700">
                    បានភ្ជាប់រួចរាល់ ({snapshotSyncState?.backend || snapshotBackendName || 'Cloud'})
                  </span>
                ) : (
                  <span className="text-amber-700">
                    មិនទាន់ភ្ជាប់ (សូមដាក់ Vercel KV <span className="font-mono">KV_REST_API_URL</span> ឬ <span className="font-mono">BLOB_READ_WRITE_TOKEN</span> ឬ <span className="font-mono">PAGEFLOW_API_URL</span>)
                  </span>
                )}
              </div>
              {onSyncSnapshotNow && (
                <button
                  type="button"
                  onClick={() => void handleManualSync()}
                  disabled={syncingNow}
                  className="inline-flex h-7 items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${syncingNow ? 'animate-spin' : ''}`}
                  />
                  <span>Sync ទិន្នន័យឥឡូវ</span>
                </button>
              )}
            </div>
          </div>

          {showServerPreview && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2">
              <img
                src={previewUrl}
                alt="គំរូ PNG បង្កើតដោយម៉ាស៊ីនមេ"
                className="mx-auto max-h-[340px] w-full rounded bg-white object-contain"
              />
            </div>
          )}

          {/* Bottom Status & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <div className="text-[11px] text-slate-500">
              {effective.lastSentSummary ? (
                <span>
                  ស្ថានភាពចុងក្រោយ៖{' '}
                  <strong className="text-slate-700">
                    {effective.lastSentSummary}
                  </strong>
                  {effective.lastSentAt
                    ? ` (${new Date(effective.lastSentAt).toLocaleString('km-KH')})`
                    : ''}
                </span>
              ) : (
                <span>មិនទាន់មានប្រវត្តិផ្ញើស្វ័យប្រវត្តិនៅឡើយទេ</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowServerPreview((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>
                  {showServerPreview ? 'បិទរូបភាពគំរូ' : 'មើលគំរូ PNG ម៉ាស៊ីនមេ'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleSendNow()}
                disabled={sendingNow}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {sendingNow
                    ? 'កំពុងបង្កើត និងផ្ញើ PNG...'
                    : `ផ្ញើ PNG ស្វ័យប្រវត្តិឥឡូវនេះ (${selectedDate})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

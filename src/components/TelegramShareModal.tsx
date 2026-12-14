import { useEffect, useState } from 'react';
import { Check, Copy, Download, Send, Share2, X } from 'lucide-react';
import {
  buildAlbumTelegramCaption,
  exportAlbumToPng,
  renderAlbumToPngBlob,
  renderAlbumToPngWithMeta,
  type ReportAlbum,
} from '../utils/albumExport.ts';

interface TelegramShareModalProps {
  album: ReportAlbum;
  onClose: () => void;
}

export function TelegramShareModal({ album, onClose }: TelegramShareModalProps) {
  const [scale, setScale] = useState<2 | 3>(3);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pixelSize, setPixelSize] = useState<{ w: number; h: number } | null>(
    null,
  );
  const [caption, setCaption] = useState(() => buildAlbumTelegramCaption(album));
  const [botConfigured, setBotConfigured] = useState<boolean>(false);
  const [sending, setSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPreviewUrl(null);
    void renderAlbumToPngWithMeta(album, scale).then((res) => {
      if (!cancelled) {
        setPreviewUrl(res.dataUrl);
        setPixelSize({ w: res.width, h: res.height });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [album, scale]);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/telegram/status')
      .then((r) => r.json())
      .then((json: { configured?: boolean }) => {
        if (!cancelled) setBotConfigured(Boolean(json.configured));
      })
      .catch(() => {
        if (!cancelled) setBotConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopyPngToClipboard = async () => {
    setSendError(null);
    try {
      const blob = await renderAlbumToPngBlob(album, scale);
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob }),
        ]);
        setCopiedImg(true);
        window.setTimeout(() => setCopiedImg(false), 2500);
      } else {
        throw new Error('Clipboard image not supported');
      }
    } catch {
      setSendError(
        'កម្មវិធីរុករកមិនអនុញ្ញាតឲ្យចម្លងរូបភាពផ្ទាល់ទេ សូមចុច «ទាញយក PNG» រួចទាញចូល Telegram Group។',
      );
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleNativeShare = async () => {
    setSendError(null);
    try {
      const blob = await renderAlbumToPngBlob(album, scale);
      const file = new File(
        [blob],
        `Album_${album.staff?.name ?? 'report'}_${album.date}.png`,
        { type: 'image/png' },
      );
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `របាយការណ៍ ${album.staff?.name ?? ''}`,
          text: caption,
        });
      } else {
        await handleCopyPngToClipboard();
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyPngToClipboard();
    }
  };

  const handleSendToTelegramBot = async () => {
    if (!previewUrl) return;
    setSending(true);
    setSendError(null);
    setSendSuccess(null);
    try {
      const res = await fetch('/api/telegram/send-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: previewUrl,
          caption,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។');
      }
      setSendSuccess(
        'បានផ្ញើរូបភាព PNG កម្រិតច្បាស់ទៅកាន់ Telegram Group ដោយជោគជ័យ!',
      );
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'មិនអាចផ្ញើទៅ Telegram Group បានទេ។',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ផ្ញើរបាយការណ៍ទៅ Telegram Group ជា PNG ស្តង់ដារកម្រិតច្បាស់
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {album.staff?.name ?? 'បុគ្គលិក'} · {album.date} ·{' '}
              {album.items.length} Page លក់
              {pixelSize ? ` · ${pixelSize.w} × ${pixelSize.h} px` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScale(3)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  scale === 3
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3x ច្បាស់ខ្លាំង (Ultra-HD)
              </button>
              <button
                type="button"
                onClick={() => setScale(2)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  scale === 2
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2x HD
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              aria-label="បិទ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {sendError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {sendError}
            </div>
          )}

          {sendSuccess && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <Check className="h-4 w-4 shrink-0" />
              <span>{sendSuccess}</span>
            </div>
          )}

          {/* Standard High-Res PNG Preview */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="របាយការណ៍ PNG ស្តង់ដារកម្រិតច្បាស់"
                className="mx-auto max-h-[420px] w-full rounded bg-white object-contain"
              />
            ) : (
              <div className="flex h-56 items-center justify-center text-xs text-slate-500">
                កំពុងបង្កើតរូបភាព PNG កម្រិតច្បាស់...
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                ខ្លឹមសារភ្ជាប់ជាមួយរូបភាព (Caption)
              </label>
              <button
                type="button"
                onClick={() => void handleCopyCaption()}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedCaption ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-700">បានចម្លង Caption!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>ចម្លង Caption</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={10}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyPngToClipboard()}
              disabled={!previewUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              {copiedImg ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">
                    បានចម្លងរូបភាព PNG! (Paste ក្នុង Telegram)
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>ចម្លង PNG ទៅ Telegram</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void exportAlbumToPng(album, scale)}
              disabled={!previewUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ទាញយក PNG កម្រិតច្បាស់</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              disabled={!previewUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>ចែករំលែក PNG</span>
            </button>
          </div>

          {botConfigured ? (
            <button
              type="button"
              onClick={() => void handleSendToTelegramBot()}
              disabled={sending || !previewUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {sending ? 'កំពុងផ្ញើ...' : 'ផ្ញើផ្ទាល់ទៅ Telegram Group'}
              </span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              ចុច «ចម្លង PNG ទៅ Telegram» រួច Paste (Ctrl+V) ក្នុង Group បានភ្លាមៗ
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { StoreData, TelegramAutoMode } from '../../src/types.ts';
import {
  buildAlbumsForDate,
  getCambodiaNow,
  sendAlbumToTelegramGroup,
} from '../../serverTelegramPng.ts';
import {
  loadSyncedSnapshot,
  normalizeTelegramAutoConfig,
  parseSafeExternalBaseUrl,
  saveSyncedSnapshot,
} from '../../serverSnapshotStore.ts';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function timingSafeMatch(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function isAuthorizedCronRequest(req: IncomingMessage, url: URL): boolean {
  const validSecrets = [
    process.env.CRON_SECRET?.trim() ?? '',
    process.env.TELEGRAM_CRON_SECRET?.trim() ?? '',
  ].filter(Boolean);

  if (validSecrets.length === 0) return true;

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const querySecret = url.searchParams.get('secret')?.trim() ?? '';

  for (const secret of validSecrets) {
    if (
      timingSafeMatch(bearerToken, secret) ||
      timingSafeMatch(querySecret, secret)
    ) {
      return true;
    }
  }
  return false;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  const reqUrl = new URL(req.url ?? '/api/cron/telegram-report', 'https://localhost');
  if (!isAuthorizedCronRequest(req, reqUrl)) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized Vercel Cron trigger.' });
    return;
  }

  const cambodiaNow = getCambodiaNow();
  const queryDate = reqUrl.searchParams.get('date');
  const targetDate =
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate)
      ? queryDate
      : cambodiaNow.date;

  const queryMode = reqUrl.searchParams.get('mode');
  const envMode = process.env.TELEGRAM_AUTO_MODE?.trim();
  const explicitMode: TelegramAutoMode | undefined =
    queryMode === 'combined' || queryMode === 'per_staff'
      ? queryMode
      : envMode === 'combined' || envMode === 'per_staff'
        ? envMode
        : undefined;

  const queryScale = reqUrl.searchParams.get('scale');
  const explicitScale: 2 | 3 | undefined =
    queryScale === '2' ? 2 : queryScale === '3' ? 3 : undefined;

  const force =
    reqUrl.searchParams.get('force') === '1' ||
    reqUrl.searchParams.get('force') === 'true';

  const checkSchedule =
    reqUrl.searchParams.get('checkSchedule') === '1' ||
    reqUrl.searchParams.get('checkSchedule') === 'true' ||
    reqUrl.searchParams.get('scheduled') === '1' ||
    reqUrl.searchParams.get('scheduled') === 'true' ||
    process.env.RESPECT_SEND_TIME === 'true';

  const hasTelegramCredentials = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  const rawPageflowUrl = process.env.PAGEFLOW_API_URL?.trim() ?? '';

  try {
    // If Telegram credentials are only on the external origin server (not on Vercel), relay trigger
    if (!hasTelegramCredentials && rawPageflowUrl) {
      const baseUrl = parseSafeExternalBaseUrl(rawPageflowUrl);
      const triggerUrl = new URL('/api/telegram/auto-send', baseUrl);
      triggerUrl.searchParams.set('date', targetDate);
      if (explicitMode) triggerUrl.searchParams.set('mode', explicitMode);
      if (explicitScale) triggerUrl.searchParams.set('scale', String(explicitScale));
      if (force) triggerUrl.searchParams.set('force', '1');
      if (checkSchedule) triggerUrl.searchParams.set('checkSchedule', '1');

      const headers: Record<string, string> = { Accept: 'application/json' };
      const relaySecret =
        process.env.TELEGRAM_CRON_SECRET?.trim() ||
        process.env.CRON_SECRET?.trim() ||
        '';
      if (relaySecret) {
        headers.Authorization = `Bearer ${relaySecret}`;
      }

      const relayRes = await fetch(triggerUrl.toString(), {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(25_000),
      });
      const relayJson = await relayRes.json().catch(() => ({}));
      sendJson(res, relayRes.ok ? 200 : relayRes.status, {
        source: 'vercel_relay',
        ...((relayJson && typeof relayJson === 'object' ? relayJson : {}) as Record<
          string,
          unknown
        >),
      });
      return;
    }

    if (!hasTelegramCredentials) {
      sendJson(res, 400, {
        ok: false,
        error:
          'សូមកំណត់ TELEGRAM_BOT_TOKEN និង TELEGRAM_CHAT_ID (ឬ PAGEFLOW_API_URL) នៅក្នុង Vercel Environment Variables។',
      });
      return;
    }

    const { store, backend } = await loadSyncedSnapshot();
    if (!store) {
      sendJson(res, 404, {
        ok: false,
        error:
          'មិនទាន់មានទិន្នន័យ Snapshot លើ Vercel ទេ។ សូមភ្ជាប់ Vercel KV/Upstash Redis (KV_REST_API_URL), Vercel Blob (BLOB_READ_WRITE_TOKEN) ឬ PAGEFLOW_API_URL នៅក្នុង Vercel។',
      });
      return;
    }

    const autoConfig = normalizeTelegramAutoConfig(store.telegramAutoConfig);
    const hasExplicitConfig = Boolean(store.telegramAutoConfig);

    // Respect enabled flag unless explicitly forced (?force=1)
    if (!force && hasExplicitConfig && !autoConfig.enabled) {
      sendJson(res, 200, {
        ok: true,
        skipped: true,
        reason: 'disabled',
        source: backend,
        date: targetDate,
        sentCount: 0,
        summary: 'មុខងារផ្ញើស្វ័យប្រវត្តិកំពុងបិទ។',
      });
      return;
    }

    // Prevent duplicate auto-sends for the same date
    if (!force && autoConfig.lastSentDate === targetDate) {
      sendJson(res, 200, {
        ok: true,
        skipped: true,
        reason: 'already_sent_today',
        source: backend,
        date: targetDate,
        sentCount: 0,
        summary: `បានផ្ញើរួចហើយសម្រាប់ថ្ងៃ ${targetDate}`,
      });
      return;
    }

    // In polling cron mode (?checkSchedule=1), wait until configured Cambodia time
    if (checkSchedule && !force && cambodiaNow.timeHHMM < autoConfig.sendTime) {
      sendJson(res, 200, {
        ok: true,
        skipped: true,
        reason: 'before_send_time',
        source: backend,
        date: targetDate,
        sendTime: autoConfig.sendTime,
        currentTime: cambodiaNow.timeHHMM,
        sentCount: 0,
        summary: `មិនទាន់ដល់ម៉ោងកំណត់ (${autoConfig.sendTime} · បច្ចុប្បន្ន ${cambodiaNow.timeHHMM})។`,
      });
      return;
    }

    const resolvedMode: TelegramAutoMode = explicitMode ?? autoConfig.mode;
    const resolvedScale: 2 | 3 = explicitScale ?? autoConfig.scale;
    const skipIfEmpty = autoConfig.skipIfEmpty;

    const persistConfigMark = async (
      patch: Partial<NonNullable<StoreData['telegramAutoConfig']>>,
    ) => {
      if (backend === 'kv_redis' || backend === 'vercel_blob' || backend === 'remote_api') {
        const nextStore: StoreData = {
          ...store,
          telegramAutoConfig: {
            ...autoConfig,
            ...patch,
          },
        };
        await saveSyncedSnapshot(nextStore).catch(() => undefined);
      }
    };

    const albums = buildAlbumsForDate(store, targetDate, resolvedMode);
    if (albums.length === 0) {
      if (skipIfEmpty && !force) {
        const summary = `រំលងការផ្ញើស្វ័យប្រវត្តិ (${targetDate})៖ មិនទាន់មានទិន្នន័យ`;
        await persistConfigMark({
          lastSentDate: targetDate,
          lastSentAt: new Date().toISOString(),
          lastSentSummary: summary,
        });
        sendJson(res, 200, {
          ok: true,
          skipped: true,
          reason: 'empty_day',
          source: backend,
          date: targetDate,
          sentCount: 0,
          summary,
        });
        return;
      }
      sendJson(res, 400, {
        ok: false,
        source: backend,
        date: targetDate,
        sentCount: 0,
        error: `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ទេ។`,
      });
      return;
    }

    let sentCount = 0;
    for (const album of albums) {
      const sent = await sendAlbumToTelegramGroup(album, resolvedScale);
      if (!sent.ok) {
        const errMsg = sent.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។';
        await persistConfigMark({
          lastSentAt: new Date().toISOString(),
          lastSentSummary: `បរាជ័យ (${targetDate})៖ ${errMsg}`,
        });
        sendJson(res, 502, {
          ok: false,
          source: backend,
          date: targetDate,
          sentCount,
          error: errMsg,
        });
        return;
      }
      sentCount += 1;
    }

    const summary = `Vercel Cron បានបង្កើត និងផ្ញើ ${sentCount} រូបភាព PNG (${resolvedScale}x) សម្រាប់ថ្ងៃ ${targetDate} ដោយជោគជ័យ`;
    await persistConfigMark({
      lastSentDate: force ? autoConfig.lastSentDate : targetDate,
      lastSentAt: new Date().toISOString(),
      lastSentSummary: summary,
    });

    sendJson(res, 200, {
      ok: true,
      source: backend,
      date: targetDate,
      mode: resolvedMode,
      scale: resolvedScale,
      sentCount,
      summary,
    });
  } catch (err) {
    console.error('Vercel cron telegram-report failed:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'មានបញ្ហាក្នុងការដំណើរការ Vercel Cron Telegram PNG។',
    });
  }
}

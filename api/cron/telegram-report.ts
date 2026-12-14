import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { StoreData, TelegramAutoMode } from '../../src/types.ts';
import {
  buildAlbumsForDate,
  getCambodiaNow,
  sendAlbumToTelegramGroup,
} from '../../serverTelegramPng.ts';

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

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  if (/^192\.168\./.test(host)) {
    return true;
  }
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  return false;
}

function parseSafeExternalBaseUrl(raw: string): URL {
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid external URL protocol.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Private or loopback remote URL is not allowed.');
  }
  return parsed;
}

function readBundledStore(): StoreData | null {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'store.json'),
    path.resolve(import.meta.dirname ?? process.cwd(), '../../data/store.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        return {
          staff: Array.isArray(parsed.staff) ? parsed.staff : [],
          pages: Array.isArray(parsed.pages) ? parsed.pages : [],
          entries: Array.isArray(parsed.entries) ? parsed.entries : [],
          telegramAutoConfig: parsed.telegramAutoConfig,
        };
      }
    } catch {
      // Continue trying fallback paths
    }
  }
  return null;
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

  const queryDate = reqUrl.searchParams.get('date');
  const targetDate =
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate)
      ? queryDate
      : getCambodiaNow().date;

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

  const hasTelegramCredentials = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  const rawPageflowUrl = process.env.PAGEFLOW_API_URL?.trim() ?? '';
  const rawStoreJsonUrl = process.env.STORE_JSON_URL?.trim() ?? '';

  try {
    // Mode 1: Remote PageFlow backend configured -> fetch live state or relay auto-send
    if (rawPageflowUrl) {
      const baseUrl = parseSafeExternalBaseUrl(rawPageflowUrl);

      if (hasTelegramCredentials) {
        const stateUrl = new URL('/api/state', baseUrl);
        const stateRes = await fetch(stateUrl.toString(), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        });
        if (!stateRes.ok) {
          sendJson(res, 502, {
            ok: false,
            error: `មិនអាចទាញទិន្នន័យពី PageFlow server បានទេ (${stateRes.status})។`,
          });
          return;
        }
        const store = (await stateRes.json()) as StoreData;
        const resolvedMode: TelegramAutoMode =
          explicitMode ?? store.telegramAutoConfig?.mode ?? 'per_staff';
        const resolvedScale: 2 | 3 =
          explicitScale ?? store.telegramAutoConfig?.scale ?? 3;
        const skipIfEmpty = store.telegramAutoConfig?.skipIfEmpty ?? true;

        const albums = buildAlbumsForDate(store, targetDate, resolvedMode);
        if (albums.length === 0) {
          if (skipIfEmpty && !force) {
            sendJson(res, 200, {
              ok: true,
              skipped: true,
              source: 'vercel_remote_state',
              date: targetDate,
              sentCount: 0,
              summary: `រំលងការផ្ញើស្វ័យប្រវត្តិ (${targetDate})៖ មិនទាន់មានទិន្នន័យ`,
            });
            return;
          }
          sendJson(res, 400, {
            ok: false,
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
            sendJson(res, 502, {
              ok: false,
              source: 'vercel_remote_state',
              date: targetDate,
              sentCount,
              error: sent.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។',
            });
            return;
          }
          sentCount += 1;
        }

        sendJson(res, 200, {
          ok: true,
          source: 'vercel_remote_state',
          date: targetDate,
          mode: resolvedMode,
          scale: resolvedScale,
          sentCount,
          summary: `Vercel Cron បានបង្កើត និងផ្ញើ ${sentCount} រូបភាព PNG (${resolvedScale}x) សម្រាប់ថ្ងៃ ${targetDate} ដោយជោគជ័យ`,
        });
        return;
      }

      // If Telegram credentials are only on the origin PageFlow server, relay auto-send trigger
      const triggerUrl = new URL('/api/telegram/auto-send', baseUrl);
      triggerUrl.searchParams.set('date', targetDate);
      if (explicitMode) triggerUrl.searchParams.set('mode', explicitMode);
      if (force) triggerUrl.searchParams.set('force', '1');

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

    // Mode 2: Standalone Vercel deployment (optional STORE_JSON_URL or bundled data/store.json)
    if (!hasTelegramCredentials) {
      sendJson(res, 400, {
        ok: false,
        error:
          'សូមកំណត់ TELEGRAM_BOT_TOKEN និង TELEGRAM_CHAT_ID (ឬ PAGEFLOW_API_URL) នៅក្នុង Vercel Environment Variables។',
      });
      return;
    }

    let store: StoreData | null = null;
    if (rawStoreJsonUrl) {
      const storeUrl = parseSafeExternalBaseUrl(rawStoreJsonUrl);
      const storeRes = await fetch(storeUrl.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!storeRes.ok) {
        sendJson(res, 502, {
          ok: false,
          error: `មិនអាចទាញទិន្នន័យពី STORE_JSON_URL បានទេ (${storeRes.status})។`,
        });
        return;
      }
      store = (await storeRes.json()) as StoreData;
    } else {
      store = readBundledStore();
    }

    if (!store) {
      sendJson(res, 404, {
        ok: false,
        error: 'រកមិនឃើញទិន្នន័យរបាយការណ៍ទេ។ សូមកំណត់ PAGEFLOW_API_URL នៅលើ Vercel។',
      });
      return;
    }

    const resolvedMode: TelegramAutoMode =
      explicitMode ?? store.telegramAutoConfig?.mode ?? 'per_staff';
    const resolvedScale: 2 | 3 =
      explicitScale ?? store.telegramAutoConfig?.scale ?? 3;
    const albums = buildAlbumsForDate(store, targetDate, resolvedMode);

    if (albums.length === 0) {
      sendJson(res, 200, {
        ok: true,
        skipped: true,
        source: 'vercel_standalone',
        date: targetDate,
        sentCount: 0,
        summary: `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ទេ។`,
      });
      return;
    }

    let sentCount = 0;
    for (const album of albums) {
      const sent = await sendAlbumToTelegramGroup(album, resolvedScale);
      if (!sent.ok) {
        sendJson(res, 502, {
          ok: false,
          source: 'vercel_standalone',
          date: targetDate,
          sentCount,
          error: sent.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។',
        });
        return;
      }
      sentCount += 1;
    }

    sendJson(res, 200, {
      ok: true,
      source: 'vercel_standalone',
      date: targetDate,
      mode: resolvedMode,
      scale: resolvedScale,
      sentCount,
      summary: `Vercel Cron បានបង្កើត និងផ្ញើ ${sentCount} រូបភាព PNG (${resolvedScale}x) សម្រាប់ថ្ងៃ ${targetDate} ដោយជោគជ័យ`,
    });
  } catch (err) {
    console.error('Vercel cron telegram-report failed:', err);
    sendJson(res, 500, {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'មានបញ្ហាក្នុងការដំណើរការ Vercel Cron Telegram PNG។',
    });
  }
}

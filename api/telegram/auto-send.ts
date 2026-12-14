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

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeExpressReq = req as IncomingMessage & { body?: unknown };
  if (maybeExpressReq.body && typeof maybeExpressReq.body === 'object') {
    return maybeExpressReq.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 10 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) throw new Error('Payload too large.');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const targetDate =
      typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : getCambodiaNow().date;
    const mode: TelegramAutoMode =
      body.mode === 'combined' ? 'combined' : 'per_staff';
    const scale: 2 | 3 = body.scale === 2 ? 2 : 3;

    const rawSnapshot = body.storeSnapshot as Partial<StoreData> | undefined;
    if (
      !rawSnapshot ||
      !Array.isArray(rawSnapshot.staff) ||
      !Array.isArray(rawSnapshot.pages) ||
      !Array.isArray(rawSnapshot.entries)
    ) {
      sendJson(res, 400, {
        ok: false,
        error: 'មិនមានទិន្នន័យរបាយការណ៍សម្រាប់បង្កើត PNG ទេ។',
      });
      return;
    }

    const store: StoreData = {
      staff: rawSnapshot.staff,
      pages: rawSnapshot.pages,
      entries: rawSnapshot.entries,
    };

    const albums = buildAlbumsForDate(store, targetDate, mode);
    if (albums.length === 0) {
      sendJson(res, 400, {
        ok: false,
        sentCount: 0,
        date: targetDate,
        summary: `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ដើម្បីផ្ញើទេ។`,
        error: `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ដើម្បីផ្ញើទេ។`,
      });
      return;
    }

    let sentCount = 0;
    for (const album of albums) {
      const sent = await sendAlbumToTelegramGroup(album, scale);
      if (!sent.ok) {
        sendJson(res, 400, {
          ok: false,
          sentCount,
          date: targetDate,
          summary: sent.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។',
          error: sent.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។',
        });
        return;
      }
      sentCount += 1;
    }

    sendJson(res, 200, {
      ok: true,
      sentCount,
      date: targetDate,
      summary: `បានផ្ញើ ${sentCount} រូបភាព PNG (${scale}x) សម្រាប់ថ្ងៃ ${targetDate} ដោយជោគជ័យ`,
    });
  } catch (err) {
    console.error('Vercel auto-send failed:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'មានបញ្ហាក្នុងការបង្កើត និងផ្ញើ PNG ទៅ Telegram Group។',
    });
  }
}

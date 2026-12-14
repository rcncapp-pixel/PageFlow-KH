import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendPngBufferToTelegram } from '../../serverTelegramPng.ts';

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
  const maxBytes = 15 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Payload too large.');
    }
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
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const imageDataUrl =
      typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const caption =
      typeof body.caption === 'string' ? body.caption.trim().slice(0, 4000) : '';

    const match = imageDataUrl.match(
      /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/,
    );
    if (!match) {
      sendJson(res, 400, { error: 'ទម្រង់រូបភាព PNG មិនត្រឹមត្រូវទេ។' });
      return;
    }

    const buffer = Buffer.from(match[1], 'base64');
    const result = await sendPngBufferToTelegram(
      buffer,
      caption,
      'page-report.png',
    );
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Vercel Telegram sendPhoto failed:', err);
    sendJson(res, 500, { error: 'មានបញ្ហាក្នុងការភ្ជាប់ទៅ Telegram API។' });
  }
}

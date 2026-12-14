import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getSnapshotStorageInfo,
  sanitizeStoreData,
  saveSyncedSnapshot,
  verifyFirebaseIdToken,
} from '../../serverSnapshotStore.ts';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const maybeExpressReq = req as IncomingMessage & { body?: unknown };
  if (maybeExpressReq.body && typeof maybeExpressReq.body === 'object') {
    return maybeExpressReq.body;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 8 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Payload too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!bearerToken) {
    sendJson(res, 401, { ok: false, error: 'Authentication required.' });
    return;
  }

  try {
    await verifyFirebaseIdToken(bearerToken);
  } catch {
    sendJson(res, 401, { ok: false, error: 'Invalid or expired Firebase session.' });
    return;
  }

  try {
    const rawBody = await readJsonBody(req);
    const cleanStore = sanitizeStoreData(rawBody);
    const storageInfo = getSnapshotStorageInfo();

    if (!storageInfo.configured) {
      sendJson(res, 200, {
        ok: true,
        persisted: false,
        backend: 'none',
      });
      return;
    }

    const saved = await saveSyncedSnapshot(cleanStore, bearerToken);
    sendJson(res, 200, {
      ok: true,
      persisted: saved.saved,
      backend: saved.backend,
    });
  } catch (err) {
    console.error('Vercel sync-snapshot failed:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'មិនអាចរក្សាទុក Snapshot ទៅកាន់ Server បានទេ។',
    });
  }
}

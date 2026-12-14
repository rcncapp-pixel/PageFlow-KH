import type { IncomingMessage, ServerResponse } from 'node:http';
import { getCambodiaNow } from '../serverTelegramPng.ts';
import { getSnapshotStorageInfo } from '../serverSnapshotStore.ts';

export default function handler(_req: IncomingMessage, res: ServerResponse): void {
  const telegramConfigured = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  const pageflowApiConfigured = Boolean(process.env.PAGEFLOW_API_URL?.trim());
  const cronSecretConfigured = Boolean(
    process.env.CRON_SECRET?.trim() || process.env.TELEGRAM_CRON_SECRET?.trim(),
  );
  const snapshotStorage = getSnapshotStorageInfo();

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      ok: true,
      service: 'pageflow-kh-vercel',
      cambodiaNow: getCambodiaNow(),
      telegramConfigured,
      pageflowApiConfigured,
      cronSecretConfigured,
      snapshotStorage,
    }),
  );
}

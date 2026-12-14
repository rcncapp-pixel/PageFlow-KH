import type { IncomingMessage, ServerResponse } from 'node:http';
import { getCambodiaNow } from '../../serverTelegramPng.ts';

export default function handler(_req: IncomingMessage, res: ServerResponse): void {
  const configured = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  const cronSecretEnabled = Boolean(
    process.env.CRON_SECRET?.trim() || process.env.TELEGRAM_CRON_SECRET?.trim(),
  );

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      configured,
      cronSecretEnabled,
      cambodiaNow: getCambodiaNow(),
    }),
  );
}

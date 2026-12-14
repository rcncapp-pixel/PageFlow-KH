import express from 'express';
import { createServer } from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  DailyPageMetric,
  PagePlatform,
  SalesPage,
  ServerEvent,
  StaffMember,
  StoreData,
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
} from './src/types.ts';
import {
  buildAlbumFromEntries,
  buildAlbumsForDate,
  getCambodiaNow,
  renderServerAlbumToPngBuffer,
  sendAlbumToTelegramGroup,
  sendPngBufferToTelegram,
} from './serverTelegramPng.ts';
import {
  sanitizeStoreData,
  verifyFirebaseIdToken,
} from './serverSnapshotStore.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function formatDateOffset(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildInitialSeed(): StoreData {
  const now = new Date().toISOString();
  const staff: StaffMember[] = [
    {
      id: 'stf_sokha',
      name: 'សុខា រស្មី',
      role: 'អ្នកគ្រប់គ្រង Page ជាន់ខ្ពស់',
      phone: '012 889 341',
      status: 'active',
      createdAt: now,
    },
    {
      id: 'stf_dara',
      name: 'ចាន់ ដារ៉ា',
      role: 'បុគ្គលិកឆ្លើយឆាត និងបិទការលក់',
      phone: '096 441 290',
      status: 'active',
      createdAt: now,
    },
    {
      id: 'stf_vanna',
      name: 'កញ្ញា វណ្ណា',
      role: 'បុគ្គលិកប្រឹក្សាអតិថិជន',
      phone: '077 512 908',
      status: 'active',
      createdAt: now,
    },
    {
      id: 'stf_vibol',
      name: 'វិបុល សម្បត្តិ',
      role: 'បុគ្គលិកលក់អនឡាញ',
      phone: '089 330 715',
      status: 'active',
      createdAt: now,
    },
  ];

  const pages: SalesPage[] = [
    {
      id: 'pg_skincare',
      name: 'Aura Beauty Cambodia',
      platform: 'Facebook',
      staffId: 'stf_sokha',
      category: 'គ្រឿងសម្អាង និងថែរក្សាស្បែក',
      isActive: true,
      createdAt: now,
    },
    {
      id: 'pg_skincare_tt',
      name: 'Aura Beauty Official Shop',
      platform: 'TikTok',
      staffId: 'stf_sokha',
      category: 'គ្រឿងសម្អាង និងថែរក្សាស្បែក',
      isActive: true,
      createdAt: now,
    },
    {
      id: 'pg_gadget',
      name: 'Khmart Tech & Gadget',
      platform: 'Facebook',
      staffId: 'stf_dara',
      category: 'គ្រឿងអេឡិចត្រូនិច',
      isActive: true,
      createdAt: now,
    },
    {
      id: 'pg_fashion',
      name: 'Mekong Style Boutique',
      platform: 'Facebook',
      staffId: 'stf_vanna',
      category: 'សម្លៀកបំពាក់ និងកាបូប',
      isActive: true,
      createdAt: now,
    },
    {
      id: 'pg_home',
      name: 'Phnom Penh Home Living',
      platform: 'Facebook',
      staffId: 'stf_vibol',
      category: 'សម្ភារៈផ្ទះបាយ និងតុបតែងផ្ទះ',
      isActive: true,
      createdAt: now,
    },
  ];

  const entries: DailyPageMetric[] = [];
  const sampleTemplates = [
    {
      staffId: 'stf_sokha',
      pageId: 'pg_skincare',
      botAbandoned: 14,
      replied: 46,
      noReply: 9,
      slowReply: 2,
      commentPosted: 12,
      commentNotPosted: 1,
      note: 'មានអតិថិជនសួរឈុតសេរ៉ូមច្រើននៅពេលល្ងាច',
    },
    {
      staffId: 'stf_sokha',
      pageId: 'pg_skincare_tt',
      botAbandoned: 9,
      replied: 31,
      noReply: 7,
      slowReply: 1,
      commentPosted: 8,
      commentNotPosted: 2,
      note: 'Live ពេលថ្ងៃត្រង់ទទួលបានឆាតច្រើន',
    },
    {
      staffId: 'stf_dara',
      pageId: 'pg_gadget',
      botAbandoned: 18,
      replied: 38,
      noReply: 13,
      slowReply: 5,
      commentPosted: 7,
      commentNotPosted: 4,
      note: 'ត្រូវបន្ថែមល្បឿនតបឆាតម៉ោង 12:00-14:00',
    },
    {
      staffId: 'stf_vanna',
      pageId: 'pg_fashion',
      botAbandoned: 11,
      replied: 42,
      noReply: 8,
      slowReply: 2,
      commentPosted: 15,
      commentNotPosted: 0,
      note: 'បានផុសរូបភាពក្នុង Comment គ្រប់ផុសទាំងអស់',
    },
    {
      staffId: 'stf_vibol',
      pageId: 'pg_home',
      botAbandoned: 16,
      replied: 27,
      noReply: 14,
      slowReply: 6,
      commentPosted: 5,
      commentNotPosted: 5,
      note: 'ខ្វះការផុស Comment រូបភាពលើផុសថ្មី ៥ ផុស',
    },
  ];

  for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
    const dateStr = formatDateOffset(dayOffset);
    sampleTemplates.forEach((tpl, idx) => {
      const variance = ((dayOffset * 3 + idx * 2) % 5) - 2;
      entries.push({
        id: `ent_${dateStr}_${tpl.pageId}`,
        batchId: `bat_${dateStr}_${tpl.staffId}`,
        date: dateStr,
        staffId: tpl.staffId,
        pageId: tpl.pageId,
        botAbandonedCount: Math.max(0, tpl.botAbandoned + variance),
        customerRepliedCount: Math.max(2, tpl.replied + variance * 2),
        customerNoReplyCount: Math.max(0, tpl.noReply + (variance % 3)),
        staffSlowReplyCount: Math.max(0, tpl.slowReply + (dayOffset % 2 === 0 ? 0 : 1)),
        commentImagePostedCount: Math.max(0, tpl.commentPosted + (variance > 0 ? 1 : 0)),
        commentImageNotPostedCount: Math.max(0, tpl.commentNotPosted),
        note: dayOffset === 0 ? tpl.note : '',
        updatedAt: now,
      });
    });
  }

  return { staff, pages, entries };
}

function defaultTelegramAutoConfig(): TelegramAutoScheduleConfig {
  const envTime = sanitizeText(process.env.TELEGRAM_AUTO_SEND_TIME, 10);
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(envTime) ? envTime : '20:00';
  return {
    enabled: process.env.TELEGRAM_AUTO_SEND_ENABLED === 'true',
    sendTime: validTime,
    mode: 'per_staff',
    scale: 3,
    sendOnSubmit: false,
    skipIfEmpty: true,
  };
}

function normalizeTelegramAutoConfig(
  raw?: Partial<TelegramAutoScheduleConfig> | null,
): TelegramAutoScheduleConfig {
  const base = defaultTelegramAutoConfig();
  if (!raw || typeof raw !== 'object') return base;
  const sendTime =
    typeof raw.sendTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.sendTime)
      ? raw.sendTime
      : base.sendTime;
  const mode: TelegramAutoMode =
    raw.mode === 'combined' || raw.mode === 'per_staff' ? raw.mode : base.mode;
  const scale: 2 | 3 = raw.scale === 2 || raw.scale === 3 ? raw.scale : base.scale;
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    sendTime,
    mode,
    scale,
    sendOnSubmit:
      typeof raw.sendOnSubmit === 'boolean' ? raw.sendOnSubmit : base.sendOnSubmit,
    skipIfEmpty:
      typeof raw.skipIfEmpty === 'boolean' ? raw.skipIfEmpty : base.skipIfEmpty,
    lastSentDate: typeof raw.lastSentDate === 'string' ? raw.lastSentDate : undefined,
    lastSentAt: typeof raw.lastSentAt === 'string' ? raw.lastSentAt : undefined,
    lastSentSummary:
      typeof raw.lastSentSummary === 'string' ? raw.lastSentSummary : undefined,
  };
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const seed: StoreData = {
        ...buildInitialSeed(),
        telegramAutoConfig: defaultTelegramAutoConfig(),
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
      return seed;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      staff: Array.isArray(parsed.staff) ? parsed.staff : [],
      pages: Array.isArray(parsed.pages) ? parsed.pages : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      telegramAutoConfig: normalizeTelegramAutoConfig(parsed.telegramAutoConfig),
    };
  } catch (err) {
    console.error('Failed to read store.json, initializing fresh seed:', err);
    return {
      ...buildInitialSeed(),
      telegramAutoConfig: defaultTelegramAutoConfig(),
    };
  }
}

let store: StoreData = loadStore();
let writeChain: Promise<void> = Promise.resolve();

function persistStore(): Promise<void> {
  const snapshot = JSON.stringify(store, null, 2);
  writeChain = writeChain
    .then(async () => {
      if (!fs.existsSync(DATA_DIR)) {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      await fs.promises.writeFile(tmpPath, snapshot, 'utf8');
      await fs.promises.rename(tmpPath, STORE_PATH);
    })
    .catch((err) => {
      console.error('Failed to persist store:', err);
    });
  return writeChain;
}

function sanitizeNonNegativeInt(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidPlatform(val: unknown): val is PagePlatform {
  return val === 'Facebook' || val === 'TikTok' || val === 'Instagram' || val === 'Telegram';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  function broadcast(event: ServerEvent) {
    const msg = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }

  let autoSendInProgress = false;

  function getAutoConfig(): TelegramAutoScheduleConfig {
    if (!store.telegramAutoConfig) {
      store.telegramAutoConfig = defaultTelegramAutoConfig();
    }
    return store.telegramAutoConfig;
  }

  async function updateAutoConfigPatch(
    patch: Partial<TelegramAutoScheduleConfig>,
  ): Promise<TelegramAutoScheduleConfig> {
    const next = normalizeTelegramAutoConfig({
      ...getAutoConfig(),
      ...patch,
    });
    store.telegramAutoConfig = next;
    await persistStore();
    broadcast({ type: 'telegram:config_updated', payload: next });
    return next;
  }

  async function runAutoSendForDate(options?: {
    date?: string;
    mode?: TelegramAutoMode;
    scale?: 2 | 3;
    isScheduled?: boolean;
    force?: boolean;
  }): Promise<{
    ok: boolean;
    skipped?: boolean;
    sentCount: number;
    date: string;
    summary: string;
    error?: string;
    config: TelegramAutoScheduleConfig;
  }> {
    const config = getAutoConfig();
    const targetDate = options?.date || getCambodiaNow().date;
    const mode = options?.mode ?? config.mode;
    const scale = options?.scale ?? config.scale;

    if (autoSendInProgress) {
      return {
        ok: false,
        sentCount: 0,
        date: targetDate,
        summary: 'កំពុងដំណើរការផ្ញើរបាយការណ៍ស្វ័យប្រវត្តិ...',
        error: 'កំពុងដំណើរការផ្ញើរបាយការណ៍ស្វ័យប្រវត្តិ។',
        config,
      };
    }

    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) {
      const errorMsg =
        'មិនទាន់បានកំណត់ TELEGRAM_BOT_TOKEN និង TELEGRAM_CHAT_ID នៅលើម៉ាស៊ីនមេទេ។';
      return {
        ok: false,
        sentCount: 0,
        date: targetDate,
        summary: errorMsg,
        error: errorMsg,
        config,
      };
    }

    if (options?.isScheduled && !options?.force && config.lastSentDate === targetDate) {
      return {
        ok: true,
        skipped: true,
        sentCount: 0,
        date: targetDate,
        summary: `បានផ្ញើរួចហើយសម្រាប់ថ្ងៃ ${targetDate}`,
        config,
      };
    }

    autoSendInProgress = true;
    try {
      const albums = buildAlbumsForDate(store, targetDate, mode);
      if (albums.length === 0) {
        if (options?.isScheduled && config.skipIfEmpty) {
          const summary = `រំលងការផ្ញើស្វ័យប្រវត្តិ (${targetDate})៖ មិនទាន់មានទិន្នន័យ`;
          const updated = await updateAutoConfigPatch({
            lastSentDate: targetDate,
            lastSentAt: new Date().toISOString(),
            lastSentSummary: summary,
          });
          return {
            ok: true,
            skipped: true,
            sentCount: 0,
            date: targetDate,
            summary,
            config: updated,
          };
        }
        const emptyMsg = `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ដើម្បីផ្ញើទេ។`;
        return {
          ok: false,
          sentCount: 0,
          date: targetDate,
          summary: emptyMsg,
          error: emptyMsg,
          config,
        };
      }

      let sentCount = 0;
      for (const album of albums) {
        const result = await sendAlbumToTelegramGroup(album, scale);
        if (!result.ok) {
          const errMsg = result.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។';
          const updated = await updateAutoConfigPatch({
            lastSentAt: new Date().toISOString(),
            lastSentSummary: `បរាជ័យ (${targetDate})៖ ${errMsg}`,
          });
          return {
            ok: false,
            sentCount,
            date: targetDate,
            summary: errMsg,
            error: errMsg,
            config: updated,
          };
        }
        sentCount += 1;
      }

      const summary = `បានផ្ញើ ${sentCount} រូបភាព PNG (${scale}x) សម្រាប់ថ្ងៃ ${targetDate} ដោយជោគជ័យ`;
      const updated = await updateAutoConfigPatch({
        lastSentDate: options?.isScheduled ? targetDate : config.lastSentDate,
        lastSentAt: new Date().toISOString(),
        lastSentSummary: summary,
      });

      return {
        ok: true,
        sentCount,
        date: targetDate,
        summary,
        config: updated,
      };
    } finally {
      autoSendInProgress = false;
    }
  }

  function triggerAutoSendOnNewEntries(entries: DailyPageMetric[], staffId: string, date: string) {
    const config = getAutoConfig();
    if (!config.sendOnSubmit) return;
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) return;

    const album = buildAlbumFromEntries(entries, store.staff, store.pages, {
      albumKey: `auto_submit_${date}_${staffId}_${Date.now()}`,
      date,
      staffId,
    });
    if (!album) return;

    void sendAlbumToTelegramGroup(album, config.scale)
      .then(async (res) => {
        const staffName = album.staff?.name ?? 'បុគ្គលិក';
        const summary = res.ok
          ? `ផ្ញើស្វ័យប្រវត្តិក្រោយបញ្ចូលទិន្នន័យ៖ ${staffName} (${album.items.length} Page · PNG ${config.scale}x)`
          : `បរាជ័យពេលផ្ញើស្វ័យប្រវត្តិ៖ ${res.error ?? 'Telegram error'}`;
        await updateAutoConfigPatch({
          lastSentAt: new Date().toISOString(),
          lastSentSummary: summary,
        });
      })
      .catch((err) => {
        console.error('Auto-send on submit failed:', err);
      });
  }

  wss.on('connection', (socket) => {
    const initEvent: ServerEvent = {
      type: 'sync:init',
      payload: {
        ...store,
        telegramAutoConfig: getAutoConfig(),
        activeClients: wss.clients.size,
      },
    };
    socket.send(JSON.stringify(initEvent));
    broadcast({ type: 'presence:count', payload: { count: wss.clients.size } });

    socket.on('close', () => {
      broadcast({ type: 'presence:count', payload: { count: wss.clients.size } });
    });
  });

  // --- REST API Routes ---
  app.get('/api/state', (_req, res) => {
    res.json({
      ...store,
      telegramAutoConfig: getAutoConfig(),
      activeClients: wss.clients.size,
    });
  });

  async function handleSyncSnapshot(req: express.Request, res: express.Response) {
    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

    let authorized = false;
    if (bearer && isCronSecretAuthorized(req)) {
      const hasSecretConfigured = Boolean(
        process.env.CRON_SECRET?.trim() || process.env.TELEGRAM_CRON_SECRET?.trim(),
      );
      if (hasSecretConfigured) authorized = true;
    }

    if (!authorized && bearer) {
      try {
        await verifyFirebaseIdToken(bearer);
        authorized = true;
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    try {
      const clean = sanitizeStoreData(req.body);
      store = {
        staff: clean.staff,
        pages: clean.pages,
        entries: clean.entries,
        telegramAutoConfig: normalizeTelegramAutoConfig({
          ...getAutoConfig(),
          ...(clean.telegramAutoConfig ?? {}),
        }),
      };
      await persistStore();
      res.json({
        ok: true,
        persisted: true,
        backend: 'remote_api',
      });
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid snapshot payload.' });
    }
  }

  app.post('/api/sync-snapshot', handleSyncSnapshot);
  app.post('/api/telegram/sync-snapshot', handleSyncSnapshot);

  // Entries CRUD
  app.post('/api/entries', async (req, res) => {
    const body = req.body ?? {};
    const date = sanitizeText(body.date, 20) || formatDateOffset(0);
    const staffId = sanitizeText(body.staffId, 80);
    const pageId = sanitizeText(body.pageId, 80);

    if (!staffId || !pageId) {
      res.status(400).json({ error: 'សូមជ្រើសរើសបុគ្គលិក និង Page លក់ជាមុនសិន។' });
      return;
    }

    const pageExists = store.pages.some((p) => p.id === pageId);
    const staffExists = store.staff.some((s) => s.id === staffId);
    if (!pageExists || !staffExists) {
      res.status(404).json({ error: 'រកមិនឃើញបុគ្គលិក ឬ Page ដែលបានជ្រើសរើសទេ។' });
      return;
    }

    const newEntry: DailyPageMetric = {
      id: `ent_${crypto.randomUUID().slice(0, 8)}`,
      batchId: `bat_${crypto.randomUUID().slice(0, 8)}`,
      date,
      staffId,
      pageId,
      botAbandonedCount: sanitizeNonNegativeInt(body.botAbandonedCount),
      customerRepliedCount: sanitizeNonNegativeInt(body.customerRepliedCount),
      customerNoReplyCount: sanitizeNonNegativeInt(body.customerNoReplyCount),
      staffSlowReplyCount: sanitizeNonNegativeInt(body.staffSlowReplyCount),
      commentImagePostedCount: sanitizeNonNegativeInt(body.commentImagePostedCount),
      commentImageNotPostedCount: sanitizeNonNegativeInt(body.commentImageNotPostedCount),
      note: sanitizeText(body.note, 500),
      updatedAt: new Date().toISOString(),
    };

    store.entries = [newEntry, ...store.entries];
    await persistStore();
    broadcast({ type: 'entry:created', payload: newEntry });
    triggerAutoSendOnNewEntries([newEntry], staffId, date);
    res.status(201).json(newEntry);
  });

  app.post('/api/entries/batch', async (req, res) => {
    const body = req.body ?? {};
    const date = sanitizeText(body.date, 20) || formatDateOffset(0);
    const staffId = sanitizeText(body.staffId, 80);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!staffId) {
      res.status(400).json({ error: 'សូមជ្រើសរើសបុគ្គលិកជាមុនសិន។' });
      return;
    }

    const staffExists = store.staff.some((s) => s.id === staffId);
    if (!staffExists) {
      res.status(404).json({ error: 'រកមិនឃើញបុគ្គលិកដែលបានជ្រើសរើសទេ។' });
      return;
    }

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'សូមជ្រើសរើសយ៉ាងហោចណាស់ ១ Page លក់ដើម្បីបញ្ចូលទិន្នន័យ។' });
      return;
    }

    const nowIso = new Date().toISOString();
    const sharedBatchId = `bat_${crypto.randomUUID().slice(0, 8)}`;
    const createdEntries: DailyPageMetric[] = [];

    for (const item of rawItems) {
      const pageId = sanitizeText(item?.pageId, 80);
      if (!pageId || !store.pages.some((p) => p.id === pageId)) {
        res.status(400).json({ error: 'មាន Page លក់មិនត្រឹមត្រូវនៅក្នុងបញ្ជី។' });
        return;
      }

      createdEntries.push({
        id: `ent_${crypto.randomUUID().slice(0, 8)}`,
        batchId: sharedBatchId,
        date,
        staffId,
        pageId,
        botAbandonedCount: sanitizeNonNegativeInt(item.botAbandonedCount),
        customerRepliedCount: sanitizeNonNegativeInt(item.customerRepliedCount),
        customerNoReplyCount: sanitizeNonNegativeInt(item.customerNoReplyCount),
        staffSlowReplyCount: sanitizeNonNegativeInt(item.staffSlowReplyCount),
        commentImagePostedCount: sanitizeNonNegativeInt(item.commentImagePostedCount),
        commentImageNotPostedCount: sanitizeNonNegativeInt(item.commentImageNotPostedCount),
        note: sanitizeText(item.note, 500),
        updatedAt: nowIso,
      });
    }

    store.entries = [...createdEntries, ...store.entries];
    await persistStore();
    broadcast({ type: 'entries:batch_created', payload: createdEntries });
    triggerAutoSendOnNewEntries(createdEntries, staffId, date);
    res.status(201).json(createdEntries);
  });

  app.patch('/api/entries/:id', async (req, res) => {
    const id = req.params.id;
    const idx = store.entries.findIndex((e) => e.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'រកមិនឃើញទិន្នន័យកំណត់ត្រានេះទេ។' });
      return;
    }

    const existing = store.entries[idx];
    const body = req.body ?? {};
    const updated: DailyPageMetric = {
      ...existing,
      date: body.date !== undefined ? sanitizeText(body.date, 20) || existing.date : existing.date,
      staffId: body.staffId !== undefined ? sanitizeText(body.staffId, 80) || existing.staffId : existing.staffId,
      pageId: body.pageId !== undefined ? sanitizeText(body.pageId, 80) || existing.pageId : existing.pageId,
      botAbandonedCount:
        body.botAbandonedCount !== undefined
          ? sanitizeNonNegativeInt(body.botAbandonedCount)
          : existing.botAbandonedCount,
      customerRepliedCount:
        body.customerRepliedCount !== undefined
          ? sanitizeNonNegativeInt(body.customerRepliedCount)
          : existing.customerRepliedCount,
      customerNoReplyCount:
        body.customerNoReplyCount !== undefined
          ? sanitizeNonNegativeInt(body.customerNoReplyCount)
          : existing.customerNoReplyCount,
      staffSlowReplyCount:
        body.staffSlowReplyCount !== undefined
          ? sanitizeNonNegativeInt(body.staffSlowReplyCount)
          : existing.staffSlowReplyCount,
      commentImagePostedCount:
        body.commentImagePostedCount !== undefined
          ? sanitizeNonNegativeInt(body.commentImagePostedCount)
          : existing.commentImagePostedCount,
      commentImageNotPostedCount:
        body.commentImageNotPostedCount !== undefined
          ? sanitizeNonNegativeInt(body.commentImageNotPostedCount)
          : existing.commentImageNotPostedCount,
      note: body.note !== undefined ? sanitizeText(body.note, 500) : existing.note,
      updatedAt: new Date().toISOString(),
    };

    store.entries[idx] = updated;
    await persistStore();
    broadcast({ type: 'entry:updated', payload: updated });
    res.json(updated);
  });

  app.delete('/api/entries/:id', async (req, res) => {
    const id = req.params.id;
    const exists = store.entries.some((e) => e.id === id);
    if (!exists) {
      res.status(404).json({ error: 'រកមិនឃើញទិន្នន័យដើម្បីលុបទេ។' });
      return;
    }
    store.entries = store.entries.filter((e) => e.id !== id);
    await persistStore();
    broadcast({ type: 'entry:deleted', payload: { id } });
    res.json({ ok: true, id });
  });

  // Staff CRUD
  app.post('/api/staff', async (req, res) => {
    const body = req.body ?? {};
    const name = sanitizeText(body.name, 100);
    if (!name) {
      res.status(400).json({ error: 'សូមបញ្ចូលឈ្មោះបុគ្គលិក។' });
      return;
    }
    const newStaff: StaffMember = {
      id: `stf_${crypto.randomUUID().slice(0, 8)}`,
      name,
      role: sanitizeText(body.role, 120) || 'បុគ្គលិកលក់',
      phone: sanitizeText(body.phone, 40),
      status: body.status === 'off' ? 'off' : 'active',
      createdAt: new Date().toISOString(),
    };
    store.staff = [...store.staff, newStaff];
    await persistStore();
    broadcast({ type: 'staff:created', payload: newStaff });
    res.status(201).json(newStaff);
  });

  app.patch('/api/staff/:id', async (req, res) => {
    const id = req.params.id;
    const idx = store.staff.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'រកមិនឃើញបុគ្គលិកនេះទេ។' });
      return;
    }
    const existing = store.staff[idx];
    const body = req.body ?? {};
    const updated: StaffMember = {
      ...existing,
      name: body.name !== undefined ? sanitizeText(body.name, 100) || existing.name : existing.name,
      role: body.role !== undefined ? sanitizeText(body.role, 120) : existing.role,
      phone: body.phone !== undefined ? sanitizeText(body.phone, 40) : existing.phone,
      status: body.status === 'off' ? 'off' : body.status === 'active' ? 'active' : existing.status,
    };
    store.staff[idx] = updated;
    await persistStore();
    broadcast({ type: 'staff:updated', payload: updated });
    res.json(updated);
  });

  app.delete('/api/staff/:id', async (req, res) => {
    const id = req.params.id;
    const exists = store.staff.some((s) => s.id === id);
    if (!exists) {
      res.status(404).json({ error: 'រកមិនឃើញបុគ្គលិកនេះទេ។' });
      return;
    }
    store.staff = store.staff.filter((s) => s.id !== id);
    await persistStore();
    broadcast({ type: 'staff:deleted', payload: { id } });
    res.json({ ok: true, id });
  });

  // Pages CRUD
  app.post('/api/pages', async (req, res) => {
    const body = req.body ?? {};
    const name = sanitizeText(body.name, 120);
    const staffId = sanitizeText(body.staffId, 80);
    if (!name || !staffId) {
      res.status(400).json({ error: 'សូមបញ្ចូលឈ្មោះ Page និងជ្រើសរើសបុគ្គលិកកាន់ Page។' });
      return;
    }
    const newPage: SalesPage = {
      id: `pg_${crypto.randomUUID().slice(0, 8)}`,
      name,
      platform: isValidPlatform(body.platform) ? body.platform : 'Facebook',
      staffId,
      category: sanitizeText(body.category, 120),
      isActive: body.isActive !== false,
      createdAt: new Date().toISOString(),
    };
    store.pages = [...store.pages, newPage];
    await persistStore();
    broadcast({ type: 'page:created', payload: newPage });
    res.status(201).json(newPage);
  });

  app.patch('/api/pages/:id', async (req, res) => {
    const id = req.params.id;
    const idx = store.pages.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'រកមិនឃើញ Page នេះទេ។' });
      return;
    }
    const existing = store.pages[idx];
    const body = req.body ?? {};
    const updated: SalesPage = {
      ...existing,
      name: body.name !== undefined ? sanitizeText(body.name, 120) || existing.name : existing.name,
      platform: isValidPlatform(body.platform) ? body.platform : existing.platform,
      staffId: body.staffId !== undefined ? sanitizeText(body.staffId, 80) || existing.staffId : existing.staffId,
      category: body.category !== undefined ? sanitizeText(body.category, 120) : existing.category,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : existing.isActive,
    };
    store.pages[idx] = updated;
    await persistStore();
    broadcast({ type: 'page:updated', payload: updated });
    res.json(updated);
  });

  app.delete('/api/pages/:id', async (req, res) => {
    const id = req.params.id;
    const exists = store.pages.some((p) => p.id === id);
    if (!exists) {
      res.status(404).json({ error: 'រកមិនឃើញ Page នេះទេ។' });
      return;
    }
    store.pages = store.pages.filter((p) => p.id !== id);
    await persistStore();
    broadcast({ type: 'page:deleted', payload: { id } });
    res.json({ ok: true, id });
  });

  function isCronSecretAuthorized(req: express.Request): boolean {
    const validSecrets = [
      process.env.CRON_SECRET?.trim() ?? '',
      process.env.TELEGRAM_CRON_SECRET?.trim() ?? '',
    ].filter(Boolean);
    if (validSecrets.length === 0) return true;

    const authHeader = req.headers.authorization ?? '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const querySecret =
      typeof req.query.secret === 'string' ? req.query.secret.trim() : '';

    const matchSafe = (candidate: string, expected: string) => {
      if (!candidate || !expected) return false;
      const a = crypto.createHash('sha256').update(candidate).digest();
      const b = crypto.createHash('sha256').update(expected).digest();
      return crypto.timingSafeEqual(a, b);
    };

    return validSecrets.some(
      (secret) => matchSafe(bearer, secret) || matchSafe(querySecret, secret),
    );
  }

  // Telegram Group PNG delivery proxy & automatic scheduler endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'pageflow-kh',
      cambodiaNow: getCambodiaNow(),
      telegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
      ),
      cronSecretConfigured: Boolean(
        process.env.CRON_SECRET?.trim() || process.env.TELEGRAM_CRON_SECRET?.trim(),
      ),
    });
  });

  app.get('/api/telegram/status', (_req, res) => {
    const configured = Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
    );
    const cronSecretEnabled = Boolean(
      process.env.CRON_SECRET?.trim() || process.env.TELEGRAM_CRON_SECRET?.trim(),
    );
    res.json({
      configured,
      cronSecretEnabled,
      snapshotStorage: { configured: true, backend: 'remote_api' },
      config: getAutoConfig(),
      cambodiaNow: getCambodiaNow(),
    });
  });

  app.patch('/api/telegram/auto-config', async (req, res) => {
    const body = req.body ?? {};
    const patch: Partial<TelegramAutoScheduleConfig> = {};

    if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
    if (typeof body.sendTime === 'string') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.sendTime)) {
        res.status(400).json({ error: 'ទម្រង់ម៉ោងមិនត្រឹមត្រូវទេ (ត្រូវជា HH:MM)។' });
        return;
      }
      patch.sendTime = body.sendTime;
    }
    if (body.mode === 'combined' || body.mode === 'per_staff') {
      patch.mode = body.mode;
    }
    if (body.scale === 2 || body.scale === 3) {
      patch.scale = body.scale;
    }
    if (typeof body.sendOnSubmit === 'boolean') {
      patch.sendOnSubmit = body.sendOnSubmit;
    }
    if (typeof body.skipIfEmpty === 'boolean') {
      patch.skipIfEmpty = body.skipIfEmpty;
    }

    const updated = await updateAutoConfigPatch(patch);
    res.json({ ok: true, config: updated });
  });

  app.post('/api/telegram/auto-send', async (req, res) => {
    const body = req.body ?? {};
    const date = sanitizeText(body.date, 20) || getCambodiaNow().date;
    const mode: TelegramAutoMode =
      body.mode === 'combined' || body.mode === 'per_staff'
        ? body.mode
        : getAutoConfig().mode;
    const scale: 2 | 3 =
      body.scale === 2 || body.scale === 3 ? body.scale : getAutoConfig().scale;

    const rawSnapshot = body.storeSnapshot as Partial<StoreData> | undefined;
    if (
      rawSnapshot &&
      Array.isArray(rawSnapshot.staff) &&
      Array.isArray(rawSnapshot.pages) &&
      Array.isArray(rawSnapshot.entries)
    ) {
      const snapshotStore: StoreData = {
        staff: rawSnapshot.staff,
        pages: rawSnapshot.pages,
        entries: rawSnapshot.entries,
      };
      const albums = buildAlbumsForDate(snapshotStore, date, mode);
      if (albums.length === 0) {
        const emptyMsg = `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${date} ដើម្បីផ្ញើទេ។`;
        res.status(400).json({
          ok: false,
          sentCount: 0,
          date,
          summary: emptyMsg,
          error: emptyMsg,
          config: getAutoConfig(),
        });
        return;
      }

      let sentCount = 0;
      for (const album of albums) {
        const result = await sendAlbumToTelegramGroup(album, scale);
        if (!result.ok) {
          const errMsg = result.error || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។';
          const updated = await updateAutoConfigPatch({
            lastSentAt: new Date().toISOString(),
            lastSentSummary: `បរាជ័យ (${date})៖ ${errMsg}`,
          });
          res.status(400).json({
            ok: false,
            sentCount,
            date,
            summary: errMsg,
            error: errMsg,
            config: updated,
          });
          return;
        }
        sentCount += 1;
      }

      const summary = `បានផ្ញើ ${sentCount} រូបភាព PNG (${scale}x) សម្រាប់ថ្ងៃ ${date} ដោយជោគជ័យ`;
      const updated = await updateAutoConfigPatch({
        lastSentAt: new Date().toISOString(),
        lastSentSummary: summary,
      });
      res.json({
        ok: true,
        sentCount,
        date,
        summary,
        config: updated,
      });
      return;
    }

    const result = await runAutoSendForDate({
      date,
      mode,
      scale,
      isScheduled: false,
      force: true,
    });

    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  async function handleCronTriggerRequest(req: express.Request, res: express.Response) {
    if (!isCronSecretAuthorized(req)) {
      res.status(401).json({ error: 'Unauthorized cron trigger.' });
      return;
    }

    const force = req.query.force === '1' || req.query.force === 'true';
    const checkSchedule =
      req.query.checkSchedule === '1' ||
      req.query.checkSchedule === 'true' ||
      req.query.scheduled === '1' ||
      req.query.scheduled === 'true';
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : undefined;
    const mode =
      req.query.mode === 'combined' || req.query.mode === 'per_staff'
        ? req.query.mode
        : undefined;
    const scale: 2 | 3 | undefined =
      req.query.scale === '2' ? 2 : req.query.scale === '3' ? 3 : undefined;

    const cfg = getAutoConfig();
    if (!force && !cfg.enabled) {
      res.json({
        ok: true,
        skipped: true,
        reason: 'disabled',
        sentCount: 0,
        date: date ?? getCambodiaNow().date,
        summary: 'មុខងារផ្ញើស្វ័យប្រវត្តិកំពុងបិទ។',
        config: cfg,
      });
      return;
    }

    if (checkSchedule && !force) {
      const nowKh = getCambodiaNow();
      if (nowKh.timeHHMM < cfg.sendTime) {
        res.json({
          ok: true,
          skipped: true,
          reason: 'before_send_time',
          sentCount: 0,
          date: date ?? nowKh.date,
          sendTime: cfg.sendTime,
          currentTime: nowKh.timeHHMM,
          summary: `មិនទាន់ដល់ម៉ោងកំណត់ (${cfg.sendTime} · បច្ចុប្បន្ន ${nowKh.timeHHMM})។`,
          config: cfg,
        });
        return;
      }
    }

    const result = await runAutoSendForDate({
      date,
      mode,
      scale,
      isScheduled: !force,
      force,
    });

    res.status(result.ok ? 200 : 400).json(result);
  }

  // External Cron/Webhook & Vercel Cron triggers (work even when no browser/Web app is open)
  app.get('/api/telegram/auto-send', handleCronTriggerRequest);
  app.get('/api/cron/telegram-report', handleCronTriggerRequest);

  app.get('/api/telegram/preview.png', (req, res) => {
    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getCambodiaNow().date;
    const mode: TelegramAutoMode =
      req.query.mode === 'per_staff' ? 'per_staff' : 'combined';
    const scale: 2 | 3 = req.query.scale === '2' ? 2 : 3;

    const albums = buildAlbumsForDate(store, targetDate, mode);
    if (albums.length === 0) {
      res.status(404).json({ error: `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${targetDate} ទេ។` });
      return;
    }
    const pngBuffer = renderServerAlbumToPngBuffer(albums[0], scale);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(pngBuffer);
  });

  app.post('/api/telegram/send-photo', async (req, res) => {
    const body = req.body ?? {};
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const caption = sanitizeText(body.caption, 4000);

    const match = imageDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'ទម្រង់រូបភាព PNG មិនត្រឹមត្រូវទេ។' });
      return;
    }

    try {
      const buffer = Buffer.from(match[1], 'base64');
      const result = await sendPngBufferToTelegram(buffer, caption, 'page-report.png');
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Telegram sendPhoto failed:', err);
      res.status(500).json({ error: 'មានបញ្ហាក្នុងការភ្ជាប់ទៅ Telegram API។' });
    }
  });

  // Background daily scheduler (runs every 30s without requiring any Web app tab open)
  const schedulerInterval = setInterval(() => {
    const config = getAutoConfig();
    if (!config.enabled) return;

    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) return;

    const { date: todayKh, timeHHMM } = getCambodiaNow();
    if (config.lastSentDate === todayKh) return;
    if (timeHHMM < config.sendTime) return;

    void runAutoSendForDate({
      date: todayKh,
      isScheduled: true,
      force: false,
    }).catch((err) => {
      console.error('Scheduled Telegram auto-send error:', err);
    });
  }, 30_000);
  schedulerInterval.unref();

  // Vite Dev Middleware or Static Production Build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});

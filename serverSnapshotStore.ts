import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DailyPageMetric,
  PagePlatform,
  SalesPage,
  StaffMember,
  StoreData,
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
} from './src/types.ts';

const FIREBASE_CERT_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const SNAPSHOT_KEY = 'pageflow_kh_snapshot_v1';
const BLOB_PATHNAME = 'pageflow-kh-snapshot.json';

let cachedProjectId: string | null = null;
let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const envId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (envId) {
    cachedProjectId = envId;
    return envId;
  }

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(import.meta.dirname ?? process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as {
          projectId?: string;
        };
        if (parsed.projectId) {
          cachedProjectId = parsed.projectId;
          return parsed.projectId;
        }
      }
    } catch {
      // Fallback below
    }
  }
  cachedProjectId = 'ai-studio-applet-webapp-26356';
  return cachedProjectId;
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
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

export function parseSafeExternalBaseUrl(raw: string): URL {
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid external URL protocol.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Private or loopback remote URL is not allowed.');
  }
  return parsed;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(segment.length / 4) * 4, '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

async function fetchFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const res = await fetch(FIREBASE_CERT_URL, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3_600_000;
  certCache = { certs, expiresAt: now + Math.max(60_000, ttlMs) };
  return certs;
}

export async function verifyFirebaseIdToken(
  token: string,
): Promise<{ uid: string; email: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid token format.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token header.');
  }

  const projectId = getFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (
    payload.aud !== projectId ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    payload.email_verified !== true
  ) {
    throw new Error('Invalid or expired Firebase token claims.');
  }

  const certs = await fetchFirebasePublicCerts();
  const pem = certs[header.kid];
  if (!pem) {
    throw new Error('Signing certificate not found for token kid.');
  }

  const signature = Buffer.from(
    sigB64.replace(/-/g, '+').replace(/_/g, '/'),
    'base64',
  );
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  if (!verifier.verify(pem, signature)) {
    throw new Error('Invalid Firebase token signature.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeInt(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(1_000_000, Math.floor(num));
}

function normalizePlatform(val: unknown): PagePlatform {
  return val === 'TikTok' || val === 'Instagram' || val === 'Telegram'
    ? val
    : 'Facebook';
}

export function normalizeTelegramAutoConfig(
  raw?: Partial<TelegramAutoScheduleConfig> | null,
): TelegramAutoScheduleConfig {
  const envTime = sanitizeText(process.env.TELEGRAM_AUTO_SEND_TIME, 10);
  const defaultTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(envTime)
    ? envTime
    : '20:00';
  const base: TelegramAutoScheduleConfig = {
    enabled: process.env.TELEGRAM_AUTO_SEND_ENABLED === 'true',
    sendTime: defaultTime,
    mode: 'per_staff',
    scale: 3,
    sendOnSubmit: false,
    skipIfEmpty: true,
  };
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
    lastSentDate:
      typeof raw.lastSentDate === 'string' ? raw.lastSentDate.slice(0, 20) : undefined,
    lastSentAt:
      typeof raw.lastSentAt === 'string' ? raw.lastSentAt.slice(0, 40) : undefined,
    lastSentSummary:
      typeof raw.lastSentSummary === 'string'
        ? raw.lastSentSummary.slice(0, 300)
        : undefined,
  };
}

export function sanitizeStoreData(raw: unknown): StoreData {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<StoreData>;

  const staff: StaffMember[] = Array.isArray(input.staff)
    ? input.staff.slice(0, 200).map((s) => ({
        id: sanitizeText(s?.id, 80),
        name: sanitizeText(s?.name, 100),
        role: sanitizeText(s?.role, 120),
        phone: sanitizeText(s?.phone, 40),
        status: s?.status === 'off' ? 'off' : 'active',
        assignedUid: sanitizeText(s?.assignedUid, 128) || undefined,
        createdAt: sanitizeText(s?.createdAt, 40) || new Date().toISOString(),
      }))
    : [];

  const pages: SalesPage[] = Array.isArray(input.pages)
    ? input.pages.slice(0, 300).map((p) => ({
        id: sanitizeText(p?.id, 80),
        name: sanitizeText(p?.name, 120),
        platform: normalizePlatform(p?.platform),
        staffId: sanitizeText(p?.staffId, 80),
        assignedUid: sanitizeText(p?.assignedUid, 128) || undefined,
        category: sanitizeText(p?.category, 120),
        isActive: p?.isActive !== false,
        createdAt: sanitizeText(p?.createdAt, 40) || new Date().toISOString(),
      }))
    : [];

  const entries: DailyPageMetric[] = Array.isArray(input.entries)
    ? input.entries.slice(0, 2000).map((e) => ({
        id: sanitizeText(e?.id, 80),
        batchId: sanitizeText(e?.batchId, 80) || undefined,
        date: sanitizeText(e?.date, 20),
        staffId: sanitizeText(e?.staffId, 80),
        pageId: sanitizeText(e?.pageId, 80),
        botAbandonedCount: sanitizeInt(e?.botAbandonedCount),
        customerRepliedCount: sanitizeInt(e?.customerRepliedCount),
        customerNoReplyCount: sanitizeInt(e?.customerNoReplyCount),
        staffSlowReplyCount: sanitizeInt(e?.staffSlowReplyCount),
        commentImagePostedCount: sanitizeInt(e?.commentImagePostedCount),
        commentImageNotPostedCount: sanitizeInt(e?.commentImageNotPostedCount),
        note: sanitizeText(e?.note, 500),
        updatedAt: sanitizeText(e?.updatedAt, 40) || new Date().toISOString(),
      }))
    : [];

  return {
    staff: staff.filter((s) => Boolean(s.id && s.name)),
    pages: pages.filter((p) => Boolean(p.id && p.name)),
    entries: entries.filter((e) => Boolean(e.id && e.date && e.pageId)),
    telegramAutoConfig: normalizeTelegramAutoConfig(input.telegramAutoConfig),
  };
}

function getKvCredentials(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    '';
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    '';
  if (!url || !token) return null;
  parseSafeExternalBaseUrl(url);
  return { url: url.replace(/\/$/, ''), token };
}

function getBlobToken(): string | null {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim() || '';
  return token || null;
}

export type SnapshotBackendType =
  | 'kv_redis'
  | 'vercel_blob'
  | 'remote_api'
  | 'store_json_url'
  | 'bundled_file'
  | 'none';

export function getSnapshotStorageInfo(): {
  configured: boolean;
  backend: SnapshotBackendType;
} {
  try {
    if (getKvCredentials()) return { configured: true, backend: 'kv_redis' };
  } catch {
    // Ignore invalid URL
  }
  if (getBlobToken()) return { configured: true, backend: 'vercel_blob' };
  if (process.env.PAGEFLOW_API_URL?.trim()) {
    return { configured: true, backend: 'remote_api' };
  }
  if (process.env.STORE_JSON_URL?.trim()) {
    return { configured: true, backend: 'store_json_url' };
  }
  return { configured: false, backend: 'none' };
}

async function readFromKv(): Promise<StoreData | null> {
  const kv = getKvCredentials();
  if (!kv) return null;
  const res = await fetch(`${kv.url}/get/${SNAPSHOT_KEY}`, {
    headers: {
      Authorization: `Bearer ${kv.token}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { result?: unknown };
  if (!json.result) return null;
  const parsed =
    typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
  return sanitizeStoreData(parsed);
}

async function writeToKv(store: StoreData): Promise<boolean> {
  const kv = getKvCredentials();
  if (!kv) return false;
  const res = await fetch(kv.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kv.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['SET', SNAPSHOT_KEY, JSON.stringify(store)]),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}

async function readFromBlob(): Promise<StoreData | null> {
  const token = getBlobToken();
  if (!token) return null;

  const listRes = await fetch(
    `https://blob.vercel-storage.com?prefix=${encodeURIComponent(BLOB_PATHNAME)}&limit=5`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!listRes.ok) return null;
  const listJson = (await listRes.json()) as {
    blobs?: Array<{ pathname?: string; url?: string }>;
  };
  const exact =
    listJson.blobs?.find((b) => b.pathname === BLOB_PATHNAME) ??
    listJson.blobs?.[0];
  if (!exact?.url) return null;

  const parsedBlobUrl = parseSafeExternalBaseUrl(exact.url);
  const dataRes = await fetch(parsedBlobUrl.toString(), {
    signal: AbortSignal.timeout(10_000),
  });
  if (!dataRes.ok) return null;
  const parsed = await dataRes.json();
  return sanitizeStoreData(parsed);
}

async function writeToBlob(store: StoreData): Promise<boolean> {
  const token = getBlobToken();
  if (!token) return false;

  const res = await fetch(`https://blob.vercel-storage.com/${BLOB_PATHNAME}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
    },
    body: JSON.stringify(store),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}

export function readBundledStore(): StoreData | null {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'store.json'),
    path.resolve(import.meta.dirname ?? process.cwd(), 'data', 'store.json'),
    path.resolve(import.meta.dirname ?? process.cwd(), '../../data/store.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        return sanitizeStoreData(raw);
      }
    } catch {
      // Continue trying fallback paths
    }
  }
  return null;
}

export async function saveSyncedSnapshot(
  store: StoreData,
  authBearerToken?: string,
): Promise<{ saved: boolean; backend: SnapshotBackendType }> {
  const clean = sanitizeStoreData(store);

  if (await writeToKv(clean)) {
    return { saved: true, backend: 'kv_redis' };
  }
  if (await writeToBlob(clean)) {
    return { saved: true, backend: 'vercel_blob' };
  }

  const rawPageflowUrl = process.env.PAGEFLOW_API_URL?.trim() ?? '';
  if (rawPageflowUrl) {
    const baseUrl = parseSafeExternalBaseUrl(rawPageflowUrl);
    const target = new URL('/api/sync-snapshot', baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authBearerToken) {
      headers.Authorization = `Bearer ${authBearerToken}`;
    } else {
      const cronSecret =
        process.env.CRON_SECRET?.trim() ||
        process.env.TELEGRAM_CRON_SECRET?.trim() ||
        '';
      if (cronSecret) headers.Authorization = `Bearer ${cronSecret}`;
    }
    const res = await fetch(target.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(clean),
      signal: AbortSignal.timeout(12_000),
    });
    if (res.ok) {
      return { saved: true, backend: 'remote_api' };
    }
  }

  return { saved: false, backend: 'none' };
}

export async function loadSyncedSnapshot(): Promise<{
  store: StoreData | null;
  backend: SnapshotBackendType;
}> {
  const kvStore = await readFromKv().catch(() => null);
  if (kvStore) return { store: kvStore, backend: 'kv_redis' };

  const blobStore = await readFromBlob().catch(() => null);
  if (blobStore) return { store: blobStore, backend: 'vercel_blob' };

  const rawPageflowUrl = process.env.PAGEFLOW_API_URL?.trim() ?? '';
  if (rawPageflowUrl) {
    const baseUrl = parseSafeExternalBaseUrl(rawPageflowUrl);
    const stateUrl = new URL('/api/state', baseUrl);
    const stateRes = await fetch(stateUrl.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (stateRes.ok) {
      const parsed = await stateRes.json();
      return { store: sanitizeStoreData(parsed), backend: 'remote_api' };
    }
  }

  const rawStoreJsonUrl = process.env.STORE_JSON_URL?.trim() ?? '';
  if (rawStoreJsonUrl) {
    const storeUrl = parseSafeExternalBaseUrl(rawStoreJsonUrl);
    const storeRes = await fetch(storeUrl.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (storeRes.ok) {
      const parsed = await storeRes.json();
      return { store: sanitizeStoreData(parsed), backend: 'store_json_url' };
    }
  }

  const bundled = readBundledStore();
  if (bundled) return { store: bundled, backend: 'bundled_file' };

  return { store: null, backend: 'none' };
}

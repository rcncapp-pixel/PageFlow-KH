import fs from 'fs';
import path from 'path';
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import type {
  DailyPageMetric,
  SalesPage,
  StaffMember,
  StoreData,
  TelegramAutoMode,
} from './src/types.ts';

let fontsRegistered = false;

function resolveFontPath(fileName: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'fonts', fileName),
    path.resolve(import.meta.dirname ?? process.cwd(), 'fonts', fileName),
    path.resolve(import.meta.dirname ?? process.cwd(), '../../fonts', fileName),
    `/usr/share/fonts/truetype/noto/${fileName}`,
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function ensureKhmerFontsRegistered(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;

  const fontFiles: Array<{ file: string; family: string }> = [
    { file: 'NotoSansKhmer-Regular.ttf', family: 'Noto Sans Khmer' },
    { file: 'NotoSansKhmer-Bold.ttf', family: 'Noto Sans Khmer' },
    { file: 'NotoSans-Regular.ttf', family: 'Noto Sans' },
    { file: 'NotoSans-Bold.ttf', family: 'Noto Sans' },
  ];

  for (const font of fontFiles) {
    try {
      const resolved = resolveFontPath(font.file);
      if (resolved) {
        GlobalFonts.registerFromPath(resolved, font.family);
      }
    } catch {
      // Ignore optional font registration failure if system font is already loaded
    }
  }
}

export interface ServerAlbumItem {
  entry: DailyPageMetric;
  page: SalesPage | undefined;
  staff: StaffMember | undefined;
}

export interface ServerReportAlbum {
  albumKey: string;
  date: string;
  staffId: string;
  staff: StaffMember | undefined;
  updatedAt: string;
  items: ServerAlbumItem[];
  totals: {
    botAbandonedCount: number;
    customerRepliedCount: number;
    customerNoReplyCount: number;
    staffSlowReplyCount: number;
    commentImagePostedCount: number;
    commentImageNotPostedCount: number;
  };
}

export function getCambodiaNow(): { date: string; timeHHMM: string; displayTime: string } {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getPart = (parts: Intl.DateTimeFormatPart[], type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const y = getPart(dateParts, 'year');
  const m = getPart(dateParts, 'month');
  const d = getPart(dateParts, 'day');
  const hh = getPart(timeParts, 'hour');
  const mm = getPart(timeParts, 'minute');

  return {
    date: `${y}-${m}-${d}`,
    timeHHMM: `${hh}:${mm}`,
    displayTime: `${y}-${m}-${d} ${hh}:${mm}`,
  };
}

export function buildAlbumFromEntries(
  entries: DailyPageMetric[],
  staffList: StaffMember[],
  pagesList: SalesPage[],
  options: {
    albumKey: string;
    date: string;
    staffId: string;
    staffOverride?: StaffMember;
  },
): ServerReportAlbum | null {
  if (entries.length === 0) return null;

  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const pageMap = new Map(pagesList.map((p) => [p.id, p]));

  const totals = {
    botAbandonedCount: 0,
    customerRepliedCount: 0,
    customerNoReplyCount: 0,
    staffSlowReplyCount: 0,
    commentImagePostedCount: 0,
    commentImageNotPostedCount: 0,
  };

  let latestUpdated = entries[0].updatedAt;
  const items: ServerAlbumItem[] = entries.map((entry) => {
    totals.botAbandonedCount += entry.botAbandonedCount;
    totals.customerRepliedCount += entry.customerRepliedCount;
    totals.customerNoReplyCount += entry.customerNoReplyCount;
    totals.staffSlowReplyCount += entry.staffSlowReplyCount;
    totals.commentImagePostedCount += entry.commentImagePostedCount;
    totals.commentImageNotPostedCount += entry.commentImageNotPostedCount;
    if (entry.updatedAt > latestUpdated) {
      latestUpdated = entry.updatedAt;
    }

    return {
      entry,
      page: pageMap.get(entry.pageId),
      staff: staffMap.get(entry.staffId),
    };
  });

  const resolvedStaff =
    options.staffOverride ??
    (options.staffId === 'all'
      ? {
          id: 'all',
          name: 'បុគ្គលិកទាំងអស់',
          role: '',
          phone: '',
          status: 'active' as const,
          createdAt: '',
        }
      : staffMap.get(options.staffId));

  return {
    albumKey: options.albumKey,
    date: options.date,
    staffId: options.staffId,
    staff: resolvedStaff,
    updatedAt: latestUpdated,
    items,
    totals,
  };
}

export function buildAlbumsForDate(
  store: StoreData,
  date: string,
  mode: TelegramAutoMode,
): ServerReportAlbum[] {
  const dayEntries = store.entries.filter((e) => e.date === date);
  if (dayEntries.length === 0) return [];

  if (mode === 'combined') {
    const album = buildAlbumFromEntries(dayEntries, store.staff, store.pages, {
      albumKey: `auto_combined_${date}`,
      date,
      staffId: 'all',
    });
    return album ? [album] : [];
  }

  // Group by staffId for per_staff mode
  const grouped = new Map<string, DailyPageMetric[]>();
  for (const entry of dayEntries) {
    const list = grouped.get(entry.staffId) ?? [];
    list.push(entry);
    grouped.set(entry.staffId, list);
  }

  const albums: ServerReportAlbum[] = [];
  for (const [staffId, staffEntries] of grouped.entries()) {
    const album = buildAlbumFromEntries(staffEntries, store.staff, store.pages, {
      albumKey: `auto_staff_${staffId}_${date}`,
      date,
      staffId,
    });
    if (album) albums.push(album);
  }

  return albums;
}

function drawRoundedRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
): string {
  if (!text) return '—';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function renderServerAlbumToPngBuffer(
  album: ServerReportAlbum,
  scale: 2 | 3 = 3,
): Buffer {
  ensureKhmerFontsRegistered();

  const width = 1480;
  const padX = 44;
  const headerH = 122;
  const kpiH = 88;
  const tableHeaderH = 48;
  const rowH = 56;
  const totalRowH = 52;
  const footerH = 48;
  const tableTop = headerH + kpiH + 34;
  const height =
    tableTop + tableHeaderH + album.items.length * rowH + totalRowH + footerH + 24;

  const canvas = createCanvas(width * scale, height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const fontSans = '"Noto Sans Khmer", "Noto Sans", "DejaVu Sans", sans-serif';
  const fontMono = '"JetBrains Mono", "Noto Sans Khmer", "DejaVu Sans Mono", monospace';

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = '#4F46E5';
  ctx.fillRect(0, headerH - 4, width, 4);

  const staffName = album.staff?.name ?? 'បុគ្គលិក';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold 26px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('របាយការណ៍តាមដាន Page លក់ប្រចាំថ្ងៃ', padX, 44);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `normal 15px ${fontSans}`;
  ctx.fillText(
    `បុគ្គលិក៖ ${staffName}   ·   កាលបរិច្ឆេទ៖ ${album.date}   ·   ចំនួន៖ ${album.items.length} Page លក់`,
    padX,
    82,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A5B4FC';
  ctx.font = `bold 18px ${fontSans}`;
  ctx.fillText('PageFlow KH', width - padX, 46);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `normal 12px ${fontSans}`;
  ctx.fillText(
    scale === 3 ? 'Auto Standard PNG (3x Ultra-HD)' : 'Auto Standard PNG (2x HD)',
    width - padX,
    76,
  );

  // 4 KPI Cards Strip
  const kpiY = headerH + 18;
  const kpiW = (width - padX * 2 - 36) / 4;
  const totalComments =
    album.totals.commentImagePostedCount + album.totals.commentImageNotPostedCount;
  const commentPct =
    totalComments > 0
      ? Math.round((album.totals.commentImagePostedCount / totalComments) * 100)
      : 0;

  const kpis = [
    {
      label: 'អតិថិជនតបឆាត / មិនតប',
      value: `${album.totals.customerRepliedCount} / ${album.totals.customerNoReplyCount}`,
      sub: 'អតិថិជនឆ្លើយតប និងមិនតបឆាត',
      valColor: '#047857',
    },
    {
      label: 'អតិថិជនចុចឆាតបតចោល',
      value: `${album.totals.botAbandonedCount}`,
      sub: 'ចុចចូល Chatbot រួចបិទចោល',
      valColor: '#B45309',
    },
    {
      label: 'បុគ្គលិកតបឆាតយឺត',
      value: `${album.totals.staffSlowReplyCount}`,
      sub: 'ករណីតបយឺតសរុប',
      valColor: album.totals.staffSlowReplyCount > 5 ? '#BE123C' : '#0F172A',
    },
    {
      label: 'Comment រូបភាពក្នុង Page',
      value: `${commentPct}%`,
      sub: `បានផុស ${album.totals.commentImagePostedCount} · អត់ ${album.totals.commentImageNotPostedCount}`,
      valColor: '#4338CA',
    },
  ];

  kpis.forEach((k, i) => {
    const kx = padX + i * (kpiW + 12);
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRect(ctx, kx, kpiY, kpiW, kpiH, 10);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `normal 12px ${fontSans}`;
    ctx.fillText(k.label, kx + 16, kpiY + 22);

    ctx.fillStyle = k.valColor;
    ctx.font = `bold 22px ${fontMono}`;
    ctx.fillText(k.value, kx + 16, kpiY + 50);

    ctx.fillStyle = '#64748B';
    ctx.font = `normal 11.5px ${fontSans}`;
    ctx.fillText(k.sub, kx + 16, kpiY + 73);
  });

  // Table Geometry (total width = 1392)
  const tableW = width - padX * 2;
  const cols = [
    { label: 'ល.រ', width: 48, align: 'center' as const },
    { label: 'Page លក់', width: 310, align: 'left' as const },
    { label: 'បតចោល', width: 86, align: 'right' as const },
    { label: 'អតិថិជនតប', width: 96, align: 'right' as const },
    { label: 'មិនតបឆាត', width: 90, align: 'right' as const },
    { label: 'តបយឺត', width: 82, align: 'right' as const },
    { label: 'ផុសរូប Comment', width: 122, align: 'right' as const },
    { label: 'មិនបានផុសរូប', width: 112, align: 'right' as const },
    { label: 'កំណត់ចំណាំ', width: 446, align: 'left' as const },
  ];

  // Table Header
  ctx.fillStyle = '#1E293B';
  drawRoundedRect(ctx, padX, tableTop, tableW, tableHeaderH, 8);
  ctx.fill();
  ctx.fillRect(padX, tableTop + tableHeaderH - 8, tableW, 8);

  let cx = padX;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `bold 12px ${fontSans}`;
  cols.forEach((col) => {
    ctx.textAlign = col.align;
    const tx =
      col.align === 'center'
        ? cx + col.width / 2
        : col.align === 'right'
          ? cx + col.width - 12
          : cx + 14;
    ctx.fillText(col.label, tx, tableTop + tableHeaderH / 2);
    cx += col.width;
  });

  const uniqueStaffIds = new Set(album.items.map((item) => item.entry.staffId));
  const showStaffInRow = uniqueStaffIds.size > 1 || album.staffId === 'all';

  // Table Body Rows
  album.items.forEach((item, idx) => {
    const ry = tableTop + tableHeaderH + idx * rowH;
    ctx.fillStyle = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(padX, ry, tableW, rowH);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, ry + rowH);
    ctx.lineTo(padX + tableW, ry + rowH);
    ctx.stroke();

    const pageSub = showStaffInRow
      ? `${item.staff?.name ?? 'បុគ្គលិក'} · ${item.page?.platform ?? ''}`
      : (item.page?.platform ?? '');

    const vals = [
      { text: String(idx + 1), color: '#64748B', mono: true, bold: false },
      {
        text: item.page?.name ?? 'Page',
        sub: pageSub,
        color: '#0F172A',
        mono: false,
        bold: true,
      },
      { text: String(item.entry.botAbandonedCount), color: '#B45309', mono: true, bold: false },
      { text: String(item.entry.customerRepliedCount), color: '#047857', mono: true, bold: true },
      { text: String(item.entry.customerNoReplyCount), color: '#334155', mono: true, bold: false },
      {
        text: String(item.entry.staffSlowReplyCount),
        color: item.entry.staffSlowReplyCount >= 4 ? '#BE123C' : '#334155',
        mono: true,
        bold: true,
      },
      { text: String(item.entry.commentImagePostedCount), color: '#047857', mono: true, bold: false },
      {
        text: String(item.entry.commentImageNotPostedCount),
        color: item.entry.commentImageNotPostedCount > 0 ? '#BE123C' : '#64748B',
        mono: true,
        bold: false,
      },
      { text: item.entry.note || '—', color: '#475569', mono: false, bold: false },
    ];

    let rx = padX;
    vals.forEach((cell, cIdx) => {
      const col = cols[cIdx];
      ctx.textAlign = col.align;
      const tx =
        col.align === 'center'
          ? rx + col.width / 2
          : col.align === 'right'
            ? rx + col.width - 12
            : rx + 14;

      ctx.fillStyle = cell.color;
      ctx.font = `${cell.bold ? 'bold' : 'normal'} ${cell.mono ? '13.5px' : '12.5px'} ${
        cell.mono ? fontMono : fontSans
      }`;

      if ('sub' in cell && cell.sub) {
        const title = truncateText(ctx, cell.text, col.width - 24);
        ctx.fillText(title, tx, ry + 20);
        ctx.fillStyle = '#64748B';
        ctx.font = `normal 11px ${fontSans}`;
        ctx.fillText(cell.sub, tx, ry + 38);
      } else {
        const clipped = truncateText(ctx, cell.text, col.width - 24);
        ctx.fillText(clipped, tx, ry + rowH / 2);
      }
      rx += col.width;
    });
  });

  // Totals Row
  const ty = tableTop + tableHeaderH + album.items.length * rowH;
  ctx.fillStyle = '#EEF2FF';
  ctx.fillRect(padX, ty, tableW, totalRowH);
  ctx.strokeStyle = '#4F46E5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, ty);
  ctx.lineTo(padX + tableW, ty);
  ctx.stroke();

  const totalCells = [
    '',
    `សរុបរួម (${album.items.length} Page)`,
    String(album.totals.botAbandonedCount),
    String(album.totals.customerRepliedCount),
    String(album.totals.customerNoReplyCount),
    String(album.totals.staffSlowReplyCount),
    String(album.totals.commentImagePostedCount),
    String(album.totals.commentImageNotPostedCount),
    '',
  ];

  let txPos = padX;
  totalCells.forEach((val, cIdx) => {
    const col = cols[cIdx];
    ctx.textAlign = col.align;
    const tx =
      col.align === 'center'
        ? txPos + col.width / 2
        : col.align === 'right'
          ? txPos + col.width - 12
          : txPos + 14;
    ctx.fillStyle = '#0F172A';
    ctx.font = `bold ${cIdx >= 2 && cIdx <= 7 ? '14px' : '13px'} ${
      cIdx >= 2 && cIdx <= 7 ? fontMono : fontSans
    }`;
    ctx.fillText(val, tx, ty + totalRowH / 2);
    txPos += col.width;
  });

  // Outer Frame Border around Table
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    padX,
    tableTop,
    tableW,
    tableHeaderH + album.items.length * rowH + totalRowH,
  );

  // Footer
  const fy = ty + totalRowH + 28;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `normal 11.5px ${fontSans}`;
  ctx.fillText(
    `ផ្ញើដោយស្វ័យប្រវត្តិពី PageFlow KH · ${getCambodiaNow().displayTime} (ម៉ោងកម្ពុជា)`,
    padX,
    fy,
  );

  return canvas.toBuffer('image/png');
}

export function buildServerAlbumTelegramCaption(album: ServerReportAlbum): string {
  const staffName = album.staff?.name ?? 'បុគ្គលិក';
  const headerLines = [
    `📊 របាយការណ៍ Album Page លក់ (${album.date})`,
    `👤 បុគ្គលិក៖ ${staffName} (${album.items.length} Page)`,
  ];

  const pageBlocks = album.items.map((item) => {
    const pageName = item.page?.name ?? 'Page';
    const platform = item.page?.platform ?? 'Facebook';
    const entryDate = item.entry.date || album.date;
    const noteText = item.entry.note ? ` ${item.entry.note}` : '';
    return [
      `📌 ${pageName}`,
      `🌐 ${platform} · ${entryDate}`,
      `- 🤖 អតិថិជនចុចឆាតបតចោល៖ ${item.entry.botAbandonedCount}`,
      `- 💬 អតិថិជនតបឆាត៖ ${item.entry.customerRepliedCount}`,
      `- 🔕 អតិថិជនមិនតបឆាត៖ ${item.entry.customerNoReplyCount}`,
      `- ⏳ បុគ្គលិកតបឆាតយឺត៖ ${item.entry.staffSlowReplyCount}`,
      `- 🖼️ បុគ្គលិកបានផុស Comment រូបក្នុង Page៖ បានផុស ${item.entry.commentImagePostedCount} / មិនបានផុស ${item.entry.commentImageNotPostedCount}`,
      `- 📝 កំណត់ចំណាំ៖${noteText}`,
    ].join('\n');
  });

  return `${headerLines.join('\n')}\n${pageBlocks.join('\n\n')}`;
}

export async function sendPngBufferToTelegram(
  pngBuffer: Buffer,
  caption: string,
  filename = 'page-report.png',
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    return {
      ok: false,
      error: 'មិនទាន់បានកំណត់ TELEGRAM_BOT_TOKEN និង TELEGRAM_CHAT_ID នៅលើម៉ាស៊ីនមេទេ។',
    };
  }

  const formData = new FormData();
  formData.append('chat_id', chatId);
  formData.append('photo', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), filename);

  const needsFollowUpMessage = caption.length > 1024;
  if (caption && !needsFollowUpMessage) {
    formData.append('caption', caption);
  } else if (needsFollowUpMessage) {
    const headerOnly = caption.split('\n').slice(0, 2).join('\n');
    formData.append('caption', headerOnly);
  }

  const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: formData,
  });
  const tgJson = (await tgRes.json()) as { ok?: boolean; description?: string };
  if (!tgRes.ok || !tgJson.ok) {
    return {
      ok: false,
      error: tgJson.description || 'ការផ្ញើទៅ Telegram Group បរាជ័យ។',
    };
  }

  if (needsFollowUpMessage) {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: caption,
      }),
    });
  }

  return { ok: true };
}

export async function sendAlbumToTelegramGroup(
  album: ServerReportAlbum,
  scale: 2 | 3 = 3,
): Promise<{ ok: boolean; error?: string }> {
  const pngBuffer = renderServerAlbumToPngBuffer(album, scale);
  const caption = buildServerAlbumTelegramCaption(album);
  const safeDate = album.date.replace(/[^0-9-]/g, '') || 'report';
  return sendPngBufferToTelegram(pngBuffer, caption, `PageReport_${safeDate}.png`);
}

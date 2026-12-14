import ExcelJS from 'exceljs';
import type { DailyPageMetric, SalesPage, StaffMember } from '../types.ts';

export interface AlbumItem {
  entry: DailyPageMetric;
  page: SalesPage | undefined;
  staff: StaffMember | undefined;
}

export interface ReportAlbum {
  albumKey: string;
  date: string;
  staffId: string;
  staff: StaffMember | undefined;
  updatedAt: string;
  items: AlbumItem[];
  totals: {
    botAbandonedCount: number;
    customerRepliedCount: number;
    customerNoReplyCount: number;
    staffSlowReplyCount: number;
    commentImagePostedCount: number;
    commentImageNotPostedCount: number;
  };
}

function safeFileSegment(input: string): string {
  return input
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 40);
}

export async function exportAlbumToExcel(album: ReportAlbum): Promise<void> {
  const staffName = album.staff?.name ?? 'បុគ្គលិក';
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PageFlow KH';
  wb.created = new Date();

  const ws = wb.addWorksheet('Page Album Report', {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
    views: [{ showGridLines: true }],
  });

  const fontName = 'Kantumruy Pro';
  const thinBorder: ExcelJS.Border = {
    style: 'thin',
    color: { argb: 'FFCBD5E1' },
  };
  const cellBorders: Partial<ExcelJS.Borders> = {
    top: thinBorder,
    left: thinBorder,
    bottom: thinBorder,
    right: thinBorder,
  };

  ws.columns = [
    { key: 'no', width: 7 },
    { key: 'page', width: 34 },
    { key: 'botAbandoned', width: 15 },
    { key: 'replied', width: 15 },
    { key: 'noReply', width: 14 },
    { key: 'slowReply', width: 12 },
    { key: 'commentPosted', width: 22 },
    { key: 'commentMissed', width: 18 },
    { key: 'note', width: 32 },
  ];

  // Row 1: Title
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'របាយការណ៍តាមដាន Page លក់ប្រចាំថ្ងៃ (PageFlow KH)';
  titleCell.font = {
    name: fontName,
    size: 16,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 30;

  // Row 2: Metadata line
  ws.mergeCells('A2:I2');
  const metaCell = ws.getCell('A2');
  metaCell.value = {
    richText: [
      {
        text: 'បុគ្គលិក៖ ',
        font: { name: fontName, size: 10, color: { argb: 'FF475569' } },
      },
      {
        text: staffName,
        font: { name: fontName, size: 10, bold: true, color: { argb: 'FF0F172A' } },
      },
      {
        text: '  ·  កាលបរិច្ឆេទ៖ ',
        font: { name: fontName, size: 10, color: { argb: 'FF475569' } },
      },
      {
        text: album.date,
        font: { name: fontName, size: 10, bold: true, color: { argb: 'FF0F172A' } },
      },
      {
        text: '  ·  ចំនួន៖ ',
        font: { name: fontName, size: 10, color: { argb: 'FF475569' } },
      },
      {
        text: `${album.items.length} Page`,
        font: { name: fontName, size: 10, bold: true, color: { argb: 'FF0F172A' } },
      },
    ],
  };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(2).height = 22;

  // Row 3: Spacer
  ws.getRow(3).height = 8;

  // Row 4: Dark Header Row (#1E293B)
  const headers = [
    'ល.រ',
    'Page លក់',
    'ឆាតបតចោល',
    'អតិថិជនតប',
    'មិនតបឆាត',
    'តបយឺត',
    'បានផុសរូប Comment',
    'មិនបានផុសរូប',
    'កំណត់ចំណាំ',
  ];
  const headerRow = ws.getRow(4);
  headerRow.height = 28;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = {
      name: fontName,
      size: 10,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 0 ? 'center' : idx === 1 || idx === 8 ? 'left' : 'right',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E293B' } },
      bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  // Check if multiple staff members appear in this album
  const uniqueStaffIds = new Set(album.items.map((item) => item.entry.staffId));
  const showStaffInRow = uniqueStaffIds.size > 1 || album.staffId === 'all';

  const firstDataRow = 5;
  album.items.forEach((item, index) => {
    const rowIdx = firstDataRow + index;
    const row = ws.getRow(rowIdx);
    row.height = 38;
    const rowBg = index % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';

    const pageTitle = item.page?.name ?? 'Page';
    const subLine = showStaffInRow
      ? `${item.staff?.name ?? 'បុគ្គលិក'} · ${item.page?.platform ?? 'Facebook'}`
      : (item.page?.platform ?? 'Facebook');

    const c1 = row.getCell(1);
    c1.value = index + 1;
    c1.font = { name: fontName, size: 10.5, color: { argb: 'FF0F172A' } };
    c1.alignment = { vertical: 'middle', horizontal: 'center' };

    const c2 = row.getCell(2);
    c2.value = {
      richText: [
        {
          text: `${pageTitle}\n`,
          font: { name: fontName, size: 10.5, bold: true, color: { argb: 'FF0F172A' } },
        },
        {
          text: subLine,
          font: { name: fontName, size: 9.5, color: { argb: 'FF64748B' } },
        },
      ],
    };
    c2.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

    const c3 = row.getCell(3);
    c3.value = item.entry.botAbandonedCount;
    c3.font = { name: fontName, size: 10.5, color: { argb: 'FFB45309' } };
    c3.alignment = { vertical: 'middle', horizontal: 'right' };

    const c4 = row.getCell(4);
    c4.value = item.entry.customerRepliedCount;
    c4.font = { name: fontName, size: 10.5, bold: true, color: { argb: 'FF047857' } };
    c4.alignment = { vertical: 'middle', horizontal: 'right' };

    const c5 = row.getCell(5);
    c5.value = item.entry.customerNoReplyCount;
    c5.font = { name: fontName, size: 10.5, color: { argb: 'FF0F172A' } };
    c5.alignment = { vertical: 'middle', horizontal: 'right' };

    const c6 = row.getCell(6);
    c6.value = item.entry.staffSlowReplyCount;
    c6.font = { name: fontName, size: 10.5, bold: true, color: { argb: 'FFBE123C' } };
    c6.alignment = { vertical: 'middle', horizontal: 'right' };

    const c7 = row.getCell(7);
    c7.value = item.entry.commentImagePostedCount;
    c7.font = { name: fontName, size: 10.5, color: { argb: 'FF047857' } };
    c7.alignment = { vertical: 'middle', horizontal: 'right' };

    const c8 = row.getCell(8);
    c8.value = item.entry.commentImageNotPostedCount;
    c8.font = { name: fontName, size: 10.5, color: { argb: 'FFBE123C' } };
    c8.alignment = { vertical: 'middle', horizontal: 'right' };

    const c9 = row.getCell(9);
    c9.value = item.entry.note || '—';
    c9.font = { name: fontName, size: 10, color: { argb: 'FF475569' } };
    c9.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

    for (let col = 1; col <= 9; col++) {
      const cell = row.getCell(col);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowBg },
      };
      cell.border = cellBorders;
    }
  });

  // Summary Totals Row
  const lastDataRow = firstDataRow + album.items.length - 1;
  const totalRowIdx = lastDataRow + 1;
  ws.mergeCells(`A${totalRowIdx}:B${totalRowIdx}`);
  const totalRow = ws.getRow(totalRowIdx);
  totalRow.height = 28;

  const totalLabelCell = totalRow.getCell(1);
  totalLabelCell.value = `សរុបរួម (${album.items.length} Page)`;
  totalLabelCell.font = {
    name: fontName,
    size: 10.5,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  totalLabelCell.alignment = { vertical: 'middle', horizontal: 'left' };

  const sumCols: Array<{ col: number; letter: string; result: number }> = [
    { col: 3, letter: 'C', result: album.totals.botAbandonedCount },
    { col: 4, letter: 'D', result: album.totals.customerRepliedCount },
    { col: 5, letter: 'E', result: album.totals.customerNoReplyCount },
    { col: 6, letter: 'F', result: album.totals.staffSlowReplyCount },
    { col: 7, letter: 'G', result: album.totals.commentImagePostedCount },
    { col: 8, letter: 'H', result: album.totals.commentImageNotPostedCount },
  ];

  sumCols.forEach(({ col, letter, result }) => {
    const cell = totalRow.getCell(col);
    cell.value =
      album.items.length > 0
        ? { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, result }
        : result;
    cell.font = {
      name: fontName,
      size: 10.5,
      bold: true,
      color: { argb: 'FF0F172A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const totalBorders: Partial<ExcelJS.Borders> = {
    top: { style: 'medium', color: { argb: 'FF4F46E5' } },
    bottom: thinBorder,
    left: thinBorder,
    right: thinBorder,
  };

  for (let col = 1; col <= 9; col++) {
    const cell = totalRow.getCell(col);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEEF2FF' },
    };
    cell.border = totalBorders;
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Album_${safeFileSegment(staffName)}_${album.date}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportAlbumToWord(album: ReportAlbum): void {
  const staffName = album.staff?.name ?? 'បុគ្គលិក';
  const rowsHtml = album.items
    .map((item, idx) => {
      const bg = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      return `
        <tr style="background:${bg};">
          <td style="text-align:center;">${idx + 1}</td>
          <td><strong>${escapeHtml(item.page?.name ?? 'Page')}</strong><br/><span style="color:#64748B;font-size:10pt;">${escapeHtml(item.page?.platform ?? '')}</span></td>
          <td style="text-align:right;color:#B45309;">${item.entry.botAbandonedCount}</td>
          <td style="text-align:right;color:#047857;font-weight:bold;">${item.entry.customerRepliedCount}</td>
          <td style="text-align:right;">${item.entry.customerNoReplyCount}</td>
          <td style="text-align:right;color:#BE123C;font-weight:bold;">${item.entry.staffSlowReplyCount}</td>
          <td style="text-align:right;color:#047857;">${item.entry.commentImagePostedCount}</td>
          <td style="text-align:right;color:#BE123C;">${item.entry.commentImageNotPostedCount}</td>
          <td>${escapeHtml(item.entry.note || '—')}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>Album Report - ${escapeHtml(staffName)}</title>
      <style>
        @page Section1 { size: 29.7cm 21.0cm; mso-page-orientation: landscape; margin: 1.2cm; }
        div.Section1 { page: Section1; }
        body { font-family: 'Kantumruy Pro', 'Khmer OS Siemreap', 'Segoe UI', Arial, sans-serif; color: #0F172A; font-size: 10.5pt; }
        h1 { font-size: 16pt; margin: 0 0 4px 0; color: #0F172A; }
        p.meta { margin: 0 0 14px 0; color: #475569; font-size: 10pt; }
        table { border-collapse: collapse; width: 100%; }
        th, td { border: 1px solid #CBD5E1; padding: 6px 8px; vertical-align: middle; }
        th { background-color: #1E293B; color: #FFFFFF; font-size: 9.5pt; text-align: right; }
        th.left { text-align: left; }
        th.center { text-align: center; }
        tr.total td { background-color: #EEF2FF; font-weight: bold; color: #0F172A; border-top: 2px solid #4F46E5; }
      </style>
    </head>
    <body>
      <div class="Section1">
        <h1>របាយការណ៍តាមដាន Page លក់ប្រចាំថ្ងៃ (PageFlow KH)</h1>
        <p class="meta">បុគ្គលិក៖ <strong>${escapeHtml(staffName)}</strong> &nbsp;·&nbsp; កាលបរិច្ឆេទ៖ <strong>${escapeHtml(album.date)}</strong> &nbsp;·&nbsp; ចំនួន៖ <strong>${album.items.length} Page</strong></p>
        <table>
          <thead>
            <tr>
              <th class="center">ល.រ</th>
              <th class="left">Page លក់</th>
              <th>ឆាតបតចោល</th>
              <th>អតិថិជនតប</th>
              <th>មិនតបឆាត</th>
              <th>តបយឺត</th>
              <th>បានផុសរូប Comment</th>
              <th>មិនបានផុសរូប</th>
              <th class="left">កំណត់ចំណាំ</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="total">
              <td colspan="2">សរុបរួម (${album.items.length} Page)</td>
              <td style="text-align:right;">${album.totals.botAbandonedCount}</td>
              <td style="text-align:right;">${album.totals.customerRepliedCount}</td>
              <td style="text-align:right;">${album.totals.customerNoReplyCount}</td>
              <td style="text-align:right;">${album.totals.staffSlowReplyCount}</td>
              <td style="text-align:right;">${album.totals.commentImagePostedCount}</td>
              <td style="text-align:right;">${album.totals.commentImageNotPostedCount}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Album_${safeFileSegment(staffName)}_${album.date}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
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
  ctx: CanvasRenderingContext2D,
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

export async function renderAlbumToPngCanvas(
  album: ReportAlbum,
  scale: 2 | 3 = 3,
): Promise<HTMLCanvasElement> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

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

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const fontSans = '"Kantumruy Pro", "Plus Jakarta Sans", sans-serif';
  const fontMono = '"JetBrains Mono", "Kantumruy Pro", monospace';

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
  ctx.font = `700 26px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('របាយការណ៍តាមដាន Page លក់ប្រចាំថ្ងៃ', padX, 44);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 15px ${fontSans}`;
  ctx.fillText(
    `បុគ្គលិក៖ ${staffName}   ·   កាលបរិច្ឆេទ៖ ${album.date}   ·   ចំនួន៖ ${album.items.length} Page លក់`,
    padX,
    82,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A5B4FC';
  ctx.font = `700 18px ${fontSans}`;
  ctx.fillText('PageFlow KH', width - padX, 46);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 12px ${fontSans}`;
  ctx.fillText(
    scale === 3 ? 'Ultra-HD Standard PNG (3x)' : 'HD Standard PNG (2x)',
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
    ctx.font = `500 12px ${fontSans}`;
    ctx.fillText(k.label, kx + 16, kpiY + 22);

    ctx.fillStyle = k.valColor;
    ctx.font = `700 22px ${fontMono}`;
    ctx.fillText(k.value, kx + 16, kpiY + 50);

    ctx.fillStyle = '#64748B';
    ctx.font = `400 11.5px ${fontSans}`;
    ctx.fillText(k.sub, kx + 16, kpiY + 73);
  });

  // Table Geometry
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

  // Table Outer Border & Header
  ctx.fillStyle = '#1E293B';
  drawRoundedRect(ctx, padX, tableTop, tableW, tableHeaderH, 8);
  ctx.fill();
  ctx.fillRect(padX, tableTop + tableHeaderH - 8, tableW, 8);

  let cx = padX;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `600 12px ${fontSans}`;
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
      ctx.font = `${cell.bold ? '700' : '500'} ${cell.mono ? '13.5px' : '12.5px'} ${
        cell.mono ? fontMono : fontSans
      }`;

      if ('sub' in cell && cell.sub) {
        const title = truncateText(ctx, cell.text, col.width - 24);
        ctx.fillText(title, tx, ry + 20);
        ctx.fillStyle = '#64748B';
        ctx.font = `400 11px ${fontSans}`;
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
    ctx.font = `700 ${cIdx >= 2 && cIdx <= 7 ? '14px' : '13px'} ${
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
  ctx.font = `400 11.5px ${fontSans}`;
  ctx.fillText(
    `រក្សាទុកពី PageFlow KH · បង្កើតនៅ ${new Date().toLocaleString('km-KH')}`,
    padX,
    fy,
  );

  return canvas;
}

export async function renderAlbumToPngWithMeta(
  album: ReportAlbum,
  scale: 2 | 3 = 3,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const canvas = await renderAlbumToPngCanvas(album, scale);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function renderAlbumToPngDataUrl(
  album: ReportAlbum,
  scale: 2 | 3 = 3,
): Promise<string> {
  const canvas = await renderAlbumToPngCanvas(album, scale);
  return canvas.toDataURL('image/png');
}

export async function renderAlbumToPngBlob(
  album: ReportAlbum,
  scale: 2 | 3 = 3,
): Promise<Blob> {
  const canvas = await renderAlbumToPngCanvas(album, scale);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG blob.'));
    }, 'image/png');
  });
}

export async function exportAlbumToPng(
  album: ReportAlbum,
  scale: 2 | 3 = 3,
): Promise<void> {
  const dataUrl = await renderAlbumToPngDataUrl(album, scale);
  const staffName = album.staff?.name ?? 'staff';
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `Album_${safeFileSegment(staffName)}_${album.date}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function buildAlbumTelegramCaption(album: ReportAlbum): string {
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

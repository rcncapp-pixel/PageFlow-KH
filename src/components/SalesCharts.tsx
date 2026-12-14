import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyPageMetric, SalesPage, StaffMember } from '../types.ts';

interface SalesChartsProps {
  entries: DailyPageMetric[];
  pages: SalesPage[];
  staff: StaffMember[];
}

export function SalesCharts({ entries, pages, staff }: SalesChartsProps) {
  const [trendMode, setTrendMode] = useState<'chats' | 'comments'>('chats');

  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const staffMap = useMemo(
    () => new Map(staff.map((s) => [s.id, s])),
    [staff],
  );

  const dailySeries = useMemo(() => {
    const byDate = new Map<
      string,
      {
        date: string;
        shortDate: string;
        customerReplied: number;
        botAbandoned: number;
        customerNoReply: number;
        staffSlowReply: number;
        commentPosted: number;
        commentMissed: number;
      }
    >();

    for (const entry of entries) {
      const existing = byDate.get(entry.date) ?? {
        date: entry.date,
        shortDate: entry.date.slice(5),
        customerReplied: 0,
        botAbandoned: 0,
        customerNoReply: 0,
        staffSlowReply: 0,
        commentPosted: 0,
        commentMissed: 0,
      };
      existing.customerReplied += entry.customerRepliedCount;
      existing.botAbandoned += entry.botAbandonedCount;
      existing.customerNoReply += entry.customerNoReplyCount;
      existing.staffSlowReply += entry.staffSlowReplyCount;
      existing.commentPosted += entry.commentImagePostedCount;
      existing.commentMissed += entry.commentImageNotPostedCount;
      byDate.set(entry.date, existing);
    }

    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [entries]);

  const pageComparisonSeries = useMemo(() => {
    const byPage = new Map<
      string,
      {
        pageName: string;
        staffName: string;
        replied: number;
        abandoned: number;
        noReply: number;
        slowReply: number;
        commentPosted: number;
        commentMissed: number;
      }
    >();

    for (const entry of entries) {
      const pg = pageMap.get(entry.pageId);
      const stf = staffMap.get(entry.staffId);
      const key = entry.pageId;
      const existing = byPage.get(key) ?? {
        pageName: pg ? pg.name.slice(0, 18) : 'Page',
        staffName: stf?.name ?? '',
        replied: 0,
        abandoned: 0,
        noReply: 0,
        slowReply: 0,
        commentPosted: 0,
        commentMissed: 0,
      };
      existing.replied += entry.customerRepliedCount;
      existing.abandoned += entry.botAbandonedCount;
      existing.noReply += entry.customerNoReplyCount;
      existing.slowReply += entry.staffSlowReplyCount;
      existing.commentPosted += entry.commentImagePostedCount;
      existing.commentMissed += entry.commentImageNotPostedCount;
      byPage.set(key, existing);
    }

    return Array.from(byPage.values());
  }, [entries, pageMap, staffMap]);

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        មិនទាន់មានទិន្នន័យគ្រប់គ្រាន់សម្រាប់បង្ហាញក្រាហ្វស្ថិតិនៅឡើយទេ។
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Chart 1: Daily Chat & Comment Image Trend */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ក្រាហ្វស្ថិតិឆាត និង Comment រូបភាពប្រចាំថ្ងៃ
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              តាមដាននិន្នាការប្រចាំថ្ងៃក្នុងរយៈពេលថ្មីៗនេះ
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTrendMode('chats')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                trendMode === 'chats'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ស្ថិតិឆាត
            </button>
            <button
              type="button"
              onClick={() => setTrendMode('comments')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                trendMode === 'comments'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Comment រូបភាព
            </button>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {trendMode === 'comments' ? (
              <AreaChart
                data={dailySeries}
                margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="commentPostedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16A34A" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#16A34A" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="commentPosted"
                  name="បានផុសរូប Comment"
                  stroke="#16A34A"
                  strokeWidth={2}
                  fill="url(#commentPostedGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="commentMissed"
                  name="មិនបានផុសរូប"
                  stroke="#DC2626"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={dailySeries}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  dataKey="customerReplied"
                  name="អតិថិជនតប"
                  fill="#16A34A"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="botAbandoned"
                  name="ឆាតបតចោល"
                  fill="#D97706"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="customerNoReply"
                  name="មិនតបឆាត"
                  fill="#64748B"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="staffSlowReply"
                  name="តបយឺត"
                  fill="#DC2626"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: Per-Page Performance & Comment Photo Compliance */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">
            ប្រៀបធៀបតាម Page នីមួយៗ (ឆាត និង Comment រូបភាព)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            សរុបចំនួនអតិថិជនតបឆាត ធៀបនឹងឆាតបតចោល និងការផុស Comment រូបភាព
          </p>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={pageComparisonSeries}
              margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="pageName"
                tick={{ fontSize: 10, fill: '#64748B' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar
                dataKey="replied"
                name="តបឆាត"
                fill="#4F46E5"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                dataKey="abandoned"
                name="ឆាតបតចោល"
                fill="#D97706"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                dataKey="commentPosted"
                name="ផុស Comment រូបភាព"
                fill="#16A34A"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                dataKey="commentMissed"
                name="មិនបានផុសរូបភាព"
                fill="#DC2626"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

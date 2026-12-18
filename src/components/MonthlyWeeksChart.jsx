import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDuration, formatMonthLabel } from '../utils/formatters';

const WeekTooltip = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  const { minutes, targetHours, startDay, endDay } = payload[0].payload;
  return (
    <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl px-4 py-2.5 border border-gray-100 dark:border-gray-700">
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-0.5">{label} &middot; days {startDay}&ndash;{endDay}</p>
      <p className="font-semibold text-gray-900 dark:text-gray-50">{formatDuration(minutes)}</p>
      <p className="text-xs text-gray-400 dark:text-gray-500">Target: {targetHours}h</p>
    </div>
  );
};

const MonthTooltip = ({ active, payload }) => {
  if (!active || !payload || !payload.length) return null;
  const { minutes, targetHours, fullLabel, percentage } = payload[0].payload;
  return (
    <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl px-4 py-2.5 border border-gray-100 dark:border-gray-700">
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-0.5">{fullLabel}</p>
      <p className="font-semibold text-gray-900 dark:text-gray-50">{formatDuration(minutes)}</p>
      <p className="text-xs text-gray-400 dark:text-gray-500">
        Target: {targetHours}h &middot; {percentage}%
      </p>
      <p className="text-xs text-brand-600 dark:text-brand-400 mt-1">Tap to see weeks</p>
    </div>
  );
};

function ModeToggle({ mode, onModeChange }) {
  const btn = (value, label) => (
    <button
      onClick={() => onModeChange(value)}
      className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
        mode === value ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-50 shadow-sm' : 'text-gray-500 dark:text-gray-400'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="inline-flex p-0.5 rounded-xl bg-gray-100 dark:bg-gray-800">
      {btn('weeks', 'By week')}
      {btn('months', 'By month')}
    </div>
  );
}

/**
 * mode 'weeks'  → hours per week of one month, with ‹ month › navigation
 * mode 'months' → total hours of every month (tap a bar to open its weeks)
 */
export default function MonthlyWeeksChart({ monthData, offset = 0, onOffsetChange, mode = 'weeks', onModeChange, monthlyTotals = [] }) {
  if (!monthData) return null;
  const { weeklyBreakdown, monthStart } = monthData;

  const monthsTotalMinutes = monthlyTotals.reduce((a, m) => a + m.minutes, 0);
  const monthsWithData = monthlyTotals.filter((m) => m.minutes > 0).length;

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h3 className="font-semibold text-gray-800 dark:text-gray-100">{mode === 'weeks' ? 'Hours by Week' : 'Hours by Month'}</h3>
        {onModeChange && <ModeToggle mode={mode} onModeChange={onModeChange} />}
      </div>

      {mode === 'weeks' ? (
        <>
          <div className="flex items-center justify-center gap-2 mb-3">
            {onOffsetChange && (
              <button onClick={() => onOffsetChange(offset - 1)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors" aria-label="Previous month">
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300 min-w-[130px] text-center">{formatMonthLabel(monthStart)}</span>
            {onOffsetChange && (
              <button
                onClick={() => onOffsetChange(offset + 1)}
                disabled={offset >= 0}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            {onOffsetChange && offset !== 0 && (
              <button onClick={() => onOffsetChange(0)} className="text-xs text-brand-600 dark:text-brand-400 font-medium ml-1 hover:underline">
                This Month
              </button>
            )}
          </div>

          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={weeklyBreakdown} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-gray-100 dark:stroke-gray-800" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} label={{ value: 'Hours', angle: -90, position: 'insideLeft', fontSize: 12, fill: '#9ca3af' }} />
              <Tooltip content={<WeekTooltip />} cursor={{ fill: 'rgba(58,102,245,0.06)' }} />
              <Bar dataKey="hours" radius={[6, 6, 0, 0]} maxBarSize={56}>
                {weeklyBreakdown.map((entry, index) => (
                  <Cell key={index} fill={entry.hours >= entry.targetHours && entry.targetHours > 0 ? '#10b981' : entry.hours > 0 ? '#3a66f5' : '#e5e7eb'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 text-sm">
            <span className="text-gray-500 dark:text-gray-400">
              Month Total: <span className="font-semibold text-gray-800 dark:text-gray-100">{formatDuration(monthData.totalMinutes)}</span>
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              Target: <span className="font-semibold text-gray-800 dark:text-gray-100">{monthData.targetHours}h</span>
            </span>
          </div>
        </>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthlyTotals} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-gray-100 dark:stroke-gray-800" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} interval={0} />
              <YAxis tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} label={{ value: 'Hours', angle: -90, position: 'insideLeft', fontSize: 12, fill: '#9ca3af' }} />
              <Tooltip content={<MonthTooltip />} cursor={{ fill: 'rgba(58,102,245,0.06)' }} />
              <Bar
                dataKey="hours"
                radius={[6, 6, 0, 0]}
                maxBarSize={44}
                className="cursor-pointer"
                onClick={(entry) => {
                  const target = entry?.payload ?? entry;
                  if (target && typeof target.offset === 'number') {
                    onOffsetChange?.(target.offset);
                    onModeChange?.('weeks');
                  }
                }}
              >
                {monthlyTotals.map((entry, index) => (
                  <Cell
                    key={index}
                    fill={entry.targetHours > 0 && entry.hours >= entry.targetHours ? '#10b981' : entry.hours > 0 ? (entry.offset === 0 ? '#5c8bff' : '#3a66f5') : '#e5e7eb'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 text-sm">
            <span className="text-gray-500 dark:text-gray-400">
              Total ({monthlyTotals.length} mo): <span className="font-semibold text-gray-800 dark:text-gray-100">{formatDuration(monthsTotalMinutes)}</span>
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              Avg/month: <span className="font-semibold text-gray-800 dark:text-gray-100">{formatDuration(monthsWithData > 0 ? monthsTotalMinutes / monthsWithData : 0)}</span>
            </span>
          </div>
        </>
      )}
    </div>
  );
}

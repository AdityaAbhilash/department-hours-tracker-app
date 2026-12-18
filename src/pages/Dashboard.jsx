import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Sun, CalendarDays, CalendarRange, Flame, TrendingUp, Timer, CalendarCheck2, LogIn, PartyPopper, ClipboardList, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTodayData, getWeekData, getMonthData, getInsights, getMonthlyTotals } from '../store/computations';
import { addSession, updateSession, getActiveSession, getAllDeadlines, getOpenCaptureCount, addHoliday, getCutoffForDate } from '../store/db';
import { syncSignOutReminders } from '../utils/notifications';
import { calculateDuration } from '../utils/durationUtils';
import { useSettings } from '../hooks/useSettings';
import StatCard from '../components/StatCard';
import ProgressCard from '../components/ProgressCard';
import WeeklyChart from '../components/WeeklyChart';
import MonthlyWeeksChart from '../components/MonthlyWeeksChart';
import SessionTimeline from '../components/SessionTimeline';
import LiveTimer from '../components/LiveTimer';
import StatusBadge from '../components/StatusBadge';
import HolidayModal from '../components/HolidayModal';
import { formatDuration, greetingForTime, formatMonthLabel } from '../utils/formatters';

export default function Dashboard() {
  const { settings } = useSettings();
  const [today, setToday] = useState(getTodayData());
  const [week, setWeek] = useState(getWeekData(0));
  const [month, setMonth] = useState(getMonthData(0));
  const [insights, setInsights] = useState(getInsights());
  const [weekOffset, setWeekOffset] = useState(0);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [deadlines, setDeadlines] = useState(getAllDeadlines());
  const [captureCount, setCaptureCount] = useState(getOpenCaptureCount());

  // Monthly Status card: which month is shown (0 = this month, -1 = last month, ...)
  const [statusMonthOffset, setStatusMonthOffset] = useState(0);
  const [statusMonth, setStatusMonth] = useState(getMonthData(0));
  // Hours chart: 'weeks' (weeks of one month) or 'months' (every month's total)
  const [chartMode, setChartMode] = useState('weeks');
  const [chartMonthOffset, setChartMonthOffset] = useState(0);
  const [chartMonth, setChartMonth] = useState(getMonthData(0));
  const [monthlyTotals, setMonthlyTotals] = useState([]);

  const refreshAll = useCallback(() => {
    setToday(getTodayData());
    setWeek(getWeekData(weekOffset));
    setMonth(getMonthData(0));
    setStatusMonth(getMonthData(statusMonthOffset));
    setChartMonth(getMonthData(chartMonthOffset));
    setMonthlyTotals(getMonthlyTotals());
    setInsights(getInsights());
    setDeadlines(getAllDeadlines());
    setCaptureCount(getOpenCaptureCount());
  }, [weekOffset, statusMonthOffset, chartMonthOffset]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Live-refresh every 30s while a session is active, so cards stay current.
  // This is also what notices the 11:59 PM cut-off passing while the app is
  // open (the data layer resets the session on read).
  useEffect(() => {
    if (!today.isCurrentlyIn) return undefined;
    const interval = setInterval(refreshAll, 30000);
    return () => clearInterval(interval);
  }, [today.isCurrentlyIn, refreshAll]);

  // Coming back to the app (it stays mounted in the background) → refresh.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshAll]);

  const handleSignIn = () => {
    const now = new Date();
    addSession({
      date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
      signInTime: now.toISOString(),
      signOutTime: null,
      notes: '',
      isHoliday: false
    });
    syncSignOutReminders(); // schedule the "sign out before 11:59 PM" notifications
    refreshAll();
  };

  const handleSignOut = () => {
    const active = getActiveSession();
    if (!active) return;
    const signOutTime = new Date().toISOString();
    updateSession(active.id, {
      signOutTime,
      durationMinutes: calculateDuration(active.signInTime, signOutTime)
    });
    syncSignOutReminders(); // no longer signed in → cancels the reminders
    refreshAll();
  };

  const handleHolidayConfirm = ({ date, notes }) => {
    addHoliday(date, notes);
    setHolidayModalOpen(false);
    refreshAll();
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-10">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {greetingForTime()}, {settings.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="text-sm text-gray-400 mt-1">Here's your department-hours overview.</p>
        </div>
        <button onClick={() => setHolidayModalOpen(true)} className="btn-secondary flex items-center gap-2 text-sm">
          <PartyPopper className="w-4 h-4 text-orange-500" /> Mark Holiday
        </button>
      </div>

      {today.isCurrentlyIn && today.activeSession && (
        <LiveTimer
          signInTime={today.activeSession.signInTime}
          onSignOut={handleSignOut}
          cutoffAt={settings.midnightResetEnabled !== false ? getCutoffForDate(today.date, settings) : null}
          warnMinutes={Math.max(...(settings.signOutReminders?.length ? settings.signOutReminders : [60]))}
        />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <StatCard icon={Sun} label="Today" value={formatDuration(today.totalMinutes)} accent="brand" />
        <StatCard
          icon={CalendarDays}
          label="This Week"
          value={`${formatDuration(week.totalMinutes)} / ${week.targetHours}h`}
          subValue={`${week.percentage}% complete`}
          accent="green"
        />
        <StatCard
          icon={CalendarRange}
          label="This Month"
          value={`${formatDuration(month.totalMinutes)} / ${month.targetHours}h`}
          subValue={`${month.percentage}% complete`}
          accent="orange"
        />
        <Link to="/deadlines" className="block">
          <StatCard
            icon={ClipboardList}
            label="Pending Deadlines"
            value={deadlines.length}
            subValue={deadlines.filter((d) => new Date(d.dueAt) - new Date() < 86400000).length > 0 ? `${deadlines.filter((d) => new Date(d.dueAt) - new Date() < 86400000).length} due within 24h` : 'None due soon'}
            accent={deadlines.filter((d) => new Date(d.dueAt) - new Date() < 86400000).length > 0 ? 'red' : 'neutral'}
          />
        </Link>
        <Link to="/capture" className="block">
          <StatCard icon={Sparkles} label="Open Items" value={captureCount} subValue="Tasks, notes & more" accent={captureCount > 0 ? 'brand' : 'neutral'} />
        </Link>
        <div className="card p-5 flex flex-col justify-between gap-3">
          <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Current Status</span>
          <div className="space-y-1">
            <StatusBadge isCurrentlyIn={today.isCurrentlyIn} />
            {!today.isCurrentlyIn && (
              <button onClick={handleSignIn} className="mt-2 w-full btn-primary flex items-center justify-center gap-2 text-sm py-2">
                <LogIn className="w-4 h-4" /> Sign In
              </button>
            )}
          </div>
        </div>
      </div>

      <WeeklyChart data={week} offset={weekOffset} onOffsetChange={setWeekOffset} />

      <MonthlyWeeksChart
        monthData={chartMonth}
        offset={chartMonthOffset}
        onOffsetChange={(o) => setChartMonthOffset(Math.min(o, 0))}
        mode={chartMode}
        onModeChange={setChartMode}
        monthlyTotals={monthlyTotals}
      />

      <div className="grid md:grid-cols-2 gap-6">
        <ProgressCard
          title="Weekly Status"
          completedMinutes={week.totalMinutes}
          targetHours={week.targetHours}
          percentage={week.percentage}
          status={week.status}
          requiredDailyMinutes={week.requiredDailyMinutes}
          remainingDays={week.remainingDays}
        />
        <SessionTimeline sessions={today.sessions} totalMinutes={today.totalMinutes} />
      </div>

      <ProgressCard
        title="Monthly Status"
        completedMinutes={statusMonth.totalMinutes}
        targetHours={statusMonth.targetHours}
        percentage={statusMonth.percentage}
        status={statusMonth.status}
        requiredDailyMinutes={statusMonth.requiredDailyMinutes}
        remainingDays={statusMonth.remainingDays}
        nav={
          <div className="flex items-center justify-between rounded-xl bg-gray-50 dark:bg-gray-800/60 px-1 py-1">
            <button onClick={() => setStatusMonthOffset((o) => o - 1)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors" aria-label="Previous month">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-200">{formatMonthLabel(statusMonth.monthStart)}</span>
              {statusMonthOffset !== 0 && (
                <button onClick={() => setStatusMonthOffset(0)} className="block mx-auto text-xs text-brand-600 dark:text-brand-400 font-medium hover:underline">
                  Back to this month
                </button>
              )}
            </div>
            <button
              onClick={() => setStatusMonthOffset((o) => Math.min(o + 1, 0))}
              disabled={statusMonthOffset >= 0}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {insights.hasData && (
        <div className="card p-5">
          <h3 className="font-semibold text-gray-800 dark:text-gray-100 mb-4">Quick Insights</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="flex items-start gap-2.5">
              <Flame className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">Longest day</p>
                <p className="text-sm font-medium">{insights.longestDay.day} &mdash; {formatDuration(insights.longestDay.minutes)}</p>
              </div>
            </div>
            {insights.bestWeek && (
              <div className="flex items-start gap-2.5">
                <TrendingUp className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-gray-400">Best week</p>
                  <p className="text-sm font-medium">{insights.bestWeek.label} &mdash; {formatDuration(insights.bestWeek.minutes)}</p>
                </div>
              </div>
            )}
            <div className="flex items-start gap-2.5">
              <Timer className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">Average daily time</p>
                <p className="text-sm font-medium">{formatDuration(insights.averageDailyMinutes)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <CalendarCheck2 className="w-4 h-4 text-gray-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-gray-400">Days attended this month</p>
                <p className="text-sm font-medium">{insights.daysAttendedThisMonth}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {holidayModalOpen && (
        <HolidayModal
          defaultDate={new Date()}
          onClose={() => setHolidayModalOpen(false)}
          onConfirm={handleHolidayConfirm}
        />
      )}
    </div>
  );
}

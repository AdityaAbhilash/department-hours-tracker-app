import { useState, useEffect } from 'react';
import { formatClock, formatTime, formatDuration } from '../utils/formatters';
import { LogOut, AlertTriangle } from 'lucide-react';

// cutoffAt (optional): the moment (11:59 PM) by which you must sign out or
// the day's hours reset to 0. warnMinutes: how early to show the red warning.
export default function LiveTimer({ signInTime, onSignOut, cutoffAt, warnMinutes = 60 }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [signInTime]);

  const elapsedSeconds = Math.max(Math.floor((now - new Date(signInTime).getTime()) / 1000), 0);
  const msLeft = cutoffAt ? new Date(cutoffAt).getTime() - now : null;
  const minutesLeft = msLeft !== null ? Math.max(Math.floor(msLeft / 60000), 0) : null;
  const isWarning = msLeft !== null && msLeft <= warnMinutes * 60000;

  return (
    <div className="card p-5 bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/40 dark:to-gray-900 border-emerald-100 dark:border-emerald-900">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-1">Currently in department</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Entered at {formatTime(signInTime)}</p>
          <p className="text-3xl font-bold tracking-tight tabular-nums text-gray-900 dark:text-gray-50">{formatClock(elapsedSeconds)}</p>
        </div>
        <button onClick={onSignOut} className="btn-danger flex items-center gap-2">
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {cutoffAt && (
        <div
          className={`mt-4 flex items-start gap-2 text-sm px-3 py-2.5 rounded-xl ${
            isWarning ? 'bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300' : 'bg-white/70 dark:bg-gray-800/60 text-gray-600 dark:text-gray-300'
          }`}
        >
          <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${isWarning ? 'text-red-500' : 'text-orange-500'}`} />
          <span>
            Sign out before <strong>{formatTime(cutoffAt)}</strong> &mdash; {formatDuration(minutesLeft)} left.
            {isWarning && " If you don't, today's hours reset to 0."}
          </span>
        </div>
      )}
    </div>
  );
}

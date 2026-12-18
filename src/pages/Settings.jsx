import { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Check, Download, Upload, Trash2, BellRing, FolderOpen, Save, AlarmClock, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useSettings } from '../hooks/useSettings';
import { useTheme } from '../hooks/useTheme';
import { exportAllData, importAllData, clearAllData } from '../store/db';
import { checkExactAlarmStatus, resyncAllReminders, syncSignOutReminders, SIGNOUT_REMINDER_OPTIONS } from '../utils/notifications';
import {
  isAutoBackupSupported,
  getAutoBackupConfig,
  saveAutoBackupConfig,
  subscribeAutoBackup,
  pickBackupFolder,
  runAutoBackup,
  describeInterval,
  AUTO_BACKUP_FILE_NAME
} from '../utils/autoBackup';

function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 ${
        checked ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-700'
      }`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

// Splits a minute count into the largest whole unit for the interval editor.
function splitInterval(minutes) {
  if (minutes % 1440 === 0) return { value: minutes / 1440, unit: 'days' };
  if (minutes % 60 === 0) return { value: minutes / 60, unit: 'hours' };
  return { value: minutes, unit: 'minutes' };
}
const UNIT_MINUTES = { minutes: 1, hours: 60, days: 1440 };
import ConfirmDialog from '../components/ConfirmDialog';

export default function Settings() {
  const { settings, update } = useSettings();
  const { theme, setTheme } = useTheme();
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    name: settings.name,
    studentId: settings.studentId,
    department: settings.department
  });
  const [success, setSuccess] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [importMessage, setImportMessage] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    update({
      name: form.name,
      studentId: form.studentId,
      department: form.department
    });
    setSuccess(true);
    setTimeout(() => setSuccess(false), 2500);
  };

  const handleThemeChange = (value) => {
    setTheme(value);
    update({ theme: value });
  };

  const [exporting, setExporting] = useState(false);
  const [exactAlarmStatus, setExactAlarmStatus] = useState('unknown');
  const [resyncing, setResyncing] = useState(false);
  const [resyncMessage, setResyncMessage] = useState('');

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      checkExactAlarmStatus().then(setExactAlarmStatus);
    }
  }, []);

  const handleResync = async () => {
    setResyncing(true);
    setResyncMessage('');
    try {
      await resyncAllReminders();
      setResyncMessage('All upcoming reminders have been re-scheduled.');
    } finally {
      setResyncing(false);
    }
  };

  const handleExportData = async () => {
    const data = exportAllData();
    const json = JSON.stringify(data, null, 2);
    const fileName = `department-hours-backup-${new Date().toISOString().slice(0, 10)}.json`;

    if (Capacitor.isNativePlatform()) {
      // A blob <a download> link (the old approach) silently does nothing
      // inside the Android WebView — there's no browser chrome to catch the
      // download. Instead, write the file to the device and hand it to the
      // native Share sheet so the user can save it to Drive, Files, email
      // it to themselves, etc.
      setExporting(true);
      try {
        const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        const written = await Filesystem.writeFile({
          path: fileName,
          data: json,
          directory: Directory.Cache,
          encoding: Encoding.UTF8
        });
        await Share.share({
          title: 'Department Hours backup',
          text: 'Your Department Hours Tracker backup file.',
          url: written.uri
        });
      } catch (err) {
        console.error('Export failed', err);
        alert('Could not create the backup file. Please try again.');
      } finally {
        setExporting(false);
      }
      return;
    }

    // Plain-browser fallback (e.g. `npm run dev`), where the blob-link
    // approach works fine.
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ---------- Sign-out rule (11:59 PM reset) ----------
  const updateSignOutRule = (partial) => {
    update(partial);
    syncSignOutReminders();
  };

  const toggleSignOutReminder = (minutes) => {
    const current = Array.isArray(settings.signOutReminders) ? settings.signOutReminders : [];
    const next = current.includes(minutes) ? current.filter((m) => m !== minutes) : [...current, minutes].sort((a, b) => b - a);
    updateSignOutRule({ signOutReminders: next });
  };

  // ---------- Auto backup ----------
  const autoSupported = isAutoBackupSupported();
  const [autoCfg, setAutoCfg] = useState(getAutoBackupConfig());
  const [intervalDraft, setIntervalDraft] = useState(() => splitInterval(getAutoBackupConfig().intervalMinutes));
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoMessage, setAutoMessage] = useState('');

  useEffect(() => subscribeAutoBackup(setAutoCfg), []);

  const handlePickFolder = async () => {
    setAutoMessage('');
    try {
      const cfg = await pickBackupFolder();
      if (cfg) {
        setAutoBusy(true);
        const res = await runAutoBackup({ force: true });
        setAutoMessage(res.ok ? 'Folder selected and first backup saved.' : `Folder selected, but the backup failed: ${res.error}`);
      }
    } catch (err) {
      setAutoMessage(err?.message || 'Could not select that folder.');
    } finally {
      setAutoBusy(false);
    }
  };

  const handleAutoToggle = async (enabled) => {
    setAutoMessage('');
    saveAutoBackupConfig({ enabled });
    if (enabled && !getAutoBackupConfig().folderUri) {
      await handlePickFolder();
    }
  };

  const applyInterval = (draft) => {
    const value = Math.max(Number(draft.value) || 0, 1);
    const minutes = Math.max(value * UNIT_MINUTES[draft.unit], 5);
    setIntervalDraft(splitInterval(minutes));
    saveAutoBackupConfig({ intervalMinutes: minutes });
  };

  const handleBackupNowToFolder = async () => {
    setAutoBusy(true);
    setAutoMessage('');
    const res = await runAutoBackup({ force: true });
    setAutoMessage(res.ok ? 'Backup saved to your folder (previous backup replaced).' : res.error || 'Backup failed.');
    setAutoBusy(false);
  };

  const handleImportClick = () => fileInputRef.current?.click();

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        importAllData(data);
        setImportMessage('Backup restored successfully. Reload the app to see your data.');
      } catch (err) {
        setImportMessage('That file could not be read. Make sure it\u2019s a backup exported from this app.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearAll = () => {
    clearAllData();
    setClearConfirm(false);
    window.location.reload();
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-10">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <form onSubmit={handleSubmit} className="card p-6 space-y-5">
        <h3 className="font-semibold text-gray-800 dark:text-gray-100">Profile</h3>

        {success && (
          <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-3 py-2 rounded-xl">
            <Check className="w-4 h-4" /> Settings saved
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Name</label>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Student ID</label>
            <input value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Department</label>
            <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="input-field" />
          </div>
        </div>

        <div className="border-t border-gray-100 dark:border-gray-800 pt-5">
          <h3 className="font-semibold text-gray-800 dark:text-gray-100 mb-2">Targets</h3>
          <p className="text-sm text-gray-400">
            Hours needed are calculated automatically: <strong>10 hours &times; number of working days</strong> in the week or month. Weekends are always non-working; use <strong>Mark Holiday</strong> on the Dashboard or History page to exclude any other date.
          </p>
        </div>

        <button type="submit" className="btn-primary w-full">Save Changes</button>
      </form>

      <div className="card p-6">
        <h3 className="font-semibold text-gray-800 dark:text-gray-100 mb-4">Theme</h3>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => handleThemeChange('light')}
            className={`flex items-center justify-center gap-2 py-3 rounded-xl border-2 transition-colors ${theme === 'light' ? 'border-brand-500 bg-brand-50 dark:bg-brand-950' : 'border-gray-100 dark:border-gray-800'}`}
          >
            <Sun className="w-4 h-4" /> Light
          </button>
          <button
            onClick={() => handleThemeChange('dark')}
            className={`flex items-center justify-center gap-2 py-3 rounded-xl border-2 transition-colors ${theme === 'dark' ? 'border-brand-500 bg-brand-50 dark:bg-brand-950' : 'border-gray-100 dark:border-gray-800'}`}
          >
            <Moon className="w-4 h-4" /> Dark
          </button>
        </div>
      </div>

      <div className="card p-6 space-y-4">
        <div>
          <h3 className="font-semibold text-gray-800 dark:text-gray-100">Notifications & Reminders</h3>
          <p className="text-sm text-gray-400 mt-1">
            If reminders set far in advance aren't arriving on time, Android is likely delaying or dropping them in the background.
          </p>
        </div>

        {exactAlarmStatus === 'denied' && (
          <div className="text-sm text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950 px-3 py-2.5 rounded-xl">
            Exact alarms appear to be off for this app. For reminders to arrive on time, go to <strong>Settings → Apps → Department Hours Tracker → Alarms & reminders</strong> and allow it, and set <strong>Battery → Unrestricted</strong>.
          </div>
        )}

        {resyncMessage && <div className="text-sm text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950 px-3 py-2 rounded-xl">{resyncMessage}</div>}

        <button onClick={handleResync} disabled={resyncing} className="btn-secondary w-full flex items-center justify-center gap-2 text-sm disabled:opacity-60">
          <BellRing className="w-4 h-4" /> {resyncing ? 'Re-syncing...' : 'Re-sync All Reminders'}
        </button>
        <p className="text-xs text-gray-400">
          This re-schedules every upcoming reminder. It runs automatically each time you open the app, but you can also run it manually if a reminder didn't arrive.
        </p>
      </div>

      <div className="card p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <AlarmClock className="w-4 h-4 text-orange-500" /> Sign-out Rule
            </h3>
            <p className="text-sm text-gray-400 mt-1">
              If you're still signed in at the cut-off time, that day's hours reset to <strong>0</strong> &mdash; same as the department system.
            </p>
          </div>
          <Toggle checked={settings.midnightResetEnabled !== false} onChange={(v) => updateSignOutRule({ midnightResetEnabled: v })} />
        </div>

        {settings.midnightResetEnabled !== false && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Sign out before</label>
                <input
                  type="time"
                  value={settings.signOutCutoff || '23:59'}
                  onChange={(e) => e.target.value && updateSignOutRule({ signOutCutoff: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">What resets to 0</label>
                <select value={settings.resetScope || 'day'} onChange={(e) => update({ resetScope: e.target.value })} className="input-field">
                  <option value="day">Whole day's hours</option>
                  <option value="session">Only that session</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Remind me to sign out</label>
              <div className="flex flex-wrap gap-2">
                {SIGNOUT_REMINDER_OPTIONS.map((o) => {
                  const on = (settings.signOutReminders || []).includes(o.minutes);
                  return (
                    <button
                      key={o.minutes}
                      type="button"
                      onClick={() => toggleSignOutReminder(o.minutes)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        on ? 'bg-brand-500 border-brand-500 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400 mt-2">
                Phone notifications fire at these times while you're signed in, even if the app is closed. The Dashboard also shows a countdown.
              </p>
            </div>
          </>
        )}
      </div>

      <div className="card p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <Save className="w-4 h-4 text-brand-500" /> Auto Backup
            </h3>
            <p className="text-sm text-gray-400 mt-1">
              Automatically saves your data to a folder you choose. Each backup <strong>replaces the previous one</strong> (file: <code className="text-xs">{AUTO_BACKUP_FILE_NAME}</code>).
            </p>
          </div>
          <Toggle checked={autoCfg.enabled} disabled={!autoSupported || autoBusy} onChange={handleAutoToggle} />
        </div>

        {!autoSupported ? (
          <p className="text-sm text-gray-400 bg-gray-50 dark:bg-gray-800/60 px-3 py-2 rounded-xl">Auto backup works in the Android app only.</p>
        ) : (
          <>
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Backup folder</label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 input-field truncate text-sm">{autoCfg.folderName || <span className="text-gray-400">No folder selected</span>}</div>
                <button onClick={handlePickFolder} disabled={autoBusy} className="btn-secondary flex items-center gap-1.5 text-sm shrink-0 disabled:opacity-60">
                  <FolderOpen className="w-4 h-4" /> {autoCfg.folderUri ? 'Change' : 'Choose'}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">Tip: pick a folder like Documents or Download, or a Google Drive folder, so the backup survives uninstalling the app.</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Back up every</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="1"
                  value={intervalDraft.value}
                  onChange={(e) => setIntervalDraft({ ...intervalDraft, value: e.target.value })}
                  onBlur={() => applyInterval(intervalDraft)}
                  className="input-field w-24"
                />
                <select
                  value={intervalDraft.unit}
                  onChange={(e) => applyInterval({ ...intervalDraft, unit: e.target.value })}
                  className="input-field flex-1"
                >
                  <option value="minutes">minutes</option>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </select>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">Currently: {describeInterval(autoCfg.intervalMinutes)} (minimum 5 minutes).</p>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-gray-700 dark:text-gray-200">Also back up when I leave the app</p>
                <p className="text-xs text-gray-400">Saves your latest changes as soon as you switch away.</p>
              </div>
              <Toggle checked={autoCfg.backupOnExit} onChange={(v) => saveAutoBackupConfig({ backupOnExit: v })} />
            </div>

            <div className="text-sm rounded-xl px-3 py-2.5 bg-gray-50 dark:bg-gray-800/60 space-y-1">
              <p className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Last auto backup: {autoCfg.lastBackupAt ? new Date(autoCfg.lastBackupAt).toLocaleString() : 'never'}
              </p>
              {autoCfg.lastError && (
                <p className="flex items-start gap-1.5 text-red-600 dark:text-red-400">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {autoCfg.lastError}
                </p>
              )}
            </div>

            {autoMessage && <div className="text-sm text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950 px-3 py-2 rounded-xl">{autoMessage}</div>}

            <button onClick={handleBackupNowToFolder} disabled={autoBusy || !autoCfg.folderUri} className="btn-secondary w-full flex items-center justify-center gap-2 text-sm disabled:opacity-60">
              <Save className="w-4 h-4" /> {autoBusy ? 'Saving...' : 'Back Up to Folder Now'}
            </button>
            <p className="text-xs text-gray-400">
              Android doesn't let apps like this run while fully closed, so the check happens whenever the app is open or you leave it. Your data only changes while the app is open, so the backup is always current.
            </p>
          </>
        )}
      </div>

      <div className="card p-6 space-y-4">
        <div>
          <h3 className="font-semibold text-gray-800 dark:text-gray-100">Manual Backup & Restore</h3>
          <p className="text-sm text-gray-400 mt-1">
            Everything is stored only on this phone. Back up regularly, especially before reinstalling the app or switching phones.
          </p>
        </div>

        {importMessage && <div className="text-sm text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950 px-3 py-2 rounded-xl">{importMessage}</div>}

        <div className="grid grid-cols-2 gap-3">
          <button onClick={handleExportData} disabled={exporting} className="btn-secondary flex items-center justify-center gap-2 text-sm disabled:opacity-60">
            <Download className="w-4 h-4" /> {exporting ? 'Preparing...' : 'Backup Data'}
          </button>
          <button onClick={handleImportClick} className="btn-secondary flex items-center justify-center gap-2 text-sm">
            <Upload className="w-4 h-4" /> Restore Backup
          </button>
        </div>
        <input ref={fileInputRef} type="file" accept="application/json" onChange={handleImportFile} className="hidden" />

        <button onClick={() => setClearConfirm(true)} className="btn-danger w-full flex items-center justify-center gap-2 text-sm">
          <Trash2 className="w-4 h-4" /> Clear All Data
        </button>
      </div>

      <p className="text-center text-xs text-gray-400 dark:text-gray-600 pt-2">
        Build: {typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'unknown'}
      </p>

      {clearConfirm && (
        <ConfirmDialog
          title="Clear all data?"
          message="This permanently deletes every session, exam, timetable entry, link, and setting stored on this phone, and turns auto backup off (your backup file in the folder is NOT touched). This cannot be undone — back up first if you're unsure."
          confirmLabel="Clear Everything"
          onConfirm={handleClearAll}
          onCancel={() => setClearConfirm(false)}
        />
      )}
    </div>
  );
}

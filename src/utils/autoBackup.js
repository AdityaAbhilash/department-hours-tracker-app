/**
 * Auto-backup to a folder the user picks (Android only).
 *
 * How it works
 * - The user picks a folder once (Android's system folder picker). The app
 *   keeps permanent write access to that folder.
 * - Every backup is written to the SAME file name in that folder, so each new
 *   backup replaces the previous one (no pile-up of old files).
 * - A backup runs whenever the chosen interval has passed: checked every
 *   minute while the app is open, when the app is opened/resumed, and
 *   (optionally) every time you leave the app.
 *
 * Android does not let a web-based app run code while it's fully closed —
 * but your data can only change while the app is open, so a backup taken
 * while it's open (or as you leave it) always has your latest data.
 *
 * Folder access uses a tiny custom native plugin ("BackupFolder"), whose Java
 * source lives in /native-android and is copied into the Android project by
 * the GitHub Actions build.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { exportAllData } from '../store/db';

const BackupFolder = registerPlugin('BackupFolder');

const CONFIG_KEY = 'dht_autobackup';
export const AUTO_BACKUP_FILE_NAME = 'department-hours-autobackup.json';
const MIN_INTERVAL_MINUTES = 5;

const DEFAULT_CONFIG = {
  enabled: false,
  folderUri: '',
  folderName: '',
  intervalMinutes: 24 * 60, // once a day
  backupOnExit: true,
  lastBackupAt: null,
  lastError: ''
};

export function isAutoBackupSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getAutoBackupConfig() {
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveAutoBackupConfig(partial) {
  const updated = { ...getAutoBackupConfig(), ...partial };
  if (updated.intervalMinutes < MIN_INTERVAL_MINUTES) updated.intervalMinutes = MIN_INTERVAL_MINUTES;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to save auto-backup config', err);
  }
  notifyListeners(updated);
  return updated;
}

// Tiny pub/sub so the Settings page updates live when a background backup runs.
const listeners = new Set();
export function subscribeAutoBackup(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notifyListeners(config) {
  listeners.forEach((fn) => {
    try {
      fn(config);
    } catch {
      /* ignore */
    }
  });
}

// Opens Android's folder picker. Resolves to the updated config, or null if
// the user backed out of the picker.
export async function pickBackupFolder() {
  if (!isAutoBackupSupported()) throw new Error('Folder selection is only available in the Android app.');
  try {
    const result = await BackupFolder.pickFolder();
    return saveAutoBackupConfig({ folderUri: result.uri, folderName: result.name || result.uri, lastError: '' });
  } catch (err) {
    if (String(err?.code || err?.message || '').toUpperCase().includes('CANCEL')) return null;
    throw err;
  }
}

let running = false;

/**
 * Writes the backup if auto-backup is on, a folder is chosen, and either
 * `force` is true or the interval has elapsed since the last backup.
 * Returns { ok, skipped?, error? }.
 */
export async function runAutoBackup({ force = false } = {}) {
  if (!isAutoBackupSupported()) return { ok: false, skipped: true };
  const config = getAutoBackupConfig();
  if (!force && !config.enabled) return { ok: false, skipped: true };
  if (!config.folderUri) return { ok: false, skipped: true, error: 'No folder selected' };

  if (!force && config.lastBackupAt) {
    const elapsed = Date.now() - new Date(config.lastBackupAt).getTime();
    if (elapsed < config.intervalMinutes * 60000) return { ok: false, skipped: true };
  }

  if (running) return { ok: false, skipped: true };
  running = true;
  try {
    const json = JSON.stringify(exportAllData(), null, 2);
    await BackupFolder.writeFile({ uri: config.folderUri, fileName: AUTO_BACKUP_FILE_NAME, data: json });
    saveAutoBackupConfig({ lastBackupAt: new Date().toISOString(), lastError: '' });
    return { ok: true };
  } catch (err) {
    const message = err?.message || 'Backup failed';
    saveAutoBackupConfig({ lastError: message });
    console.error('Auto-backup failed', err);
    return { ok: false, error: message };
  } finally {
    running = false;
  }
}

// Started once from App.jsx. Checks every minute while the app is open, on
// launch, on resume, and on leaving the app (if "backup on exit" is on).
export function startAutoBackupScheduler() {
  if (!isAutoBackupSupported()) return () => {};

  runAutoBackup();
  const timer = setInterval(() => runAutoBackup(), 60 * 1000);

  const handles = [];
  (async () => {
    try {
      const { App: CapApp } = await import('@capacitor/app');
      handles.push(await CapApp.addListener('resume', () => runAutoBackup()));
      handles.push(
        await CapApp.addListener('pause', () => {
          const cfg = getAutoBackupConfig();
          if (cfg.enabled && cfg.backupOnExit) runAutoBackup({ force: true });
        })
      );
    } catch {
      /* not native */
    }
  })();

  return () => {
    clearInterval(timer);
    handles.forEach((h) => h?.remove?.());
  };
}

export function describeInterval(minutes) {
  if (minutes % 1440 === 0) {
    const d = minutes / 1440;
    return d === 1 ? 'every day' : `every ${d} days`;
  }
  if (minutes % 60 === 0) {
    const h = minutes / 60;
    return h === 1 ? 'every hour' : `every ${h} hours`;
  }
  return `every ${minutes} minutes`;
}

import React, { useEffect, useState } from 'react';
import { DownloadCloud, RefreshCw, CheckCircle2, AlertCircle, X } from 'lucide-react';

interface UpdateStatusPayload {
  state: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

interface ElectronUpdaterAPI {
  isDesktop: boolean;
  getVersion: () => Promise<string>;
  checkForUpdates: () => Promise<{ ok: boolean; message?: string }>;
  downloadUpdate: () => Promise<{ ok: boolean; message?: string }>;
  installUpdate: () => Promise<{ ok: boolean }>;
  onStatus: (callback: (payload: UpdateStatusPayload) => void) => () => void;
}

declare global {
  interface Window {
    electronUpdater?: ElectronUpdaterAPI;
  }
}

export default function UpdateNotifier() {
  const updater = typeof window !== 'undefined' ? window.electronUpdater : undefined;
  const [status, setStatus] = useState<UpdateStatusPayload | null>(null);
  const [appVersion, setAppVersion] = useState<string>('');
  const [manualCheck, setManualCheck] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!updater?.isDesktop) return;

    updater.getVersion().then((v) => {
      if (v) setAppVersion(v);
    }).catch(() => {});

    const unsubscribe = updater.onStatus((payload) => {
      setStatus(payload);
      if (payload.state === 'available' || payload.state === 'downloading' || payload.state === 'downloaded') {
        setDismissed(false);
      }
      if (payload.state === 'not-available' || payload.state === 'error') {
        setManualCheck((wasManual) => {
          if (wasManual) {
            setDismissed(false);
            setTimeout(() => {
              setStatus((curr) => (curr?.state === 'not-available' || curr?.state === 'error' ? null : curr));
            }, 4000);
          }
          return false;
        });
      }
    });

    return unsubscribe;
  }, [updater]);

  // Render nothing on web preview
  if (!updater?.isDesktop) return null;

  const handleManualCheck = async () => {
    setManualCheck(true);
    setDismissed(false);
    setStatus({ state: 'checking', message: 'جاري التحقق من وجود تحديثات...' });
    const res = await updater.checkForUpdates();
    if (!res.ok) {
      setManualCheck(false);
      setStatus({ state: 'error', message: res.message || 'تعذّر التحقق من التحديثات.' });
      setTimeout(() => setStatus(null), 4000);
    }
  };

  const showBanner =
    status &&
    !dismissed &&
    (status.state === 'available' ||
      status.state === 'downloading' ||
      status.state === 'downloaded' ||
      (manualCheck && status.state === 'checking') ||
      status.state === 'not-available' ||
      status.state === 'error');

  return (
    <>
      {/* Subtle Desktop Update Check Button (next to footer) */}
      <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
        {appVersion && <span>Desktop v{appVersion}</span>}
        <button
          type="button"
          onClick={handleManualCheck}
          disabled={status?.state === 'checking' || status?.state === 'downloading'}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-purple-400 dark:hover:border-purple-500 text-slate-700 dark:text-slate-300 transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${status?.state === 'checking' ? 'animate-spin' : ''}`} />
          <span>التحقق من التحديثات</span>
        </button>
      </div>

      {/* Floating Auto-Update Banner */}
      {showBanner && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 flex-1">
              {status.state === 'downloaded' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" />
              ) : status.state === 'error' ? (
                <AlertCircle className="w-5 h-5 text-rose-500 flex-shrink-0 mt-0.5" />
              ) : status.state === 'not-available' ? (
                <CheckCircle2 className="w-5 h-5 text-sky-500 flex-shrink-0 mt-0.5" />
              ) : (
                <DownloadCloud className="w-5 h-5 text-purple-500 flex-shrink-0 mt-0.5 animate-pulse" />
              )}
              <div className="text-right flex-1">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {status.state === 'downloaded'
                    ? 'تحديث جديد جاهز للتثبيت'
                    : status.state === 'downloading' || status.state === 'available'
                    ? 'جاري تحميل التحديث التلقائي'
                    : status.state === 'not-available'
                    ? 'البرنامج محدّث'
                    : status.state === 'error'
                    ? 'تنبيه التحديثات'
                    : 'التحقق من التحديثات'}
                </p>
                {status.message && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {status.message}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {status.state === 'downloading' && (
            <div className="flex flex-col gap-1">
              <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-2 bg-gradient-to-r from-purple-500 to-sky-500 rounded-full transition-all duration-300"
                  style={{ width: `${status.percent || 0}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-left">
                {status.percent || 0}%
              </span>
            </div>
          )}

          {status.state === 'downloaded' && (
            <button
              type="button"
              onClick={() => updater.installUpdate()}
              className="w-full py-2 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة التشغيل وتثبيت التحديث الآن</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}

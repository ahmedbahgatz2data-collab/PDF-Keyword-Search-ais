import React, { useState } from 'react';
import { 
  Globe, Loader2, Plus, ShieldCheck, 
  AlertTriangle, CheckCircle2, Info, X
} from 'lucide-react';
import { KeywordMapping, ActiveDownload, DownloadBatchResult, DownloadMode } from '../types';

interface RemotePDFLoaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  isStealth: boolean;
  className?: string;
  activeDownloads: ActiveDownload[];
  isDownloading: boolean;
  onDownloadRemotePDFs: (urls: string[]) => Promise<DownloadBatchResult | any>;
  downloadMode: DownloadMode;
  onDownloadModeChange: (mode: DownloadMode) => void;
  downloadConcurrency: number;
  onDownloadConcurrencyChange: (val: number) => void;
}

export default function RemotePDFLoader({
  uploadedFiles,
  keywordMappings,
  onFilesChange,
  isStealth,
  className = '',
  activeDownloads,
  isDownloading,
  onDownloadRemotePDFs,
  downloadMode,
  onDownloadModeChange,
  downloadConcurrency,
  onDownloadConcurrencyChange,
}: RemotePDFLoaderProps) {
  const [remoteUrl, setRemoteUrl] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'warning' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const handleFetchPDF = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteUrl.trim()) return;

    setErrorText(null);
    setNotice(null);

    // Extract all valid non-empty URLs (split by any whitespace, commas, or semicolons)
    const rawUrls = remoteUrl.split(/[\s,;]+/).map(u => u.trim());
    const urlsToProcess = rawUrls.filter(u => u && u.length > 3);

    if (urlsToProcess.length === 0) {
      setErrorText('يرجى إدخال رابط واحد صالح على الأقل.');
      return;
    }

    try {
      const result: DownloadBatchResult = await onDownloadRemotePDFs(urlsToProcess);

      if (result && typeof result === 'object' && 'queuedCount' in result) {
        const totalDupes = (result.duplicatesInBatch || 0) + (result.alreadyExistingCount || 0);

        if (result.queuedCount === 0 && result.retriedCount === 0) {
          // All entered URLs were duplicate in batch or currently loaded/in progress
          setNotice({
            type: 'warning',
            title: 'تم منع تكرار التحميل وتوفير الموارد',
            message: `جميع الروابط المدخلة (${result.totalSubmitted} رابط) مكررة في النص (${result.duplicatesInBatch}) أو موجودة حالياً في قائمة التحميل (${result.alreadyExistingCount}). تم تخطيها لتفادي تكرار التحميل واستهلاك الموارد.`
          });
        } else {
          // Some or all were new unique URLs
          setRemoteUrl(''); // Clear input on successful queueing
          setNotice({
            type: 'success',
            title: `تم بدء تحميل الروابط بنجاح (${downloadConcurrency} بالتوازي)`,
            message: totalDupes > 0
              ? `جاري تحميل ${result.queuedCount + result.retriedCount} رابط جديد بنظام الطابور المتزامن.\nتم تخطي ${totalDupes} رابط مكرر (في النص أو موجود حالياً في التحميل).`
              : `جاري تحميل ومعالجة ${result.queuedCount + result.retriedCount} رابط بنظام الطابور المتزامن السريع.`
          });
        }
      } else {
        // Fallback for unexpected return type
        setRemoteUrl('');
      }
    } catch (err: any) {
      setErrorText(err.message || 'حدث خطأ غير متوقع أثناء معالجة الروابط.');
    }
  };

  return (
    <div className={`glass-panel rounded-3xl p-6 shadow-2xl relative overflow-hidden ${className}`}>
      <div className="absolute top-0 right-0 w-32 h-32 bg-sky-500/[0.02] rounded-full blur-3xl pointer-events-none"></div>
      
      <div className="flex flex-col gap-5">
        {/* Component Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-800/40 rounded-xl">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-md font-semibold font-display text-slate-800 dark:text-slate-200">
                  2. Remote PDF Loader & Link Ingestion (تحميل روابط متعددة)
                </h3>
                <span className="text-[10px] font-mono font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800/40">
                  ⚡ {downloadConcurrency} بالتوازي
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/40 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>منع التكرار التلقائي</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                تنزيل ذكي يحاول عبر السيرفر ثم ينتقل تلقائياً للتحميل المباشر من المتصفح عند انتهاء المهلة أو حجب الـ IP
              </p>
            </div>
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleFetchPDF} className="flex flex-col gap-4">
          <div className="flex-1 flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-display flex flex-wrap justify-between gap-1">
              <span>PDF Document URLs / روابط ملفات الـ PDF المباشرة</span>
              <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold">
                يمكنك إدخال عدة روابط (كل رابط في سطر أو افصل بفاصلة) - سيتم فلترة المكرر تلقائياً
              </span>
            </label>
            <div className="relative">
              <textarea
                required
                rows={3}
                placeholder="https://example.com/file1.pdf&#10;https://example.com/file2.pdf"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                disabled={isDownloading}
                className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-sm py-2.5 px-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-sky-500 focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder-slate-400 dark:placeholder-slate-500 font-mono resize-y"
              />
            </div>
          </div>

          {/* Smart Download Mode & Concurrency Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5">
                <label htmlFor="download-mode-select" className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  طريقة التحميل:
                </label>
                <select
                  id="download-mode-select"
                  value={downloadMode}
                  onChange={(e) => onDownloadModeChange(e.target.value as DownloadMode)}
                  disabled={isDownloading}
                  className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer disabled:opacity-50"
                >
                  <option value="auto" className="bg-white dark:bg-slate-900">ذكي تلقائي (سيرفر ← متصفح)</option>
                  <option value="browser" className="bg-white dark:bg-slate-900">المتصفح مباشرة (IP جهازك)</option>
                  <option value="server" className="bg-white dark:bg-slate-900">السيرفر فقط (Stealth Proxy)</option>
                </select>
              </div>

              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5">
                <label htmlFor="download-concurrency-select" className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  التوازي:
                </label>
                <select
                  id="download-concurrency-select"
                  value={downloadConcurrency}
                  onChange={(e) => onDownloadConcurrencyChange(Number(e.target.value))}
                  disabled={isDownloading}
                  className="bg-transparent text-xs font-mono font-bold text-purple-700 dark:text-purple-300 focus:outline-none cursor-pointer disabled:opacity-50"
                >
                  <option value={10} className="bg-white dark:bg-slate-900">10 (آمن جداً)</option>
                  <option value={25} className="bg-white dark:bg-slate-900">25 (متوازن - موصى به)</option>
                  <option value={50} className="bg-white dark:bg-slate-900">50 (سريع)</option>
                  <option value={100} className="bg-white dark:bg-slate-900">100 (فائق)</option>
                  <option value={200} className="bg-white dark:bg-slate-900">200 (أقصى سرعة)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isDownloading || !remoteUrl.trim()}
              className="w-full sm:w-auto bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 disabled:from-slate-200 dark:disabled:from-slate-800 disabled:to-slate-200 dark:disabled:to-slate-800 text-white font-semibold text-sm py-3 px-8 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-98 cursor-pointer min-w-[170px]"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white/80" />
                  <span>جاري الجلب والمعالجة...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 text-white/80" />
                  <span>بدء تحميل الروابط</span>
                </>
              )}
            </button>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
            <span>فحص فوري ضد التكرار + حماية من الـ Timeout: تقليل التوازي إلى 10 أو 25 يمنع حظر الـ IP من السيرفرات المباشرة مثل source.z2data.com.</span>
          </div>
        </form>

        {/* Deduplication & Success Notice Banner */}
        {notice && (
          <div className={`p-4 rounded-2xl flex items-start justify-between gap-3 shadow-sm border transition-all duration-300 ${
            notice.type === 'success'
              ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
              : notice.type === 'warning'
              ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300'
              : 'bg-sky-50/90 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/40 text-sky-800 dark:text-sky-300'
          }`}>
            <div className="flex items-start gap-3">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              ) : notice.type === 'warning' ? (
                <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              ) : (
                <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
              )}
              <div className="text-right">
                <p className="font-bold text-sm">{notice.title}</p>
                <p className="mt-1 text-xs leading-relaxed whitespace-pre-line opacity-90">{notice.message}</p>
              </div>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-all text-current opacity-70 hover:opacity-100 cursor-pointer"
              title="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* User-facing error message */}
        {errorText && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-400 text-xs p-3.5 rounded-xl flex items-start justify-between gap-2.5 shadow-sm">
            <div className="flex items-start gap-2.5 flex-1 text-right">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-bold text-rose-800 dark:text-rose-300">تنبيه بخصوص تحميل الروابط</p>
                <p className="mt-1 leading-relaxed text-rose-700 dark:text-rose-400 whitespace-pre-line">{errorText}</p>
              </div>
            </div>
            <button
              onClick={() => setErrorText(null)}
              className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-all text-rose-600 dark:text-rose-400 cursor-pointer"
              title="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

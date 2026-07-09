import React, { useState } from 'react';
import { 
  Link, Globe, Loader2, Plus, Shield, 
  AlertTriangle, CheckCircle, Terminal, ArrowRight
} from 'lucide-react';
import { KeywordMapping, ActiveDownload } from '../types';

interface RemotePDFLoaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  isStealth: boolean;
  className?: string;
  activeDownloads: ActiveDownload[];
  isDownloading: boolean;
  onDownloadRemotePDFs: (urls: string[]) => Promise<any>;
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
}: RemotePDFLoaderProps) {
  const [remoteUrl, setRemoteUrl] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleFetchPDF = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteUrl.trim()) return;

    setErrorText(null);

    // Extract all valid non-empty URLs (split by any whitespace, commas, or semicolons)
    const rawUrls = remoteUrl.split(/[\s,;]+/).map(u => u.trim());
    const urlsToProcess = rawUrls.filter(u => {
      if (!u) return false;
      // Simple validation, allow strings that look like domains or full urls
      return u.length > 3;
    });

    if (urlsToProcess.length === 0) {
      setErrorText('يرجى إدخال رابط واحد صالح على الأقل.');
      return;
    }

    try {
      const results = await onDownloadRemotePDFs(urlsToProcess);
      const failed = results.filter((r: any) => !r.success);
      if (failed.length > 0) {
        setErrorText(
          `اكتمل التحميل مع وجود أخطاء في (${failed.length}) من الروابط:\n` +
          failed.map((f: any) => `[${f.url}]: ${f.error}`).join('\n') + 
          `\n\nتوصية: يرجى التحقق من صحة الروابط أو استخدام ميزة الرفع المحلي 'Upload Local' لتجنب جدران الحماية.`
        );
      } else {
        setRemoteUrl('');
      }
    } catch (err: any) {
      setErrorText(err.message || 'حدث خطأ غير متوقع أثناء معالجة الروابط.');
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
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
              <h3 className="text-md font-semibold font-display text-slate-800 dark:text-slate-200">
                2. Remote PDF Loader & Link Ingestion (تحميل روابط متعددة)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                تنزيل ومعالجة ملفات PDF مباشرة من روابط الويب دفعة واحدة وتجاوز الحجب
              </p>
            </div>
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleFetchPDF} className="flex flex-col gap-4">
          <div className="flex-1 flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-display flex justify-between">
              <span>PDF Document URLs / روابط ملفات الـ PDF المباشرة</span>
              <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold">يمكنك إدخال عدة روابط (كل رابط في سطر أو افصل بفاصلة)</span>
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

          <div className="flex justify-end mt-2">
            <button
              type="submit"
              disabled={isDownloading || !remoteUrl.trim()}
              className="w-full md:w-auto bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 disabled:from-slate-200 dark:disabled:from-slate-800 disabled:to-slate-200 dark:disabled:to-slate-800 text-white font-semibold text-sm py-3 px-8 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-98 cursor-pointer min-w-[150px]"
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
        </form>

        {/* User-facing error message */}
        {errorText && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-400 text-xs p-3.5 rounded-xl flex items-start gap-2.5 shadow-sm">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 text-right">
              <p className="font-bold text-rose-800 dark:text-rose-300">تنبيه بخصوص تحميل الروابط</p>
              <p className="mt-1 leading-relaxed text-rose-700 dark:text-rose-400 whitespace-pre-line">{errorText}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

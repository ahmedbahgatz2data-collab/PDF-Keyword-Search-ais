import React, { useState, useRef } from 'react';
import { Upload, File, Trash2, AlertTriangle, CheckCircle, FileUp, Loader2, RotateCcw, Pause, XCircle, Play, ShieldCheck, ExternalLink } from 'lucide-react';
import { KeywordMapping, ActiveDownload } from '../types';

interface PDFFileUploaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  className?: string;
  activeDownloads?: ActiveDownload[];
  onRemoveDownload?: (id: string) => void;
  onRetryDownload?: (id: string) => void;
  onRetryAllFailed?: () => void;
  onClearAllFiles?: () => void;
  isDownloadsPaused?: boolean;
  onPauseDownloads?: () => void;
  onResumeDownloads?: () => void;
  onCancelDownloads?: () => void;
  fileUrls?: Record<string, string>;
  downloadConcurrency?: number;
}

export default function PDFFileUploader({
  uploadedFiles,
  keywordMappings,
  onFilesChange,
  className = '',
  activeDownloads = [],
  onRemoveDownload,
  onRetryDownload,
  onRetryAllFailed,
  onClearAllFiles,
  isDownloadsPaused = false,
  onPauseDownloads,
  onResumeDownloads,
  onCancelDownloads,
  fileUrls = {},
  downloadConcurrency = 200,
}: PDFFileUploaderProps) {
  const [dragActive, setDragActive] = useState(false);
  const [fileFilter, setFileFilter] = useState<'all' | 'succeeded' | 'failed'>('all');
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalDownloads = activeDownloads.length;
  const completedDownloads = activeDownloads.filter(d => d.status === 'completed').length;
  const failedDownloads = activeDownloads.filter(d => d.status === 'failed').length;
  const pendingOrDownloading = activeDownloads.filter(d => d.status === 'pending' || d.status === 'downloading').length;

  const processFiles = (files: FileList) => {
    const validFiles: File[] = [];
    const seenNamesInBatch = new Set<string>();
    let duplicateCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const lowerName = file.name.toLowerCase().trim();

        // Check if duplicate within current batch or already uploaded
        if (seenNamesInBatch.has(lowerName) || uploadedFiles.some(f => f.name.toLowerCase().trim() === lowerName)) {
          duplicateCount++;
          continue;
        }

        seenNamesInBatch.add(lowerName);
        validFiles.push(file);
      }
    }
    
    if (duplicateCount > 0) {
      setDuplicateNotice(`تم تخطي وتجاهل (${duplicateCount}) ملف مكرر موجود مسبقاً لتوفير موارد الذاكرة وتفادي تكرار البيانات.`);
    } else {
      setDuplicateNotice(null);
    }

    if (validFiles.length > 0) {
      onFilesChange([...uploadedFiles, ...validFiles]);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processFiles(e.target.files);
      e.target.value = '';
    }
  };

  // Drag-and-drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveFile = (fileName: string) => {
    onFilesChange(uploadedFiles.filter(f => f.name !== fileName));
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-12 gap-6 ${className}`}>
      {/* Upload Zone */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <h3 className="text-md font-semibold font-display text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <FileUp className="w-5 h-5 text-[#10b981]" />
          <span>2.1 Local PDF Upload (رفع ملف محلي)</span>
        </h3>

        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center min-h-[190px] ${
            dragActive
              ? 'border-[#10b981] bg-emerald-50 dark:bg-emerald-900/20 shadow-sm'
              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50 dark:bg-slate-900/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div className="p-3 bg-[#10b981]/10 rounded-xl mb-3 text-[#10b981] border border-[#10b981]/20">
            <Upload className="w-6 h-6" />
          </div>
          <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">
            Click to upload or drag PDFs
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[240px] mx-auto leading-relaxed">
            You can select and process multiple PDF files simultaneously.
          </p>
        </div>

        {/* Duplicate files alert notice */}
        {duplicateNotice && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300 text-xs p-3 rounded-xl flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 text-right">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span>{duplicateNotice}</span>
            </div>
            <button
              onClick={() => setDuplicateNotice(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-all text-amber-700 dark:text-amber-400 cursor-pointer"
              title="إغلاق التنبيه"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Uploaded Files Manager */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <h3 className="text-sm font-semibold font-display text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <span>Uploaded & Remote PDFs (ملفات الـ PDF المدرجة)</span>
            <span className="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border border-emerald-200 dark:border-emerald-800/60">
              {uploadedFiles.length + activeDownloads.filter(d => d.status !== 'completed').length} files
            </span>
          </h3>
          <div className="flex items-center gap-2.5">
            {failedDownloads > 0 && onRetryAllFailed && (
              <button
                onClick={onRetryAllFailed}
                className="text-xs text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 transition-all flex items-center gap-1.5 cursor-pointer font-bold bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1.5 rounded-xl border border-sky-200 dark:border-sky-900/30 hover:scale-102"
                title="إعادة محاولة الكل للفاشل (Retry All Failed)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة محاولة الكل (Retry All Failed)</span>
              </button>
            )}
            {(uploadedFiles.length > 0 || activeDownloads.length > 0) && (
              <button
                onClick={() => {
                  if (onClearAllFiles) {
                    onClearAllFiles();
                  } else {
                    onFilesChange([]);
                  }
                }}
                className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 bg-rose-50 dark:bg-rose-950/20 px-2.5 py-1.5 rounded-xl border border-rose-100 dark:border-rose-900/30 transition-all flex items-center gap-1 cursor-pointer font-bold hover:scale-102 hover:border-rose-200 dark:hover:border-rose-800"
                title="مسح جميع ملفات الـ PDF المرفوعة والمحملة من الروابط"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>مسح جميع ملفات الـ PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Filters and Controls */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/50 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setFileFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                fileFilter === 'all'
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              الكل (All)
            </button>
            <button
              onClick={() => setFileFilter('succeeded')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                fileFilter === 'succeeded'
                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-200 dark:border-emerald-800/40'
                  : 'text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <span>ناجح (Succeeded)</span>
              <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.25 rounded text-[10px] font-mono font-bold">
                {uploadedFiles.length}
              </span>
            </button>
            <button
              onClick={() => setFileFilter('failed')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                fileFilter === 'failed'
                  ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-400 font-bold border border-rose-200 dark:border-rose-800/40'
                  : 'text-slate-500 hover:text-rose-600 dark:hover:text-rose-400'
              }`}
            >
              <span>فشل (Failed)</span>
              <span className="bg-rose-500/10 text-rose-600 dark:text-rose-400 px-1.5 py-0.25 rounded text-[10px] font-mono font-bold">
                {failedDownloads}
              </span>
            </button>
          </div>
        </div>

        {/* Download Queue Progress Panel */}
        {totalDownloads > 0 && (
          <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl flex flex-col gap-3 shadow-sm transition-all duration-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-display">
                  حالة تحميل الروابط (Remote Download Status)
                </span>
                <span className="text-[10px] font-mono font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800/40">
                  ⚡ طابور ذكي: {downloadConcurrency} بالتوازي
                </span>
              </div>
              <span className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded-lg border border-sky-100 dark:border-sky-900/30">
                {completedDownloads} / {totalDownloads} مكتمل (Completed)
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className="bg-sky-500 dark:bg-sky-400 h-2 rounded-full transition-all duration-300"
                style={{ width: `${totalDownloads > 0 ? (completedDownloads / totalDownloads) * 100 : 0}%` }}
              ></div>
            </div>

            <div className="flex flex-wrap items-center justify-between text-xs gap-3">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span>ناجح (Succeeded): {completedDownloads}</span>
                </span>
                {failedDownloads > 0 && (
                  <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                    <span>فشل (Failed): {failedDownloads}</span>
                  </span>
                )}
                {pendingOrDownloading > 0 && (
                  <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse"></span>
                    <span>متبقي (Remaining): {pendingOrDownloading}</span>
                  </span>
                )}
              </div>

              {/* Pause & Cancel Controls */}
              {pendingOrDownloading > 0 && (
                <div className="flex items-center gap-2">
                  {isDownloadsPaused ? (
                    <button
                      onClick={onResumeDownloads}
                      className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-[11px] font-bold transition-all hover:bg-emerald-100 dark:hover:bg-emerald-950/50 flex items-center gap-1 cursor-pointer shadow-sm hover:scale-102"
                      title="استئناف عمليات التحميل المتوقفة"
                    >
                      <Play className="w-3 h-3 fill-emerald-700/10" />
                      <span>استئناف (Resume)</span>
                    </button>
                  ) : (
                    <button
                      onClick={onPauseDownloads}
                      className="px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40 rounded-xl text-[11px] font-bold transition-all hover:bg-amber-100 dark:hover:bg-amber-950/50 flex items-center gap-1 cursor-pointer shadow-sm hover:scale-102"
                      title="إيقاف عمليات التحميل مؤقتاً"
                    >
                      <Pause className="w-3 h-3" />
                      <span>إيقاف مؤقت (Pause)</span>
                    </button>
                  )}

                  <button
                    onClick={onCancelDownloads}
                    className="px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40 rounded-xl text-[11px] font-bold transition-all hover:bg-rose-100 dark:hover:bg-rose-950/50 flex items-center gap-1 cursor-pointer shadow-sm hover:scale-102"
                    title="إلغاء جميع التحميلات الجارية والمنتظرة"
                  >
                    <XCircle className="w-3 h-3" />
                    <span>إلغاء (Cancel)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Scrollable file manager */}
        <div className="glass-panel-light border border-slate-200 dark:border-slate-800 rounded-2xl flex-1 flex flex-col min-h-[190px] max-h-[190px] overflow-y-auto p-3 gap-2 shadow-sm">
          {((fileFilter === 'all' || fileFilter === 'succeeded') && uploadedFiles.length === 0) &&
           ((fileFilter === 'all' && activeDownloads.filter(d => d.status !== 'completed').length === 0) ||
            (fileFilter === 'failed' && activeDownloads.filter(d => d.status === 'failed').length === 0) ||
            (fileFilter === 'succeeded')) &&
           (fileFilter !== 'failed' || activeDownloads.filter(d => d.status === 'failed').length === 0) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center text-slate-500 dark:text-slate-400">
              <File className="w-10 h-10 stroke-1 text-slate-400 dark:text-slate-500 mb-1" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {fileFilter === 'all' && "No PDF files uploaded yet."}
                {fileFilter === 'succeeded' && "لا توجد ملفات ناجحة بعد (No succeeded files yet)."}
                {fileFilter === 'failed' && "لا توجد ملفات فاشلة (No failed downloads)."}
              </p>
            </div>
          ) : (
            <>
              {/* Active, Pending and Failed Remote Downloads with smart prioritization & slicing */}
              {(() => {
                const filtered = activeDownloads
                  .filter((dl) => {
                    if (fileFilter === 'all') return dl.status !== 'completed';
                    if (fileFilter === 'failed') return dl.status === 'failed';
                    return false;
                  })
                  .sort((a, b) => {
                    // Prioritize downloading first, then failed, then pending
                    const rank = (status: string) => {
                      if (status === 'downloading') return 0;
                      if (status === 'failed') return 1;
                      return 2;
                    };
                    return rank(a.status) - rank(b.status);
                  });

                const displayed = filtered.slice(0, 60);
                const hiddenCount = filtered.length - displayed.length;

                return (
                  <>
                    {displayed.map((dl) => (
                      <div
                        key={dl.id}
                        className="bg-sky-50/40 dark:bg-sky-900/20 border border-sky-100 dark:border-sky-800/40 hover:border-sky-200 dark:hover:border-sky-700/60 transition-all rounded-xl p-3 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-3 min-w-0">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="p-2 bg-sky-50 dark:bg-sky-900/40 rounded-lg text-sky-600 dark:text-sky-400 flex-shrink-0 border border-sky-100/50 dark:border-sky-800/50">
                              {dl.status === 'failed' ? (
                                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                              ) : (
                                <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate font-mono text-left">
                                {dl.name}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                {dl.status === 'downloading' && (
                                  <span className="text-xs text-sky-600 dark:text-sky-400 font-mono animate-pulse font-semibold">
                                    {dl.source === 'browser' ? 'جاري التحميل المباشر من المتصفح...' : 'جاري التحميل...'}
                                  </span>
                                )}
                                {dl.status === 'pending' && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                    في قائمة الانتظار (Queue)
                                  </span>
                                )}
                                {dl.status === 'completed' && (
                                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-1 font-semibold">
                                    <CheckCircle className="w-3 h-3" />
                                    <span>اكتمل التحميل!</span>
                                  </span>
                                )}
                                {dl.status === 'failed' && (
                                  <span className="text-xs text-rose-600 dark:text-rose-400 font-mono max-w-xs truncate text-left" title={dl.error}>
                                    فشل: {dl.error}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 flex-shrink-0">
                            {dl.status === 'failed' && /^https?:\/\//i.test(dl.url) && (
                              <a
                                href={dl.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 transition-colors p-2 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-900/30 cursor-pointer"
                                title="فتح الرابط مباشرة في المتصفح"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                            {dl.status === 'failed' && onRetryDownload && (
                              <button
                                onClick={() => onRetryDownload(dl.id)}
                                className="text-sky-500 hover:text-sky-600 dark:text-sky-400 dark:hover:text-sky-300 transition-colors p-2 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-900/30 cursor-pointer"
                                title="إعادة محاولة التحميل (Retry)"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                            {(dl.status === 'failed' || dl.status === 'completed') && onRemoveDownload && (
                              <button
                                onClick={() => onRemoveDownload(dl.id)}
                                className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors p-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                                title="إزالة من القائمة (Dismiss)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Progressive progress bar */}
                        {(dl.status === 'downloading' || dl.status === 'completed') && (
                          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-1.5 rounded-full transition-all duration-300 ${
                                dl.status === 'completed' ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-sky-500 dark:bg-sky-400'
                              }`}
                              style={{ width: `${dl.progress}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                    ))}

                    {hiddenCount > 0 && (
                      <div className="p-2.5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100/60 dark:bg-slate-800/60 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                        ... بالإضافة إلى {hiddenCount.toLocaleString()} رابط آخر في طابور المعالجة الذكي ({downloadConcurrency} بالتوازي)
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Uploaded Local Files */}
              {fileFilter !== 'failed' && (() => {
                const displayedFiles = uploadedFiles.slice(0, 50);
                const hiddenFilesCount = uploadedFiles.length - displayedFiles.length;

                return (
                  <>
                    {displayedFiles.map((file) => {
                      const originalUrl = fileUrls[file.name];
                      let mappedKw = keywordMappings[file.name] || [];
                      if (originalUrl && keywordMappings[originalUrl]) {
                        const merged = [...mappedKw];
                        keywordMappings[originalUrl].forEach(kw => {
                          if (!merged.includes(kw)) {
                            merged.push(kw);
                          }
                        });
                        mappedKw = merged;
                      }
                      const isAligned = mappedKw.length > 0;
                      
                      return (
                        <div
                          key={file.name}
                          className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200/65 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 transition-all rounded-xl p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="p-2 bg-[#10b981]/10 rounded-lg text-[#10b981] flex-shrink-0">
                              <File className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate font-mono text-left">
                                {file.name}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                  {file.size > 0 ? formatFileSize(file.size) : 'جاهز في IndexedDB'}
                                </span>
                                <span className="text-slate-300 dark:text-slate-600">•</span>
                                {isAligned ? (
                                  <span className="flex items-center gap-1 text-[11px] text-[#10b981] font-semibold">
                                    <CheckCircle className="w-3.5 h-3.5" />
                                    <span className="font-mono">{mappedKw.length} Keyword{mappedKw.length > 1 ? 's' : ''} mapped</span>
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-500 font-semibold">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>No keyword mapped</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          <button
                            onClick={() => handleRemoveFile(file.name)}
                            className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors p-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer flex-shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}

                    {hiddenFilesCount > 0 && (
                      <div className="p-2.5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100/60 dark:bg-slate-800/60 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                        ... بالإضافة إلى {hiddenFilesCount.toLocaleString()} ملف آخر محفوظ وجاهز للتحليل
                      </div>
                    )}
                  </>
                );
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

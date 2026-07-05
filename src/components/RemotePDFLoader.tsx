import React, { useState } from 'react';
import { 
  Link, Globe, Loader2, Plus, Shield, 
  AlertTriangle, CheckCircle, Terminal, ArrowRight
} from 'lucide-react';
import { KeywordMapping } from '../types';

interface RemotePDFLoaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  isStealth: boolean;
  className?: string;
}

export default function RemotePDFLoader({
  uploadedFiles,
  keywordMappings,
  onFilesChange,
  isStealth,
  className = '',
}: RemotePDFLoaderProps) {
  const [remoteUrl, setRemoteUrl] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [stealthLogs, setStealthLogs] = useState<string[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Helper to add lines to virtual stealth terminal
  const addLog = (msg: string) => {
    setStealthLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleFetchPDF = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteUrl.trim()) return;

    setIsDownloading(true);
    setErrorText(null);
    setStealthLogs([]);

    // Extract all valid non-empty URLs (split by any whitespace, commas, or semicolons)
    const rawUrls = remoteUrl.split(/[\s,;]+/).map(u => u.trim());
    const urlsToProcess = rawUrls.filter(u => {
      if (!u) return false;
      // Simple validation, allow strings that look like domains or full urls
      return u.length > 3;
    });

    if (urlsToProcess.length === 0) {
      setErrorText('يرجى إدخال رابط واحد صالح على الأقل.');
      setIsDownloading(false);
      return;
    }

    addLog(`🚀 بدء معالجة دفعة الروابط المضافة (Batch URL Ingestion Process)...`);
    addLog(`📋 تم العثور على عدد (${urlsToProcess.length}) روابط صالحة للتحميل.`);
    addLog(`🛡️ نمط التخفي (Stealth Mode): ${isStealth ? 'مفعّل نشط (got-scraping)' : 'معطّل (اتصال مباشر)'}`);

    let successCount = 0;
    let failCount = 0;
    const errors: string[] = [];

    const fetchPromises = urlsToProcess.map(async (originalUrl, index) => {
      let formattedUrl = originalUrl;
      
      if (!/^https?:\/\//i.test(formattedUrl)) {
        formattedUrl = `https://${formattedUrl}`;
      }

      addLog(`🔄 بدء جلب الرابط (${index + 1}/${urlsToProcess.length}): ${formattedUrl}`);

      // Check duplicate
      if (uploadedFiles.some(f => f.name.toLowerCase() === formattedUrl.toLowerCase())) {
        addLog(`⚠️ هذا الرابط مدرج بالفعل في القائمة وسيتم تخطيه: ${formattedUrl}`);
        return null;
      }

      try {
        addLog(`📡 جاري الاتصال الآمن بالخادم الخلفي للرابط: ${formattedUrl}`);
        const response = await fetch('/api/fetch-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            url: formattedUrl,
            stealth: isStealth
          })
        });

        const data = await response.json();

        // Integrate logs from the server if available
        if (data.logs && Array.isArray(data.logs)) {
          data.logs.forEach((log: string) => {
            setStealthLogs(prev => [...prev, log]);
          });
        }

        if (!response.ok || !data.success) {
          throw new Error(data.error || `خطأ HTTP ${response.status}`);
        }

        addLog(`📥 تم استلام البيانات للرابط بنجاح! الحجم: ${formatFileSize(data.size)}`);

        // Convert base64 back to Blob
        const binaryString = window.atob(data.pdfBase64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let idx = 0; idx < len; idx++) {
          bytes[idx] = binaryString.charCodeAt(idx);
        }
        
        const pdfBlob = new Blob([bytes], { type: 'application/pdf' });
        
        // Construct File object with support for legacy environments
        const createPdfFile = (blob: Blob, name: string): File => {
          try {
            return new File([blob], name, { type: 'application/pdf' });
          } catch (e) {
            const file = new Blob([blob], { type: 'application/pdf' }) as any;
            Object.defineProperty(file, 'name', {
              value: name,
              writable: false,
              configurable: true
            });
            Object.defineProperty(file, 'lastModified', {
              value: Date.now(),
              writable: false,
              configurable: true
            });
            return file as File;
          }
        };

        const pdfFile = createPdfFile(pdfBlob, formattedUrl);
        successCount++;
        addLog(`🎉 تم دمج الرابط "${formattedUrl}" بنجاح في القائمة.`);
        return pdfFile;
      } catch (err: any) {
        console.error(err);
        failCount++;
        const errMsg = err.message || 'حدث خطأ أثناء الاتصال';
        addLog(`❌ فشل تحميل الرابط: ${formattedUrl} | السبب: ${errMsg}`);
        errors.push(`[${originalUrl}]: ${errMsg}`);
        return null;
      }
    });

    const results = await Promise.all(fetchPromises);
    const newFiles = results.filter((file): file is File => file !== null);
    const newFilesList = [...uploadedFiles, ...newFiles];

    addLog(`========================================`);
    addLog(`🏁 اكتملت العملية! النجاح: ${successCount} | الفشل: ${failCount}`);

    // Update parent state with all successfully loaded files
    onFilesChange(newFilesList);

    if (failCount > 0) {
      setErrorText(
        `اكتمل التحميل مع وجود أخطاء في (${failCount}) من الروابط:\n` +
        errors.join('\n') + 
        `\n\nتوصية: يرجى التحقق من صحة الروابط أو استخدام ميزة الرفع المحلي 'Upload Local' لتجنب جدران الحماية.`
      );
    } else {
      // Clear inputs upon absolute success
      setRemoteUrl('');
    }

    setIsDownloading(false);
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
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-500/10 rounded-xl text-sky-400 border border-sky-500/10">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-md font-semibold font-display text-slate-100">
                2. Remote PDF Loader & Link Ingestion (تحميل روابط متعددة)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                تنزيل ومعالجة ملفات PDF مباشرة من روابط الويب دفعة واحدة وتجاوز الحجب
              </p>
            </div>
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleFetchPDF} className="flex flex-col gap-4">
          <div className="flex-1 flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 font-display flex justify-between">
              <span>PDF Document URLs / روابط ملفات الـ PDF المباشرة</span>
              <span className="text-[10px] text-sky-400">يمكنك إدخال عدة روابط (كل رابط في سطر أو افصل بفاصلة)</span>
            </label>
            <div className="relative">
              <textarea
                required
                rows={3}
                placeholder="https://example.com/file1.pdf&#10;https://example.com/file2.pdf"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                disabled={isDownloading}
                className="w-full bg-black/35 border border-white/10 text-slate-100 text-sm py-2.5 px-3 rounded-xl focus:outline-none focus:border-sky-500 transition-colors placeholder-slate-500 font-mono resize-y"
              />
            </div>
          </div>

          <div className="flex justify-end mt-2">
            <button
              type="submit"
              disabled={isDownloading || !remoteUrl.trim()}
              className="w-full md:w-auto bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 text-white font-semibold text-sm py-3 px-8 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 shadow-lg shadow-sky-500/10 active:scale-98 cursor-pointer min-w-[150px]"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-sky-200" />
                  <span>جاري الجلب والمعالجة...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 text-sky-200" />
                  <span>بدء تحميل الروابط</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Terminal Logger */}
        {(stealthLogs.length > 0 || isDownloading) && (
          <div className="bg-black/55 border border-white/10 rounded-2xl p-4 font-mono text-[11px] text-slate-300 leading-relaxed max-h-[180px] overflow-y-auto">
            <div className="flex items-center gap-2 text-slate-400 border-b border-white/5 pb-2 mb-2 font-display">
              <Terminal className="w-3.5 h-3.5 text-sky-400" />
              <span>سجل الاتصال وتجاوز جدران الحماية (Stealth Processing Console):</span>
            </div>
            <div className="flex flex-col gap-1 text-left">
              {stealthLogs.map((log, index) => (
                <div key={index} className="flex items-start gap-1">
                  <ArrowRight className="w-3 h-3 text-sky-500 mt-0.5 flex-shrink-0" />
                  <span className={log.includes('❌') ? 'text-rose-400' : log.includes('✅') || log.includes('🎉') ? 'text-emerald-400' : 'text-slate-300'}>
                    {log}
                  </span>
                </div>
              ))}
              {isDownloading && (
                <div className="flex items-center gap-1.5 text-sky-400 animate-pulse mt-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping"></span>
                  <span>جاري تنفيذ نفق التصفح وجلب البيانات الثنائية للملف...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* User-facing error message */}
        {errorText && (
          <div className="bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs p-3.5 rounded-xl flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 text-right">
              <p className="font-semibold text-rose-200">تنبيه بخصوص تحميل الروابط</p>
              <p className="mt-1 leading-relaxed text-slate-300 whitespace-pre-line">{errorText}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

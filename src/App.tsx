import React, { useState, useEffect, useRef } from 'react';
import { SearchResult, KeywordMapping, SearchProgress, SearchSession, ActiveDownload, DownloadBatchResult, DownloadMode } from './types';
import { extractTextFromPDF } from './utils/pdfParser';
import KeywordManager from './components/KeywordManager';
import PDFFileUploader from './components/PDFFileUploader';
import RemotePDFLoader from './components/RemotePDFLoader';
import SearchResultsTable from './components/SearchResultsTable';
import UpdateNotifier from './components/UpdateNotifier';
import { Play, RotateCcw, FileSearch, Search, Cpu, Sparkles, CheckCircle2, Shield, ShieldAlert, Sun, Moon, Pause, XCircle, Download, FileSpreadsheet, Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import { storePDF, getAllPDFs, deletePDF, clearAllPDFs, getPDF, getAllPDFNames } from './utils/pdfStore';
import { normalizePdfUrl, getFilenameFromUrl, deduplicateUrls } from './utils/urlUtils';
import { exportResultsToExcel, exportResultsToTxt } from './utils/exportUtils';

export default function App() {
  // Application State
  const [keywordMappings, setKeywordMappings] = useState<KeywordMapping>(() => {
    try {
      const saved = localStorage.getItem('pdf_scraper_keyword_mappings');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);

  // Load files from IndexedDB on startup (lightweight reference without filling RAM with gigabytes of Blobs)
  useEffect(() => {
    const loadStoredFiles = async () => {
      try {
        const names = await getAllPDFNames();
        if (names && names.length > 0) {
          const files = names.map(name => new File([], name, { type: 'application/pdf' }));
          setPdfFiles(files);
        }
      } catch (error) {
        console.error('Failed to load files from IndexedDB:', error);
      }
    };
    loadStoredFiles();
  }, []);

  const handleFilesChange = async (newFiles: File[]) => {
    // Deduplicate incoming files by name (case-insensitive) to prevent any duplicates
    const uniqueFilesMap = new Map<string, File>();
    for (const f of newFiles) {
      const key = f.name.toLowerCase().trim();
      if (!uniqueFilesMap.has(key)) {
        uniqueFilesMap.set(key, f);
      }
    }
    const deduplicatedFiles = Array.from(uniqueFilesMap.values());

    try {
      // Find removed files
      const removed = pdfFiles.filter(f => !deduplicatedFiles.some(nf => nf.name.toLowerCase().trim() === f.name.toLowerCase().trim()));
      for (const f of removed) {
        await deletePDF(f.name);
      }

      if (removed.length > 0) {
        const removedNames = new Set(removed.map(r => r.name.toLowerCase().trim()));
        setActiveDownloads(prev => prev.filter(dl => !removedNames.has(dl.name.toLowerCase().trim())));
        setFileUrls(prev => {
          const next = { ...prev };
          removed.forEach(r => delete next[r.name]);
          return next;
        });
      }
      
      // Find added files
      const added = deduplicatedFiles.filter(nf => !pdfFiles.some(f => f.name.toLowerCase().trim() === nf.name.toLowerCase().trim()));
      for (const f of added) {
        await storePDF(f.name, f);
      }
    } catch (e) {
      console.error('Error syncing file changes with IndexedDB:', e);
    }
    setPdfFiles(deduplicatedFiles);
  };

  const [searchResults, setSearchResults] = useState<SearchResult[]>(() => {
    const saved = localStorage.getItem('pdf_scraper_search_results');
    return saved ? JSON.parse(saved) : [];
  });
  const [isSearching, setIsSearching] = useState(false);
  const [isStealth, setIsStealth] = useState<boolean>(() => {
    const saved = localStorage.getItem('pdf_scraper_stealth_mode');
    return saved !== null ? saved === 'true' : true;
  });
  const [history, setHistory] = useState<SearchSession[]>(() => {
    const saved = localStorage.getItem('pdf_scraper_history');
    return saved ? JSON.parse(saved) : [];
  });
  const [fileUrls, setFileUrls] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem('pdf_scraper_file_urls');
    return saved ? JSON.parse(saved) : {};
  });
  const [isExactMatch, setIsExactMatch] = useState<boolean>(() => {
    const saved = localStorage.getItem('pdf_scraper_exact_match');
    return saved !== null ? saved === 'true' : false;
  });

  useEffect(() => {
    localStorage.setItem('pdf_scraper_exact_match', String(isExactMatch));
  }, [isExactMatch]);

  const [progress, setProgress] = useState<SearchProgress>({
    total: 0,
    current: 0,
    statusText: '',
    percentage: 0,
  });

  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>(() => {
    const saved = localStorage.getItem('pdf_scraper_active_downloads');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as ActiveDownload[];
        return parsed.map(dl => {
          if (dl.status === 'pending' || dl.status === 'downloading') {
            return {
              ...dl,
              status: 'failed',
              error: 'Download interrupted by page refresh (تم قطع التحميل بسبب تحديث الصفحة)'
            };
          }
          return dl;
        });
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  const [isDownloading, setIsDownloading] = useState(false);

  // Download Mode & Concurrency (Smart Hybrid: server -> browser direct fallback)
  const [downloadMode, setDownloadMode] = useState<DownloadMode>(() => {
    const saved = localStorage.getItem('pdf_scraper_download_mode');
    if (saved === 'auto' || saved === 'browser' || saved === 'server') return saved;
    return 'auto';
  });
  const [downloadConcurrency, setDownloadConcurrency] = useState<number>(() => {
    const saved = Number(localStorage.getItem('pdf_scraper_download_concurrency_v2'));
    if ([10, 25, 50, 100, 200].includes(saved)) return saved;
    return 200;
  });
  const downloadModeRef = useRef<DownloadMode>(downloadMode);
  const downloadConcurrencyRef = useRef<number>(downloadConcurrency);
  // Tracks hosts where backend timed out during this session so subsequent URLs immediately try browser direct
  const serverUnreachableHostsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    downloadModeRef.current = downloadMode;
    localStorage.setItem('pdf_scraper_download_mode', downloadMode);
    // Reset host circuit breaker when user changes mode
    serverUnreachableHostsRef.current.clear();
  }, [downloadMode]);

  useEffect(() => {
    downloadConcurrencyRef.current = downloadConcurrency;
    localStorage.setItem('pdf_scraper_download_concurrency_v2', String(downloadConcurrency));
  }, [downloadConcurrency]);

  // Download Control State & Refs
  const [isDownloadsPaused, setIsDownloadsPaused] = useState(false);
  const downloadsPausedRef = useRef(false);
  const downloadsCancelledRef = useRef(false);
  const downloadAbortControllers = useRef<Record<string, AbortController>>({});

  // Search Control State & Refs
  const [isSearchingPaused, setIsSearchingPaused] = useState(false);
  const searchingPausedRef = useRef(false);
  const searchingCancelledRef = useRef(false);
  const [showResultsTable, setShowResultsTable] = useState<boolean>(true);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('pdf_scraper_dark_mode');
    return saved !== null ? saved === 'true' : true;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
      document.body.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.body.classList.add('light');
      document.body.classList.remove('dark');
    }
    localStorage.setItem('pdf_scraper_dark_mode', String(isDarkMode));
  }, [isDarkMode]);

  useEffect(() => {
    const handler = setTimeout(() => {
      try {
        const capped = searchResults.slice(-300);
        localStorage.setItem('pdf_scraper_search_results', JSON.stringify(capped));
      } catch (e) {
        console.warn('LocalStorage limit reached for search results, skipping cache:', e);
      }
    }, 1000);
    return () => clearTimeout(handler);
  }, [searchResults]);

  useEffect(() => {
    const handler = setTimeout(() => {
      try {
        const capped = activeDownloads.slice(-300);
        localStorage.setItem('pdf_scraper_active_downloads', JSON.stringify(capped));
      } catch (e) {
        console.warn('LocalStorage limit reached for active downloads, skipping cache:', e);
      }
    }, 1000);
    return () => clearTimeout(handler);
  }, [activeDownloads]);

  // Debounced persistence for fileUrls to avoid synchronous blocking with thousands of items
  useEffect(() => {
    const handler = setTimeout(() => {
      try {
        localStorage.setItem('pdf_scraper_file_urls', JSON.stringify(fileUrls));
      } catch (e) {
        console.warn('LocalStorage limit reached for fileUrls:', e);
      }
    }, 1000);
    return () => clearTimeout(handler);
  }, [fileUrls]);

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Helper: verify downloaded bytes represent an actual PDF file
  const isValidPdfBytes = (bytes: Uint8Array, contentType?: string | null): boolean => {
    if (!bytes || bytes.length < 5) return false;
    const sliceLen = Math.min(1024, bytes.length);
    let headerText = '';
    for (let i = 0; i < sliceLen; i++) {
      headerText += String.fromCharCode(bytes[i]);
    }
    if (headerText.includes('%PDF-')) return true;
    if (contentType && contentType.toLowerCase().includes('application/pdf')) {
      return bytes.length > 100 && !headerText.toLowerCase().includes('<html');
    }
    return false;
  };

  // Helper: get URL host safely
  const getUrlHost = (urlStr: string): string => {
    try {
      return new URL(urlStr).host.toLowerCase();
    } catch {
      return '';
    }
  };

  // Helper: direct browser fetch (uses user's own IP/network/VPN — bypasses cloud server IP blocks!)
  const fetchPdfDirectlyFromBrowser = async (
    url: string,
    signal: AbortSignal
  ): Promise<{ blob: Blob; filename: string; size: number }> => {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), 30000);
    const onExternalAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        redirect: 'follow',
        headers: {
          'Accept': 'application/pdf,*/*;q=0.8'
        },
        signal: timeoutController.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const contentType = response.headers.get('content-type');

      if (!isValidPdfBytes(bytes, contentType)) {
        throw new Error(`المحتوى ليس ملف PDF صالح (${contentType || 'unknown'})`);
      }

      const blob = new Blob([bytes], { type: 'application/pdf' });
      const inferredName = getFilenameFromUrl(response.url || url) || getFilenameFromUrl(url) || 'document.pdf';
      return { blob, filename: inferredName, size: bytes.length };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onExternalAbort);
    }
  };

  // Helper: server proxy fetch (/api/fetch-pdf)
  const fetchPdfViaServer = async (
    url: string,
    signal: AbortSignal
  ): Promise<{ blob: Blob; filename: string; size: number; errorCode?: string }> => {
    const response = await fetch('/api/fetch-pdf', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url,
        stealth: isStealth,
        timeoutMs: 30000
      }),
      signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      const err: any = new Error(data.error || `HTTP ${response.status}`);
      err.errorCode = data.errorCode || (response.status === 504 ? 'NETWORK_TIMEOUT' : 'SERVER_ERROR');
      throw err;
    }

    const binaryString = window.atob(data.pdfBase64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let idx = 0; idx < len; idx++) {
      bytes[idx] = binaryString.charCodeAt(idx);
    }

    const blob = new Blob([bytes], { type: 'application/pdf' });
    return {
      blob,
      filename: data.filename || getFilenameFromUrl(url) || url,
      size: data.size || bytes.length
    };
  };

  const executeDownload = async (dl: ActiveDownload): Promise<{ success: boolean; file?: File }> => {
    if (downloadsCancelledRef.current) {
      setActiveDownloads(prev =>
        prev.map(item => item.id === dl.id ? { ...item, status: 'failed', error: 'تم إلغاء التحميل (Download Cancelled)' } : item)
      );
      return { success: false };
    }

    // Set status to downloading
    setActiveDownloads(prev =>
      prev.map(item =>
        item.id === dl.id ? { ...item, status: 'downloading', progress: 20, error: undefined, errorCode: undefined } : item
      )
    );

    // Create abort controller
    const controller = new AbortController();
    downloadAbortControllers.current[dl.id] = controller;

    const mode = downloadModeRef.current;
    const host = getUrlHost(dl.url);

    try {
      let pdfBlob: Blob | null = null;
      let resolvedName = '';
      let fileSize = 0;
      let fetchSource: 'server' | 'browser' = 'server';

      if (mode === 'browser') {
        const directRes = await fetchPdfDirectlyFromBrowser(dl.url, controller.signal);
        pdfBlob = directRes.blob;
        resolvedName = directRes.filename;
        fileSize = directRes.size;
        fetchSource = 'browser';
      } else if (mode === 'server') {
        const serverRes = await fetchPdfViaServer(dl.url, controller.signal);
        pdfBlob = serverRes.blob;
        resolvedName = serverRes.filename;
        fileSize = serverRes.size;
        fetchSource = 'server';
      } else {
        // AUTO (Smart Hybrid Mode)
        const hostPreviouslyBlockedOnServer = Boolean(host && serverUnreachableHostsRef.current.has(host));

        if (hostPreviouslyBlockedOnServer) {
          // Skip doomed server wait; try browser directly first
          try {
            const directRes = await fetchPdfDirectlyFromBrowser(dl.url, controller.signal);
            pdfBlob = directRes.blob;
            resolvedName = directRes.filename;
            fileSize = directRes.size;
            fetchSource = 'browser';
          } catch (browserErr: any) {
            if (controller.signal.aborted) throw browserErr;
            throw new Error(`السيرفر محجوب/منتهي المهلة من ${host}، والمتصفح منع الجلب المباشر (CORS أو مهلة اتصال). يمكنك تحميله من الرابط مباشرة أو تجربة وضع آخر.`);
          }
        } else {
          // Try server proxy first (bypasses CORS)
          try {
            const serverRes = await fetchPdfViaServer(dl.url, controller.signal);
            pdfBlob = serverRes.blob;
            resolvedName = serverRes.filename;
            fileSize = serverRes.size;
            fetchSource = 'server';
          } catch (serverErr: any) {
            if (controller.signal.aborted) throw serverErr;

            const isServerBlockedOrTimeout =
              serverErr.errorCode === 'NETWORK_TIMEOUT' ||
              serverErr.errorCode === 'BLOCKED_OR_RATE_LIMITED' ||
              serverErr.errorCode === 'SERVER_ERROR' ||
              String(serverErr.message || '').toLowerCase().includes('timed out');

            if (isServerBlockedOrTimeout && host && serverErr.errorCode === 'NETWORK_TIMEOUT') {
              serverUnreachableHostsRef.current.add(host);
            }

            // Automatic fallback to Direct Browser Fetch (user's own IP/network)
            setActiveDownloads(prev =>
              prev.map(item =>
                item.id === dl.id ? { ...item, progress: 45, source: 'browser' } : item
              )
            );

            try {
              const directRes = await fetchPdfDirectlyFromBrowser(dl.url, controller.signal);
              pdfBlob = directRes.blob;
              resolvedName = directRes.filename;
              fileSize = directRes.size;
              fetchSource = 'browser';
            } catch (browserErr: any) {
              if (controller.signal.aborted) throw browserErr;
              const serverMsg = serverErr.message || 'Server fetch failed';
              const browserIsCors = browserErr.name === 'TypeError' || String(browserErr.message || '').toLowerCase().includes('failed to fetch');
              if (isServerBlockedOrTimeout && browserIsCors) {
                throw new Error(`انتهت مهلة السيرفر (${host || 'المضيف'}) والمتصفح منع الجلب المباشر بسبب CORS. جرّب تقليل التوازي أو فتح الرابط يدوياً.`);
              }
              throw new Error(`فشل السيرفر (${serverMsg}) والمباشر (${browserErr.message || 'CORS'}).`);
            }
          }
        }
      }

      if (!pdfBlob) {
        throw new Error('لم يتم استلام بيانات ملف PDF.');
      }

      // Store in IndexedDB
      await storePDF(resolvedName, pdfBlob);

      // Track Name-to-URL associations
      setFileUrls(prev => ({ ...prev, [resolvedName]: dl.url }));

      // Update active downloads status to completed
      setActiveDownloads(prev =>
        prev.map(item =>
          item.id === dl.id
            ? { ...item, status: 'completed', progress: 100, name: resolvedName, size: fileSize, source: fetchSource, error: undefined }
            : item
        )
      );

      // Append lightweight reference to pdfFiles
      const lightweightFile = new File([], resolvedName, { type: 'application/pdf' });
      setPdfFiles(prev => {
        if (prev.some(f => f.name.toLowerCase().trim() === lightweightFile.name.toLowerCase().trim())) return prev;
        return [...prev, lightweightFile];
      });

      // Copy mapping if resolved name is different
      setKeywordMappings(prev => {
        const updated = { ...prev };
        const originalUrlMapping = updated[dl.url];
        if (originalUrlMapping && resolvedName !== dl.url) {
          if (!updated[resolvedName]) {
            updated[resolvedName] = [];
          }
          originalUrlMapping.forEach(kw => {
            if (!updated[resolvedName].includes(kw)) {
              updated[resolvedName].push(kw);
            }
          });
          delete updated[dl.url];
        }
        return updated;
      });

      return { success: true, file: lightweightFile };

    } catch (err: any) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        setActiveDownloads(prev =>
          prev.map(item =>
            item.id === dl.id ? { ...item, status: 'pending', progress: 0, error: undefined } : item
          )
        );
        return { success: false };
      }
      const errMsg = err.message || 'Error downloading file';

      setActiveDownloads(prev =>
        prev.map(item =>
          item.id === dl.id ? { ...item, status: 'failed', error: errMsg, errorCode: err.errorCode, progress: 0 } : item
        )
      );

      return { success: false };
    } finally {
      delete downloadAbortControllers.current[dl.id];
    }
  };

  // Controlled Concurrency Queue with user-configurable parallel workers
  const runDownloadQueue = async (itemsToDownload: ActiveDownload[]) => {
    if (itemsToDownload.length === 0) return;

    setIsDownloading(true);
    setIsDownloadsPaused(false);
    downloadsPausedRef.current = false;
    downloadsCancelledRef.current = false;

    let currentIndex = 0;
    const total = itemsToDownload.length;
    const concurrency = Math.min(downloadConcurrencyRef.current || 200, total);

    const worker = async () => {
      while (true) {
        if (downloadsCancelledRef.current) break;

        // Handle pause state
        while (downloadsPausedRef.current) {
          if (downloadsCancelledRef.current) break;
          await new Promise(r => setTimeout(r, 200));
        }
        if (downloadsCancelledRef.current) break;

        const idx = currentIndex++;
        if (idx >= total) break;

        const dl = itemsToDownload[idx];
        await executeDownload(dl);
      }
    };

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    setActiveDownloads(prev => {
      const hasActive = prev.some(item => item.status === 'downloading' || item.status === 'pending');
      if (!hasActive) {
        setIsDownloading(false);
      }
      return prev;
    });
  };

  const downloadRemotePDFs = async (urls: string[]): Promise<DownloadBatchResult> => {
    if (urls.length === 0) {
      return {
        totalSubmitted: 0,
        uniqueSubmitted: 0,
        duplicatesInBatch: 0,
        alreadyExistingCount: 0,
        queuedCount: 0,
        retriedCount: 0,
        success: true,
      };
    }

    // 1. Strict exact deduplication within this submission batch as-is (no modification, no alteration)
    const { uniqueUrls, duplicatesCount: duplicatesInBatch } = deduplicateUrls(urls);

    // 2. Build fast lookup maps ONLY for currently present active downloads
    // A URL is ONLY considered existing if it is currently in activeDownloads with completed, downloading, or pending status.
    // If it was downloaded previously but is not currently present in activeDownloads, it is NOT a duplicate.
    const currentActiveMap = new Map<string, ActiveDownload>();
    const failedToRetryMap = new Map<string, ActiveDownload>();

    activeDownloads.forEach(dl => {
      const exactUrl = dl.url.trim();
      if (!exactUrl) return;

      if (dl.status === 'completed' || dl.status === 'downloading' || dl.status === 'pending') {
        currentActiveMap.set(exactUrl, dl);
      } else if (dl.status === 'failed') {
        failedToRetryMap.set(exactUrl, dl);
      }
    });

    const newDownloads: ActiveDownload[] = [];
    const itemsToRetry: ActiveDownload[] = [];
    let alreadyExistingCount = 0;

    uniqueUrls.forEach((url, i) => {
      const exactUrl = url.trim();

      // Check if URL is currently loaded or in-progress
      if (currentActiveMap.has(exactUrl)) {
        alreadyExistingCount++;
        return;
      }

      // Check if URL previously failed in the current list -> allow retry
      if (failedToRetryMap.has(exactUrl)) {
        const failedDl = failedToRetryMap.get(exactUrl)!;
        itemsToRetry.push(failedDl);
        failedToRetryMap.delete(exactUrl);
        return;
      }

      // Fresh unique download to queue
      const inferredFilename = getFilenameFromUrl(exactUrl);
      const newDl: ActiveDownload = {
        id: `download-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        url: exactUrl, // Stored exactly as entered without modifications
        name: inferredFilename || exactUrl,
        status: 'pending',
        progress: 0,
      };

      newDownloads.push(newDl);
      currentActiveMap.set(exactUrl, newDl);
    });

    // Update activeDownloads state for retried items
    if (itemsToRetry.length > 0) {
      const retryIds = new Set(itemsToRetry.map(item => item.id));
      setActiveDownloads(prev =>
        prev.map(item =>
          retryIds.has(item.id)
            ? { ...item, status: 'pending', progress: 0, error: undefined }
            : item
        )
      );
    }

    // Append new downloads to state
    if (newDownloads.length > 0) {
      setActiveDownloads(prev => [...prev, ...newDownloads]);
    }

    // Queue downloads if any items need downloading
    const toExecute = [...itemsToRetry, ...newDownloads];
    if (toExecute.length > 0) {
      runDownloadQueue(toExecute);
    }

    return {
      totalSubmitted: urls.length,
      uniqueSubmitted: uniqueUrls.length,
      duplicatesInBatch,
      alreadyExistingCount,
      queuedCount: newDownloads.length,
      retriedCount: itemsToRetry.length,
      success: true,
    };
  };

  const removeDownload = (id: string) => {
    const dl = activeDownloads.find(item => item.id === id);
    setActiveDownloads(prev => prev.filter(item => item.id !== id));
    if (dl && dl.name) {
      setPdfFiles(prev => prev.filter(f => f.name.toLowerCase().trim() !== dl.name.toLowerCase().trim()));
      deletePDF(dl.name).catch(console.error);
      setFileUrls(prev => {
        const next = { ...prev };
        delete next[dl.name];
        return next;
      });
    }
  };

  const retryDownload = async (id: string) => {
    const dl = activeDownloads.find(item => item.id === id);
    if (!dl) return;

    // Allow manual retry to re-probe the host on backend
    const host = getUrlHost(dl.url);
    if (host) {
      serverUnreachableHostsRef.current.delete(host);
    }

    setActiveDownloads(prev =>
      prev.map(item => item.id === id ? { ...item, status: 'pending', error: undefined, errorCode: undefined, progress: 0 } : item)
    );

    setIsDownloading(true);
    setIsDownloadsPaused(false);
    downloadsPausedRef.current = false;
    downloadsCancelledRef.current = false;

    await executeDownload(dl);
    
    // Check if there are other downloads active
    setActiveDownloads(prev => {
      const hasActive = prev.some(item => item.status === 'downloading' || item.status === 'pending');
      if (!hasActive) {
        setIsDownloading(false);
      }
      return prev;
    });
  };

  const retryAllFailed = async () => {
    const failed = activeDownloads.filter(d => d.status === 'failed');
    if (failed.length === 0) return;

    // Reset circuit breaker so manual Retry All re-probes previously timed-out hosts
    serverUnreachableHostsRef.current.clear();

    // Reset failed to pending
    setActiveDownloads(prev =>
      prev.map(item => item.status === 'failed' ? { ...item, status: 'pending', error: undefined, errorCode: undefined, progress: 0 } : item)
    );

    // Run failed downloads with the concurrency queue
    await runDownloadQueue(failed);
  };

  // Download Control Functions
  const pauseDownloads = () => {
    setIsDownloadsPaused(true);
    downloadsPausedRef.current = true;
    
    // Abort active fetches so they can resume later
    (Object.values(downloadAbortControllers.current) as AbortController[]).forEach(controller => controller.abort());
    downloadAbortControllers.current = {};

    setActiveDownloads(prev =>
      prev.map(item =>
        item.status === 'downloading' || item.status === 'pending'
          ? { ...item, status: 'pending', error: undefined }
          : item
      )
    );
  };

  const resumeDownloads = async () => {
    setIsDownloadsPaused(false);
    downloadsPausedRef.current = false;
    downloadsCancelledRef.current = false;

    const pending = activeDownloads.filter(dl => dl.status === 'pending');
    if (pending.length > 0) {
      await runDownloadQueue(pending);
    }
  };

  const cancelDownloads = () => {
    downloadsCancelledRef.current = true;
    downloadsPausedRef.current = false;
    setIsDownloadsPaused(false);
    setIsDownloading(false);

    // Abort all active fetch requests
    (Object.values(downloadAbortControllers.current) as AbortController[]).forEach(controller => controller.abort());
    downloadAbortControllers.current = {};

    // Clear abort controller storage
    downloadAbortControllers.current = {};

    // Mark pending or downloading files as cancelled/failed
    setActiveDownloads(prev =>
      prev.map(item =>
        item.status === 'downloading' || item.status === 'pending'
          ? { ...item, status: 'failed', error: 'تم إلغاء التحميل من قبل المستخدم (Cancelled by user)' }
          : item
      )
    );
  };

  // Search/Analysis Control Functions
  const pauseSearch = () => {
    setIsSearchingPaused(true);
    searchingPausedRef.current = true;
    setProgress(prev => ({
      ...prev,
      statusText: 'تم الإيقاف المؤقت لعملية التحليل (Analysis Paused)',
    }));
  };

  const resumeSearch = () => {
    setIsSearchingPaused(false);
    searchingPausedRef.current = false;
    setProgress(prev => ({
      ...prev,
      statusText: 'جاري استئناف التحليل... (Resuming analysis...)',
    }));
  };

  const cancelSearch = () => {
    searchingCancelledRef.current = true;
    searchingPausedRef.current = false;
    setIsSearchingPaused(false);
    setIsSearching(false);
    setProgress(prev => ({
      ...prev,
      statusText: 'تم إلغاء عملية تحليل المستندات (Analysis Cancelled)',
    }));
  };

  const clearAllFilesAndDownloads = async () => {
    setPdfFiles([]);
    setActiveDownloads([]);
    setSearchResults([]);
    setFileUrls({});
    setProgress({
      total: 0,
      current: 0,
      statusText: '',
      percentage: 0,
    });
    localStorage.removeItem('pdf_scraper_search_results');
    localStorage.removeItem('pdf_scraper_active_downloads');
    localStorage.removeItem('pdf_scraper_file_urls');
    await clearAllPDFs();
  };

  // Automatically persist keywordMappings whenever they change
  useEffect(() => {
    try {
      localStorage.setItem('pdf_scraper_keyword_mappings', JSON.stringify(keywordMappings));
    } catch (e) {
      console.warn('LocalStorage limit reached for keyword mappings:', e);
    }
  }, [keywordMappings]);

  const handleMappingsChange = (newMappings: KeywordMapping) => {
    const updated = { ...newMappings };

    // Resolve any mappings defined for original URLs to their downloaded resolved filenames
    Object.entries(fileUrls).forEach(([resolvedName, originalUrl]) => {
      const url = originalUrl as string;
      const urlMapping = updated[url];
      if (urlMapping && urlMapping.length > 0) {
        if (!updated[resolvedName]) {
          updated[resolvedName] = [];
        }
        urlMapping.forEach(kw => {
          if (!updated[resolvedName].includes(kw)) {
            updated[resolvedName].push(kw);
          }
        });
        // Remove the original URL mapping now that the file is downloaded and mapped to its real file name
        delete updated[url];
      }
    });

    setKeywordMappings(updated);
  };

  const downloadResultsExcel = (resultsToDownload = searchResults) => {
    if (resultsToDownload.length === 0) return;
    exportResultsToExcel(resultsToDownload, fileUrls, 'Search_Results_Report.xlsx');
  };

  const downloadResultsTxt = (resultsToDownload = searchResults) => {
    if (resultsToDownload.length === 0) return;
    exportResultsToTxt(resultsToDownload, fileUrls, 'results.txt');
  };

  // Start search algorithm
  const startKeywordSearch = async () => {
    if (pdfFiles.length === 0) return;
    
    // Robust normalization function for space, hyphen, underscore, slash, and comma-vs-dot insensitive matching
    const normalizeForSearch = (str: string): string => {
      return str
        .toLowerCase()
        .replace(/[\s\-_/\\]/g, '') // Remove spaces, hyphens, underscores, slashes, and backslashes
        .replace(/,/g, '.');       // Normalize commas to dots for decimal matching
    };

    // Filter files to only process those with mapped keywords
    const filesToSearch = pdfFiles.filter(file => {
      const originalUrl = fileUrls[file.name];
      let keywords = keywordMappings[file.name] || [];
      if (originalUrl && keywordMappings[originalUrl]) {
        const merged = [...keywords];
        keywordMappings[originalUrl].forEach(kw => {
          if (!merged.includes(kw)) {
            merged.push(kw);
          }
        });
        keywords = merged;
      }
      return keywords.length > 0;
    });

    if (filesToSearch.length === 0) {
      setProgress({
        total: 0,
        current: 0,
        statusText: 'لم يتم البدء: لا توجد ملفات تحتوي على كلمات دلالية مبرمجة حالياً (No files have mapped keywords).',
        percentage: 0,
      });
      return;
    }

    setIsSearching(true);
    setIsSearchingPaused(false);
    searchingPausedRef.current = false;
    searchingCancelledRef.current = false;
    setSearchResults([]);
    
    const totalFiles = filesToSearch.length;

    setProgress({
      total: totalFiles,
      current: 0,
      statusText: 'Starting search process...',
      percentage: 0,
    });

    let completedCount = 0;
    const finalMergedResults: SearchResult[] = [];

    // Search with an optimal concurrency limit of 8 to process files concurrently for maximum speed
    const CONCURRENCY_LIMIT = 8;
    let nextIndex = 0;

    const searchWorker = async () => {
      while (nextIndex < filesToSearch.length) {
        // 1. Check for cancel
        if (searchingCancelledRef.current) {
          break;
        }

        // 2. Check for pause (wait loop)
        while (searchingPausedRef.current) {
          if (searchingCancelledRef.current) {
            break;
          }
          await new Promise(r => setTimeout(r, 150));
        }

        // Check cancel again in case it was cancelled during pause
        if (searchingCancelledRef.current) {
          break;
        }

        const fileIdx = nextIndex++;
        if (fileIdx >= filesToSearch.length) break;
        const file = filesToSearch[fileIdx];

        const originalUrl = fileUrls[file.name];
        let keywords = keywordMappings[file.name] || [];
        if (originalUrl && keywordMappings[originalUrl]) {
          const merged = [...keywords];
          keywordMappings[originalUrl].forEach(kw => {
            if (!merged.includes(kw)) {
              merged.push(kw);
            }
          });
          keywords = merged;
        }
        const fileResults: SearchResult[] = [];

        // Scenario: No keywords mapped for this uploaded PDF file (Safety check, should be filtered already)
        if (keywords.length === 0) {
          // Skip file with no keywords mapped
        } else {
          // Extract text pages from PDF
          // Retrieve blob on-demand from IndexedDB to maintain near-zero RAM footprint
          let fileBlob: Blob | File | null = file.size > 0 ? file : await getPDF(file.name);
          if (!fileBlob) {
            fileBlob = file;
          }
          const pages = await extractTextFromPDF(fileBlob);

          // Scenario: Failed to load/parse the PDF file
          if (pages === null) {
            keywords.forEach((kw) => {
              fileResults.push({
                id: `${file.name}-${kw}-loaderror-${Date.now()}-${Math.random()}`,
                filename: file.name,
                keyword: kw,
                status: 'LOAD ERROR',
                context: '-',
              });
            });
          } else {
            // Process and search mapped keywords in the pages
            keywords.forEach((keyword) => {
              let isFound = false;

              if (isExactMatch) {
                const lowerKeyword = keyword.toLowerCase();
                for (const page of pages) {
                  const lowerPageText = page.text.toLowerCase();
                  if (lowerPageText.includes(lowerKeyword)) {
                    isFound = true;
                    
                    const lines = page.text.split(/\r?\n/);
                    let foundInLines = false;

                    lines.forEach((line) => {
                       if (line.toLowerCase().includes(lowerKeyword)) {
                          foundInLines = true;
                          fileResults.push({
                            id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
                            filename: file.name,
                            keyword: keyword,
                            status: 'FOUND',
                            context: line.trim(),
                            pageNumber: page.pageNumber,
                          });
                       }
                    });
                    
                    if (!foundInLines) {
                      const origIndex = lowerPageText.indexOf(lowerKeyword);
                      const start = Math.max(0, origIndex > -1 ? origIndex - 50 : 0);
                      const matchedContext = '...' + page.text.substring(start, start + 150) + '...';
                      fileResults.push({
                          id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
                          filename: file.name,
                          keyword: keyword,
                          status: 'FOUND',
                          context: matchedContext,
                          pageNumber: page.pageNumber,
                      });
                    }
                  }
                }
              } else {
                // Normalize keyword for robust matching
                const cleanKeyword = normalizeForSearch(keyword);

                for (const page of pages) {
                  // Normalize page text
                  const cleanPageText = normalizeForSearch(page.text);

                  if (cleanPageText.includes(cleanKeyword)) {
                    isFound = true;
                    
                    // Find all specific lines that contain the keyword in this page
                    const lines = page.text.split(/\r?\n/);
                    let foundInLines = false;

                    lines.forEach((line) => {
                       if (normalizeForSearch(line).includes(cleanKeyword)) {
                          foundInLines = true;
                          fileResults.push({
                            id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
                            filename: file.name,
                            keyword: keyword,
                            status: 'FOUND',
                            context: line.trim(),
                            pageNumber: page.pageNumber,
                          });
                       }
                    });
                    
                    // If the keyword spans across lines, and wasn't found in a single line:
                    if (!foundInLines) {
                      let matchedContext = '-';
                      const firstPart = keyword.split(/[\s\-_/\\]/)[0] || keyword;
                      const origIndex = page.text.toLowerCase().indexOf(firstPart.toLowerCase());
                      const start = Math.max(0, origIndex > -1 ? origIndex - 50 : 0);
                      matchedContext = '...' + page.text.substring(start, start + 150) + '...';
                      fileResults.push({
                          id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
                          filename: file.name,
                          keyword: keyword,
                          status: 'FOUND',
                          context: matchedContext,
                          pageNumber: page.pageNumber,
                      });
                    }
                  }
                }
              }

              if (!isFound) {
                fileResults.push({
                  id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
                  filename: file.name,
                  keyword: keyword,
                  status: 'NOT FOUND',
                  context: '-',
                });
              }
            });
          }
        }

        // Post-iteration check in case cancelled during parsing
        if (searchingCancelledRef.current) {
          break;
        }

        completedCount++;
        setProgress({
          total: totalFiles,
          current: completedCount,
          statusText: `Processed: ${file.name} (${completedCount}/${totalFiles})`,
          percentage: Math.round((completedCount / totalFiles) * 100),
        });

        // Append search results incrementally to the state (will be debounced and saved in the background useEffect)
        setSearchResults(prev => [...prev, ...fileResults]);

        finalMergedResults.push(...fileResults);

        // Yield to the main thread with a 0ms micro-sleep to allow responsive UI renders without throttling the search speed
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    };

    const searchWorkers = Array.from({ length: Math.min(CONCURRENCY_LIMIT, filesToSearch.length) }, searchWorker);
    await Promise.all(searchWorkers);
    
    setIsSearching(false);
    setIsSearchingPaused(false);

    if (searchingCancelledRef.current) {
      setProgress(prev => ({
        ...prev,
        statusText: 'تم إلغاء عملية تحليل المستندات (Analysis Cancelled)',
      }));
      return;
    }

    // Automatically trigger Excel results download when search completes (preserves keywords and leading zeros strictly as Text)
    if (finalMergedResults.length > 0) {
      downloadResultsExcel(finalMergedResults);
    }

    // Save search history
    if (finalMergedResults.length > 0) {
      const uniqueKeywordsSet = new Set<string>();
      const uniqueFilenamesSet = new Set<string>();
      let foundMatchesCount = 0;

      finalMergedResults.forEach(r => {
        if (r.keyword && r.keyword !== '-') {
          uniqueKeywordsSet.add(r.keyword);
        }
        uniqueFilenamesSet.add(r.filename);
        if (r.status === 'FOUND') {
          foundMatchesCount++;
        }
      });

      const newSession: SearchSession = {
        id: `session-${Date.now()}`,
        date: new Date().toLocaleString(),
        filenames: Array.from(uniqueFilenamesSet),
        keywords: Array.from(uniqueKeywordsSet),
        matchCount: foundMatchesCount,
      };

      setHistory(prev => {
        const updated = [newSession, ...prev].slice(0, 15); // Maintain max 15 runs in history logs
        localStorage.setItem('pdf_scraper_history', JSON.stringify(updated));
        return updated;
      });
    }
  };

  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem('pdf_scraper_history');
  };

  const resetSearch = () => {
    setSearchResults([]);
    setProgress({
      total: 0,
      current: 0,
      statusText: '',
      percentage: 0,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 flex flex-col justify-between py-8 px-4 sm:px-6 lg:px-8 font-sans selection:bg-purple-100 selection:text-[#7c3aed] relative overflow-x-hidden transition-colors duration-300">
      
      {/* Decorative subtle ambient background glows */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[10%] left-[5%] w-[400px] h-[400px] rounded-full bg-blue-100/40 dark:bg-blue-900/10 blur-[120px] animate-pulse-slow"></div>
        <div className="absolute top-[50%] right-[5%] w-[400px] h-[400px] rounded-full bg-purple-100/40 dark:bg-purple-900/10 blur-[120px] animate-pulse-slow"></div>
      </div>

      <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col gap-6 z-10">
        
        {/* Header Block */}
        <header className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-gradient-to-tr from-[#8b5cf6] to-[#3b82f6] rounded-2xl shadow-md border border-white dark:border-slate-800">
              <FileSearch className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                PDF Keyword Search
              </h1>
              <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-semibold">
                Professional Document Intelligence & Analysis Utility
              </p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center justify-center md:justify-end gap-3 w-full md:w-auto">
            {/* Theme Toggle Button */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="flex items-center justify-center p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer shadow-sm"
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkMode ? (
                <Sun className="w-4 h-4 text-amber-500 fill-amber-500/20" />
              ) : (
                <Moon className="w-4 h-4 text-purple-600 fill-purple-600/10" />
              )}
            </button>

            {/* Stealth Mode Header Toggle */}
            <button
              onClick={() => {
                const newVal = !isStealth;
                setIsStealth(newVal);
                localStorage.setItem('pdf_scraper_stealth_mode', String(newVal));
              }}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide border transition-all cursor-pointer shadow-sm ${
                isStealth 
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/50' 
                  : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/40 hover:bg-rose-100 dark:hover:bg-rose-950/50'
              }`}
              title={isStealth ? 'Stealth Mode (got-scraping) is currently enabled' : 'Stealth Mode is currently disabled (Direct connection)'}
            >
              {isStealth ? (
                <>
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400 fill-emerald-100/20" />
                  <span>Stealth Mode: ON 🛡️</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>Stealth Mode: OFF ⚠️</span>
                </>
              )}
            </button>

            <div className="text-[10px] sm:text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2.5 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Local sandbox processing</span>
            </div>
          </div>
        </header>

        {/* Configuration grid: Keywords & PDFs */}
        <main className="flex flex-col gap-6">
          
          {/* Step 1: Keywords Management */}
          <section className="glass-panel rounded-3xl p-6 shadow-sm relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/[0.01] rounded-full blur-3xl pointer-events-none"></div>
            <KeywordManager 
              mappings={keywordMappings}
              onMappingsChange={handleMappingsChange}
              pdfFiles={pdfFiles}
              fileUrls={fileUrls}
              onIngestRemoteUrls={downloadRemotePDFs}
            />
          </section>

          {/* Step 2: PDF Ingestion */}
          <RemotePDFLoader
            uploadedFiles={pdfFiles}
            keywordMappings={keywordMappings}
            onFilesChange={handleFilesChange}
            isStealth={isStealth}
            activeDownloads={activeDownloads}
            isDownloading={isDownloading}
            onDownloadRemotePDFs={downloadRemotePDFs}
            downloadMode={downloadMode}
            onDownloadModeChange={setDownloadMode}
            downloadConcurrency={downloadConcurrency}
            onDownloadConcurrencyChange={setDownloadConcurrency}
          />

          {/* Step 2.1: PDF Upload Files */}
          <section className="glass-panel rounded-3xl p-6 shadow-sm relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/[0.01] rounded-full blur-3xl pointer-events-none"></div>
            <PDFFileUploader
              uploadedFiles={pdfFiles}
              keywordMappings={keywordMappings}
              onFilesChange={handleFilesChange}
              activeDownloads={activeDownloads}
              onRemoveDownload={removeDownload}
              onRetryDownload={retryDownload}
              onRetryAllFailed={retryAllFailed}
              onClearAllFiles={clearAllFilesAndDownloads}
              isDownloadsPaused={isDownloadsPaused}
              onPauseDownloads={pauseDownloads}
              onResumeDownloads={resumeDownloads}
              onCancelDownloads={cancelDownloads}
              fileUrls={fileUrls}
              downloadConcurrency={downloadConcurrency}
            />
          </section>

          {/* Core action bar for launching the search */}
          <div className="flex flex-col sm:flex-row items-center gap-4 justify-between glass-panel-deep border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-purple-50 dark:bg-purple-950/20 rounded-xl text-[#8b5cf6] border border-purple-100 dark:border-purple-900/40">
                <Cpu className="w-5 h-5 text-[#8b5cf6]" />
              </div>
              <div className="text-left">
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Processing Panel</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-semibold">
                  {pdfFiles.length === 0 
                    ? "Upload PDF files to enable searching"
                    : `Ready to search ${Object.keys(keywordMappings).length} mapped keyword sets in ${pdfFiles.length} files.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 rounded-xl shadow-sm">
                <input
                  type="checkbox"
                  checked={isExactMatch}
                  onChange={(e) => setIsExactMatch(e.target.checked)}
                  className="w-4 h-4 text-[#8b5cf6] focus:ring-[#8b5cf6] rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <span>بحث مطابق تماماً (Exact Match)</span>
              </label>

              {searchResults.length > 0 && (
                <button
                  onClick={resetSearch}
                  className="text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 py-3 px-5 rounded-xl font-bold text-sm transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset App</span>
                </button>
              )}

              <button
                onClick={startKeywordSearch}
                disabled={
                  pdfFiles.length === 0 || 
                  isSearching || 
                  isDownloading || 
                  activeDownloads.some(dl => dl.status === 'pending' || dl.status === 'downloading')
                }
                className="flex-1 sm:flex-initial bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white font-bold text-sm py-3 px-7 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-98 cursor-pointer"
              >
                {isSearching ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Processing PDFs...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 text-white/90 fill-white/10" />
                    <span>Start Analysis</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Search Progress details */}
          {(isSearching || progress.percentage > 0) && (() => {
            const isProcessedText = progress.statusText.startsWith("Processed:");
            let displayMainStatus = progress.statusText;
            let displaySubStatus = "";
            if (isProcessedText) {
              displayMainStatus = "جاري تحليل ومسح المستندات... (Analyzing documents...)";
              displaySubStatus = progress.statusText;
            }

            return (
              <div className="glass-panel-deep border border-slate-200 dark:border-slate-800 p-5 rounded-2xl flex flex-col gap-3.5 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm">
                  <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-2 flex-1 min-w-0">
                    {progress.percentage === 100 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping flex-shrink-0"></span>
                    )}
                    <span className="truncate">{displayMainStatus}</span>
                    <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-100 dark:border-blue-900/30 text-[10px] font-bold rounded-md font-mono flex-shrink-0">
                      8x Parallel
                    </span>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-auto flex-shrink-0">
                    {searchResults.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => downloadResultsExcel()}
                          className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-xs font-bold transition-all hover:bg-emerald-100 dark:hover:bg-emerald-950/50 flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                          title="تحميل نتائج التحليل في ملف إكسيل (.xlsx) يحافظ على الأصفار والنصوص كـ Text"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>تحميل Excel (.xlsx)</span>
                        </button>
                        <button
                          onClick={() => downloadResultsTxt()}
                          className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40 rounded-xl text-xs font-bold transition-all hover:bg-blue-100 dark:hover:bg-blue-950/50 flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                          title="تحميل نتائج التحليل في ملف نصي (.txt)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>تحميل TXT</span>
                        </button>
                      </div>
                    )}
                    {isSearching && (
                      <>
                        {isSearchingPaused ? (
                          <button
                            onClick={resumeSearch}
                            className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-xs font-bold transition-all hover:bg-emerald-100 dark:hover:bg-emerald-950/50 flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                          >
                            <Play className="w-3.5 h-3.5 fill-emerald-700/10" />
                            <span>استئناف (Resume)</span>
                          </button>
                        ) : (
                          <button
                            onClick={pauseSearch}
                            className="px-3 py-1.5 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40 rounded-xl text-xs font-bold transition-all hover:bg-amber-100 dark:hover:bg-amber-950/50 flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            <span>إيقاف مؤقت (Pause)</span>
                          </button>
                        )}
                        
                        <button
                          onClick={cancelSearch}
                          className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40 rounded-xl text-xs font-bold transition-all hover:bg-rose-100 dark:hover:bg-rose-950/50 flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>إلغاء التحليل (Cancel)</span>
                        </button>
                      </>
                    )}
                    <span className="font-mono text-purple-600 dark:text-purple-400 font-bold bg-purple-50 dark:bg-purple-950/40 px-2.5 py-1 rounded-lg border border-purple-100 dark:border-purple-900/30 shadow-sm flex-shrink-0">{progress.percentage}%</span>
                  </div>
                </div>

                {displaySubStatus && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono border-t border-slate-100 dark:border-slate-800/40 pt-2 mt-1 truncate block w-full text-left" title={displaySubStatus}>
                    {displaySubStatus}
                  </div>
                )}

                <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-2.5 overflow-hidden border border-slate-200 dark:border-slate-800">
                  <div
                    className="bg-gradient-to-r from-blue-500 to-purple-600 h-2.5 rounded-full transition-all duration-300"
                    style={{ width: `${progress.percentage}%` }}
                  ></div>
                </div>
              </div>
            );
          })()}

          {/* Step 3: Search Results Visualizer */}
          {searchResults.length > 0 && (
            <section className="glass-panel rounded-3xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-purple-50 dark:bg-purple-950/20 rounded-xl text-[#7c3aed] border border-purple-100 dark:border-purple-900/40">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <h2 className="text-lg font-bold font-display text-slate-800 dark:text-slate-200">
                      3. Keyword Search Results
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-semibold">
                      Find and filter search matches and download analytical reports.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Show/Hide Toggle Button */}
                  <button
                    onClick={() => setShowResultsTable(!showResultsTable)}
                    className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                    title={showResultsTable ? "إخفاء جدول النتائج لتقليل الضغط وتسريع المعالجة" : "إظهار جدول النتائج المعروضة"}
                  >
                    {showResultsTable ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                        <span>إخفاء النتائج لتسريع التحليل (Hide Results to Speed Up)</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[#7c3aed]" />
                        <span>إظهار جدول النتائج (Show Results Table)</span>
                      </>
                    )}
                  </button>

                  {/* Direct download buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => downloadResultsExcel()}
                      className="px-3.5 py-2 bg-[#107c41] hover:bg-[#0f6b38] text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                      title="تحميل التقرير كملف إكسيل حقيقي (.xlsx) يحافظ على الأصفار والنصوص بالكامل كـ Text"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>تحميل تقرير Excel (.xlsx)</span>
                    </button>

                    <button
                      onClick={() => downloadResultsTxt()}
                      className="px-3 py-2 bg-[#7c3aed] hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm hover:scale-102"
                      title="تحميل نتائج التحليل في ملف نصي مجدول (.txt)"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحميل TXT (.txt)</span>
                    </button>
                  </div>
                </div>
              </div>
              
              {showResultsTable ? (
                <SearchResultsTable
                  results={searchResults}
                  onDownload={downloadResultsTxt}
                  onDownloadExcel={downloadResultsExcel}
                  fileUrls={fileUrls}
                />
              ) : (
                <div className="bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
                  <EyeOff className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-600 mb-3" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-300">تم إخفاء جدول النتائج مؤقتاً لتسريع العملية</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                    الجدول مخفي الآن لتقليل استهلاك موارد المعالج والذاكرة بالمتصفح، مما يعزز سرعة تحليل الملفات إلى أقصى حد ممكن دون أي تجمد. يمكنك إعادة إظهار الجدول أو تحميل التقرير الكامل في أي وقت.
                  </p>
                  <button
                    onClick={() => setShowResultsTable(true)}
                    className="mt-4 px-4 py-2 bg-purple-50 dark:bg-purple-950/20 text-[#7c3aed] dark:text-purple-400 border border-purple-100 dark:border-purple-900/40 rounded-xl text-xs font-bold transition-all hover:bg-purple-100 dark:hover:bg-purple-950/40 inline-flex items-center gap-1.5 cursor-pointer hover:scale-102"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>إظهار جدول النتائج الآن</span>
                  </button>
                </div>
              )}
            </section>
          )}

        </main>
      </div>

      {/* Developer credit footer requested strictly by the user */}
      <footer className="mt-12 text-center border-t border-slate-200 dark:border-slate-800 pt-6">
        <p className="text-xs font-mono tracking-wide text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 py-2 px-4 rounded-full inline-block border border-slate-200 dark:border-slate-800">
          by ENG Ahmed Bahgat &bull; Version 2.4.1
        </p>
        <UpdateNotifier />
      </footer>
    </div>
  );
}

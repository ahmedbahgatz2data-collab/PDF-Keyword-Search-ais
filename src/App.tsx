import React, { useState, useEffect } from 'react';
import { SearchResult, KeywordMapping, SearchProgress, SearchSession, ActiveDownload } from './types';
import { extractTextFromPDF } from './utils/pdfParser';
import KeywordManager from './components/KeywordManager';
import PDFFileUploader from './components/PDFFileUploader';
import RemotePDFLoader from './components/RemotePDFLoader';
import SearchResultsTable from './components/SearchResultsTable';
import { Play, RotateCcw, FileSearch, Search, Cpu, Sparkles, CheckCircle2, Shield, ShieldAlert, Sun, Moon } from 'lucide-react';
import { motion } from 'motion/react';

export default function App() {
  // Application State
  const [keywordMappings, setKeywordMappings] = useState<KeywordMapping>(() => {
    const saved = localStorage.getItem('pdf_scraper_keyword_mappings');
    return saved ? JSON.parse(saved) : {};
  });
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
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

  const [progress, setProgress] = useState<SearchProgress>({
    total: 0,
    current: 0,
    statusText: '',
    percentage: 0,
  });

  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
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

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const downloadRemotePDFs = async (urls: string[]) => {
    if (urls.length === 0) return [];

    // Filter valid URLs
    const urlsToProcess = urls.map(u => u.trim()).filter(u => u.length > 3);
    if (urlsToProcess.length === 0) return [];

    setIsDownloading(true);

    // Initialize in active downloads state
    const newDownloads: ActiveDownload[] = urlsToProcess.map(url => {
      let formattedUrl = url;
      if (!/^https?:\/\//i.test(formattedUrl)) {
        formattedUrl = `https://${formattedUrl}`;
      }
      return {
        id: `download-${Date.now()}-${Math.random()}`,
        url: formattedUrl,
        name: formattedUrl,
        status: 'pending',
        progress: 0,
      };
    });


    setActiveDownloads(prev => [...prev, ...newDownloads]);
    let successCount = 0;
    let failCount = 0;

    const downloadPromises = newDownloads.map(async (dl, index) => {

      // Set status to downloading
      setActiveDownloads(prev =>
        prev.map(item =>
          item.id === dl.id ? { ...item, status: 'downloading', progress: 10 } : item
        )
      );

      // Simulate a progressive progress bar while fetching
      let currentProgress = 10;
      const progressInterval = setInterval(() => {
        if (currentProgress < 90) {
          currentProgress += Math.floor(Math.random() * 8) + 4;
          if (currentProgress > 90) currentProgress = 90;
          setActiveDownloads(prev =>
            prev.map(item =>
              item.id === dl.id && item.status === 'downloading'
                ? { ...item, progress: currentProgress }
                : item
            )
          );
        }
      }, 400);

      try {
        const response = await fetch('/api/fetch-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            url: dl.url,
            stealth: isStealth
          })
        });

        const data = await response.json();

        clearInterval(progressInterval);

        if (data.logs && Array.isArray(data.logs)) {
        }

        if (!response.ok || !data.success) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }


        // Convert base64 back to Blob
        const binaryString = window.atob(data.pdfBase64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let idx = 0; idx < len; idx++) {
          bytes[idx] = binaryString.charCodeAt(idx);
        }
        
        const pdfBlob = new Blob([bytes], { type: 'application/pdf' });
        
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
            return file as File;
          }
        };

        const resolvedName = data.filename || dl.url;
        const pdfFile = createPdfFile(pdfBlob, resolvedName);

        // Track Name-to-URL associations
        setFileUrls(prev => {
          const updated = { ...prev, [resolvedName]: dl.url };
          localStorage.setItem('pdf_scraper_file_urls', JSON.stringify(updated));
          return updated;
        });

        // Update active downloads status to completed
        setActiveDownloads(prev =>
          prev.map(item =>
            item.id === dl.id ? { ...item, status: 'completed', progress: 100, name: resolvedName, size: data.size } : item
          )
        );

        // Append to pdfFiles
        setPdfFiles(prev => {
          if (prev.some(f => f.name === pdfFile.name)) return prev;
          return [...prev, pdfFile];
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
          }
          return updated;
        });

        successCount++;

        return { success: true, url: dl.url, file: pdfFile };

      } catch (err: any) {
        clearInterval(progressInterval);
        const errMsg = err.message || 'Error downloading file';
        
        setActiveDownloads(prev =>
          prev.map(item =>
            item.id === dl.id ? { ...item, status: 'failed', error: errMsg } : item
          )
        );

        failCount++;

        return { success: false, url: dl.url, error: errMsg };
      }
    });

    const results = await Promise.all(downloadPromises);
    
    setIsDownloading(false);
    return results;
  };

  const removeDownload = (id: string) => {
    setActiveDownloads(prev => prev.filter(item => item.id !== id));
  };

  const retryDownload = async (id: string) => {
    const dl = activeDownloads.find(item => item.id === id);
    if (!dl) return;

    setActiveDownloads(prev =>
      prev.map(item =>
        item.id === id ? { ...item, status: 'downloading', progress: 10, error: undefined } : item
      )
    );

    setIsDownloading(true);

    let currentProgress = 10;
    const progressInterval = setInterval(() => {
      if (currentProgress < 90) {
        currentProgress += Math.floor(Math.random() * 8) + 4;
        if (currentProgress > 90) currentProgress = 90;
        setActiveDownloads(prev =>
          prev.map(item =>
            item.id === id && item.status === 'downloading'
              ? { ...item, progress: currentProgress }
              : item
          )
        );
      }
    }, 400);

    try {
      const response = await fetch('/api/fetch-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          url: dl.url,
          stealth: isStealth
        })
      });

      const data = await response.json();
      clearInterval(progressInterval);

      if (!response.ok || !data.success) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      const binaryString = window.atob(data.pdfBase64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let idx = 0; idx < len; idx++) {
        bytes[idx] = binaryString.charCodeAt(idx);
      }
      
      const pdfBlob = new Blob([bytes], { type: 'application/pdf' });
      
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
          return file as File;
        }
      };

      const resolvedName = data.filename || dl.url;
      const pdfFile = createPdfFile(pdfBlob, resolvedName);

      setFileUrls(prev => {
        const updated = { ...prev, [resolvedName]: dl.url };
        localStorage.setItem('pdf_scraper_file_urls', JSON.stringify(updated));
        return updated;
      });

      setActiveDownloads(prev =>
        prev.map(item =>
          item.id === id ? { ...item, status: 'completed', progress: 100, name: resolvedName, size: data.size } : item
        )
      );

      setPdfFiles(prev => {
        if (prev.some(f => f.name === pdfFile.name)) return prev;
        return [...prev, pdfFile];
      });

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
        }
        return updated;
      });

    } catch (err: any) {
      clearInterval(progressInterval);
      const errMsg = err.message || 'Error downloading file';
      
      setActiveDownloads(prev =>
        prev.map(item =>
          item.id === id ? { ...item, status: 'failed', error: errMsg } : item
        )
      );
    } finally {
      setActiveDownloads(prev => {
        const hasActive = prev.some(item => item.id !== id && (item.status === 'downloading' || item.status === 'pending'));
        if (!hasActive) {
          setIsDownloading(false);
        }
        return prev;
      });
    }
  };

  const retryAllFailed = async () => {
    const failed = activeDownloads.filter(d => d.status === 'failed');
    if (failed.length === 0) return;

    setIsDownloading(true);
    await Promise.all(failed.map(dl => retryDownload(dl.id)));
  };

  // Automatically persist keywordMappings whenever they change
  useEffect(() => {
    localStorage.setItem('pdf_scraper_keyword_mappings', JSON.stringify(keywordMappings));
  }, [keywordMappings]);

  const downloadResultsTxt = (resultsToDownload = searchResults) => {
    if (resultsToDownload.length === 0) return;

    let txtContent = `File Name\tOriginal URL\tKeyword\tStatus\tPage Number\tMatched Context\n`;

    resultsToDownload.forEach((r) => {
      const originalUrl = fileUrls[r.filename] || '';
      const safeContext = r.context ? r.context.replace(/\r?\n/g, ' ').replace(/\t/g, ' ').trim() : '-';
      txtContent += `${r.filename}\t${originalUrl}\t${r.keyword}\t${r.status}\t${r.pageNumber || '-'}\t${safeContext}\n`;
    });

    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'results.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  // Start search algorithm
  const startKeywordSearch = async () => {
    if (pdfFiles.length === 0) return;
    
    setIsSearching(true);
    setSearchResults([]);
    
    const totalFiles = pdfFiles.length;

    setProgress({
      total: totalFiles,
      current: 0,
      statusText: 'Starting parallel search process...',
      percentage: 0,
    });

    let completedCount = 0;

    const searchPromises = pdfFiles.map(async (file) => {
      const keywords = keywordMappings[file.name];
      const fileResults: SearchResult[] = [];

      // Scenario: No keywords mapped for this uploaded PDF file
      if (!keywords || keywords.length === 0) {
        fileResults.push({
          id: `${file.name}-nokeyword-${Date.now()}-${Math.random()}`,
          filename: file.name,
          keyword: '-',
          status: 'NO KEYWORD',
          context: '-',
        });
      } else {
        // Extract text pages from PDF
        const pages = await extractTextFromPDF(file);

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

            // Normalize keyword for robust space-insensitive & case-insensitive matching
            const cleanKeyword = keyword.toLowerCase().replace(/\s/g, '');

            for (const page of pages) {
              // Normalize page text to match original HTML logic
              const cleanPageText = page.text.toLowerCase().replace(/\s/g, '');

              if (cleanPageText.includes(cleanKeyword)) {
                isFound = true;
                
                // Find all specific lines that contain the keyword in this page
                const lines = page.text.split(/\r?\n/);
                let foundInLines = false;

                lines.forEach((line) => {
                   if (line.toLowerCase().replace(/\s/g, '').includes(cleanKeyword)) {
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
                  const origIndex = page.text.toLowerCase().indexOf(keyword.toLowerCase().split(' ')[0]);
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

      completedCount++;
      setProgress({
        total: totalFiles,
        current: completedCount,
        statusText: `Processed: ${file.name} (${completedCount}/${totalFiles})`,
        percentage: Math.round((completedCount / totalFiles) * 100),
      });

      return fileResults;
    });

    const flatResultsArray = await Promise.all(searchPromises);
    const finalMergedResults = flatResultsArray.flat();
    
    setSearchResults(finalMergedResults);
    setIsSearching(false);

    // Automatically trigger results download when search completes
    if (finalMergedResults.length > 0) {
      downloadResultsTxt(finalMergedResults);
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
              onMappingsChange={setKeywordMappings}
              pdfFiles={pdfFiles}
              onIngestRemoteUrls={downloadRemotePDFs}
            />
          </section>

          {/* Step 2: PDF Ingestion */}
          <RemotePDFLoader
            uploadedFiles={pdfFiles}
            keywordMappings={keywordMappings}
            onFilesChange={setPdfFiles}
            isStealth={isStealth}
            activeDownloads={activeDownloads}
            isDownloading={isDownloading}
            onDownloadRemotePDFs={downloadRemotePDFs}
          />

          {/* Step 2.1: PDF Upload Files */}
          <section className="glass-panel rounded-3xl p-6 shadow-sm relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/[0.01] rounded-full blur-3xl pointer-events-none"></div>
            <PDFFileUploader
              uploadedFiles={pdfFiles}
              keywordMappings={keywordMappings}
              onFilesChange={setPdfFiles}
              activeDownloads={activeDownloads}
              onRemoveDownload={removeDownload}
              onRetryDownload={retryDownload}
              onRetryAllFailed={retryAllFailed}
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

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              {searchResults.length > 0 && (
                <button
                  onClick={resetSearch}
                  className="flex-1 sm:flex-initial text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 py-3 px-5 rounded-xl font-bold text-sm transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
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
          {(isSearching || progress.percentage > 0) && (
            <div className="glass-panel-deep border border-slate-200 dark:border-slate-800 p-5 rounded-2xl flex flex-col gap-3 shadow-sm">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-2">
                  {progress.percentage === 100 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
                  )}
                  <span>{progress.statusText}</span>
                </span>
                <span className="font-mono text-purple-600 dark:text-purple-400 font-bold">{progress.percentage}%</span>
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-2.5 overflow-hidden border border-slate-200 dark:border-slate-800">
                <div
                  className="bg-gradient-to-r from-blue-500 to-purple-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${progress.percentage}%` }}
                ></div>
              </div>
            </div>
          )}

          {/* Step 3: Search Results Visualizer */}
          {searchResults.length > 0 && (
            <section className="glass-panel rounded-3xl p-6 shadow-sm">
              <div className="flex items-center gap-2.5 mb-5 border-b border-slate-200 dark:border-slate-800 pb-4">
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
              
              <SearchResultsTable
                results={searchResults}
                onDownload={downloadResultsTxt}
                fileUrls={fileUrls}
              />
            </section>
          )}

        </main>
      </div>

      {/* Developer credit footer requested strictly by the user */}
      <footer className="mt-12 text-center border-t border-slate-200 dark:border-slate-800 pt-6">
        <p className="text-xs font-mono tracking-wide text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 py-2 px-4 rounded-full inline-block border border-slate-200 dark:border-slate-800">
          by ENG Ahmed Bahgat &bull; Version 2.4.1
        </p>
      </footer>
    </div>
  );
}

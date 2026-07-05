import React, { useState, useEffect } from 'react';
import { SearchResult, KeywordMapping, SearchProgress, SearchSession } from './types';
import { extractTextFromPDF } from './utils/pdfParser';
import KeywordManager from './components/KeywordManager';
import PDFFileUploader from './components/PDFFileUploader';
import RemotePDFLoader from './components/RemotePDFLoader';
import SearchResultsTable from './components/SearchResultsTable';
import RecentSearches from './components/RecentSearches';
import { Play, RotateCcw, FileSearch, Search, Cpu, Sparkles, CheckCircle2, Shield, ShieldAlert } from 'lucide-react';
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

  const [progress, setProgress] = useState<SearchProgress>({
    total: 0,
    current: 0,
    statusText: '',
    percentage: 0,
  });

  // Automatically persist keywordMappings whenever they change
  useEffect(() => {
    localStorage.setItem('pdf_scraper_keyword_mappings', JSON.stringify(keywordMappings));
  }, [keywordMappings]);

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
            let matchedPageNumber: number | undefined;
            let matchedContext = '-';

            // Normalize keyword for robust space-insensitive & case-insensitive matching
            const cleanKeyword = keyword.toLowerCase().replace(/\s/g, '');

            for (const page of pages) {
              // Normalize page text to match original HTML logic
              const cleanPageText = page.text.toLowerCase().replace(/\s/g, '');

              if (cleanPageText.includes(cleanKeyword)) {
                isFound = true;
                matchedPageNumber = page.pageNumber;
                matchedContext = page.text; // Store original context text for display highlighting
                break; // Stop searching other pages once keyword is found
              }
            }

            fileResults.push({
              id: `${file.name}-${keyword}-${Date.now()}-${Math.random()}`,
              filename: file.name,
              keyword: keyword,
              status: isFound ? 'FOUND' : 'NOT FOUND',
              context: matchedContext,
              pageNumber: matchedPageNumber,
            });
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

    const resultsArray = await Promise.all(searchPromises);
    const resultsList = resultsArray.flat();

    // Finalize search results
    setSearchResults(resultsList);
    setProgress({
      total: totalFiles,
      current: totalFiles,
      statusText: 'Search Completed successfully!',
      percentage: 100,
    });
    setIsSearching(false);

    // Save session to history (up to last 5 sessions)
    const newSession: SearchSession = {
      id: `session-${Date.now()}`,
      date: new Date().toLocaleString('ar-EG', { hour12: true }),
      filenames: pdfFiles.map(f => f.name),
      keywords: Array.from(new Set(Object.values(keywordMappings).flat() as string[])),
      matchCount: resultsList.filter(r => r.status === 'FOUND').length,
    };
    
    setHistory(prevHistory => {
      const updated = [newSession, ...prevHistory].slice(0, 5);
      localStorage.setItem('pdf_scraper_history', JSON.stringify(updated));
      return updated;
    });

    // Auto-download result after completing
    if (resultsList.length > 0) {
      downloadResultsTxt(resultsList);
    }
  };

  // Reset the process
  const resetSearch = () => {
    setSearchResults([]);
    setPdfFiles([]);
    setProgress({
      total: 0,
      current: 0,
      statusText: '',
      percentage: 0,
    });
    setIsSearching(false);
  };

  // Clear search session history
  const clearHistory = () => {
    localStorage.removeItem('pdf_scraper_history');
    setHistory([]);
  };

  // Download results as a Tab-separated plain text file (matches _0x_d structure)
  const downloadResultsTxt = (customResults?: SearchResult[]) => {
    const resultsToDownload = customResults || searchResults;
    if (resultsToDownload.length === 0) return;

    let outputText = 'Filename\tKeyword\tStatus\tContext\n';
    resultsToDownload.forEach((res) => {
      // Clean context of newlines to avoid breaking text rows in text files
      const singleLineContext = res.context.replace(/\r?\n/g, ' ');
      outputText += `${res.filename}\t${res.keyword}\t${res.status}\t${singleLineContext}\n`;
    });

    const blob = new Blob([outputText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'results.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#0f172a] bg-gradient-to-tr from-[#090d16] via-[#0f172a] to-[#1b1836] text-[#f8fafc] flex flex-col justify-between py-8 px-4 sm:px-6 lg:px-8 font-sans selection:bg-purple-500/30 selection:text-white relative overflow-x-hidden">
      
      {/* Decorative ambient background glows */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[15%] left-[5%] w-[450px] h-[450px] rounded-full bg-[#3b82f6]/8 blur-[130px] animate-pulse-slow"></div>
        <div className="absolute top-[60%] right-[5%] w-[450px] h-[450px] rounded-full bg-[#8b5cf6]/8 blur-[130px] animate-pulse-slow"></div>
      </div>

      <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col gap-6 z-10">
        
        {/* Header Block */}
        <header className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-gradient-to-tr from-[#8b5cf6] to-[#3b82f6] rounded-2xl shadow-xl shadow-purple-500/10 border border-white/10">
              <FileSearch className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold font-display tracking-tight bg-gradient-to-r from-white via-slate-100 to-purple-300 bg-clip-text text-transparent flex items-center gap-2">
                PDF Keyword Search
              </h1>
              <p className="text-slate-400 text-xs sm:text-sm">
                Professional Document Intelligence & Analysis Utility
              </p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center justify-center md:justify-end gap-3 w-full md:w-auto">
            {/* Stealth Mode Header Toggle */}
            <button
              onClick={() => {
                const newVal = !isStealth;
                setIsStealth(newVal);
                localStorage.setItem('pdf_scraper_stealth_mode', String(newVal));
              }}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide border transition-all cursor-pointer ${
                isStealth 
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25 shadow-lg shadow-emerald-500/5' 
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/20 hover:bg-rose-500/20'
              }`}
              title={isStealth ? 'Stealth Mode (got-scraping) is currently enabled' : 'Stealth Mode is currently disabled (Direct connection)'}
            >
              {isStealth ? (
                <>
                  <Shield className="w-4 h-4 text-emerald-400 fill-emerald-400/10 animate-pulse" />
                  <span>Stealth Mode: ON 🛡️</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  <span>Stealth Mode: OFF ⚠️</span>
                </>
              )}
            </button>

            <div className="text-[10px] sm:text-xs font-mono text-slate-400 bg-black/40 px-3.5 py-2.5 rounded-xl border border-white/10 flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Local sandbox processing</span>
            </div>
          </div>
        </header>

        {/* Configuration grid: Keywords & PDFs */}
        <main className="flex flex-col gap-6">
          
          {/* Step 1: Keywords Management */}
          <section className="glass-panel rounded-3xl p-6 shadow-2xl relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/[0.02] rounded-full blur-3xl pointer-events-none"></div>
            <KeywordManager 
              mappings={keywordMappings}
              onMappingsChange={setKeywordMappings}
              pdfFiles={pdfFiles}
            />
          </section>

          {/* Step 2: PDF Ingestion */}
          <RemotePDFLoader
            uploadedFiles={pdfFiles}
            keywordMappings={keywordMappings}
            onFilesChange={setPdfFiles}
            isStealth={isStealth}
          />

          {/* Step 2.1: PDF Upload Files */}
          <section className="glass-panel rounded-3xl p-6 shadow-2xl relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/[0.02] rounded-full blur-3xl pointer-events-none"></div>
            <PDFFileUploader
              uploadedFiles={pdfFiles}
              keywordMappings={keywordMappings}
              onFilesChange={setPdfFiles}
            />
          </section>

          {/* Core action bar for launching the search */}
          <div className="flex flex-col sm:flex-row items-center gap-4 justify-between glass-panel-deep border border-white/10 p-5 rounded-2xl">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-[#8b5cf6]/10 rounded-xl text-purple-400 border border-purple-500/10">
                <Cpu className="w-5 h-5 text-[#8b5cf6]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-200">Processing Panel</p>
                <p className="text-xs text-slate-400 mt-0.5">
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
                  className="flex-1 sm:flex-initial text-slate-300 hover:text-white bg-white/5 border border-white/10 hover:bg-white/10 py-3 px-5 rounded-xl font-semibold text-sm transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset App</span>
                </button>
              )}

              <button
                onClick={startKeywordSearch}
                disabled={pdfFiles.length === 0 || isSearching}
                className="flex-1 sm:flex-initial bg-gradient-to-r from-[#10b981] to-[#059669] hover:from-[#34d399] hover:to-[#10b981] disabled:from-slate-800 disabled:to-slate-800 text-white font-semibold text-sm py-3 px-7 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/10 active:scale-98 cursor-pointer border border-white/10"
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
                    <Play className="w-4 h-4 text-emerald-200" />
                    <span>Start Analysis</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Search Progress details */}
          {(isSearching || progress.percentage > 0) && (
            <div className="glass-panel-deep border border-white/10 p-5 rounded-2xl flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-300 font-medium flex items-center gap-2">
                  {progress.percentage === 100 ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#3b82f6] animate-ping"></span>
                  )}
                  <span>{progress.statusText}</span>
                </span>
                <span className="font-mono text-purple-300 font-bold">{progress.percentage}%</span>
              </div>
              <div className="w-full bg-black/40 rounded-full h-2.5 overflow-hidden border border-white/10">
                <div
                  className="bg-gradient-to-r from-[#3b82f6] to-[#8b5cf6] h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${progress.percentage}%` }}
                ></div>
              </div>
            </div>
          )}

          {/* Step 3: Search Results Visualizer */}
          {searchResults.length > 0 && (
            <section className="glass-panel rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center gap-2.5 mb-5 border-b border-white/10 pb-4">
                <div className="p-2 bg-[#8b5cf6]/10 rounded-xl text-purple-300 border border-purple-500/10">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold font-display text-slate-100">
                    3. Keyword Search Results
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Find and filter search matches and download analytical reports.
                  </p>
                </div>
              </div>
              
              <SearchResultsTable
                results={searchResults}
                onDownload={downloadResultsTxt}
              />
            </section>
          )}

          {/* Recent Searches Panel */}
          <RecentSearches
            sessions={history}
            onClearHistory={clearHistory}
          />

        </main>
      </div>

      {/* Developer credit footer requested strictly by the user */}
      <footer className="mt-12 text-center border-t border-white/10 pt-6">
        <p className="text-xs font-mono tracking-wide text-slate-400 bg-white/5 py-2 px-4 rounded-full inline-block border border-white/10">
          by ENG Ahmed Bahgat &bull; Version 2.4.1
        </p>
      </footer>
    </div>
  );
}

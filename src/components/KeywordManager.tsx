import React, { useState, useRef, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { KeywordMapping } from '../types';
import { Upload, FileText, Plus, Trash2, AlertCircle, FileSpreadsheet, ListPlus, CheckCircle, File, Search, ChevronLeft, ChevronRight } from 'lucide-react';

interface KeywordManagerProps {
  mappings: KeywordMapping;
  onMappingsChange: (newMappings: KeywordMapping) => void;
  pdfFiles?: File[];
  fileUrls?: Record<string, string>;
  className?: string;
  onIngestRemoteUrls?: (urls: string[]) => void;
}

export default function KeywordManager({ 
  mappings, 
  onMappingsChange, 
  pdfFiles = [], 
  fileUrls = {},
  className = '',
  onIngestRemoteUrls
}: KeywordManagerProps) {
  const [activeTab, setActiveTab] = useState<'bulk' | 'file' | 'paste' | 'single'>('bulk');
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Manual adding state
  const [manualFile, setManualFile] = useState('');
  const [manualKeyword, setManualKeyword] = useState('');
  const [pasteText, setPasteText] = useState('');
  
  // Duplicate mapping handling option: merge vs reset (all) vs reset_matched
  const [dupHandlingMode, setDupHandlingMode] = useState<'merge' | 'reset' | 'reset_matched'>('reset');
  
  // Bulk mapping state
  const [bulkKeywordsText, setBulkKeywordsText] = useState('');
  const [bulkSelectedFiles, setBulkSelectedFiles] = useState<string[]>([]);
  const [bulkFileSearch, setBulkFileSearch] = useState('');

  // Configured Keywords Search and Pagination State
  const [mappingSearch, setMappingSearch] = useState('');
  const [mappingPage, setMappingPage] = useState(1);
  const mappingPageSize = 25;
  
  // File upload input refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bulkFileInputRef = useRef<HTMLInputElement>(null);

  // Sync selected files with uploaded PDF list
  useEffect(() => {
    if (pdfFiles.length > 0) {
      setBulkSelectedFiles(pdfFiles.map(f => f.name));
    } else {
      setBulkSelectedFiles([]);
    }
  }, [pdfFiles]);

  const processText = (text: string) => {
    try {
      const lines = text.split(/\r?\n/);
      // When dupHandlingMode is 'reset' (Overwrite All), start with empty object to wipe out all previous mappings
      const newMappings: KeywordMapping = dupHandlingMode === 'reset' ? {} : { ...mappings };
      let addedCount = 0;
      const detectedUrls: string[] = [];
      
      // Track which files/URLs we have already cleared in this file import session
      const clearedInSession = new Set<string>();
      
      lines.forEach((rawLine) => {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) return;

        let separator = '\t';
        if (line.includes('|') && !line.includes('\t')) {
          separator = '|';
        } else if (line.includes('\t') && line.includes('|')) {
          const tabIdx = line.indexOf('\t');
          const pipeIdx = line.indexOf('|');
          separator = tabIdx < pipeIdx ? '\t' : '|';
        } else if (!line.includes('\t') && !line.includes('|')) {
          return;
        }

        const parts = line.split(separator);
        if (parts.length >= 2) {
          let fileName = parts[0].trim();
          const keywordsPart = parts.slice(1).join(separator).trim();
          
          if (fileName && keywordsPart) {
            // Normalize www. to https://www. for proper URL handling
            if (/^www\./i.test(fileName)) {
              fileName = `https://${fileName}`;
            }

            // If we are in 'reset_matched' mode, clear old mappings on first encounter within this session
            if (dupHandlingMode === 'reset_matched' && !clearedInSession.has(fileName)) {
              newMappings[fileName] = [];
              clearedInSession.add(fileName);
              // Also clear any already-downloaded local resolved filename linked to this URL
              if (fileUrls) {
                Object.entries(fileUrls).forEach(([resolvedName, originalUrl]) => {
                  if (originalUrl === fileName) {
                    newMappings[resolvedName] = [];
                    clearedInSession.add(resolvedName);
                  }
                });
              }
            }

            if (!newMappings[fileName]) {
              newMappings[fileName] = [];
            }

            const keywords = keywordsPart.split(/[,;]+/).map(k => k.trim()).filter(Boolean);

            keywords.forEach((keyword) => {
              // Prevent exact duplicates
              if (!newMappings[fileName].includes(keyword)) {
                newMappings[fileName].push(keyword);
                addedCount++;
              }
            });

            // Detect URL
            if (/^https?:\/\//i.test(fileName)) {
              if (!detectedUrls.includes(fileName)) {
                detectedUrls.push(fileName);
              }
            }
          }
        }
      });
      
      if (addedCount === 0) {
        setError("No valid mappings found. Format: 'URL | keyword1, keyword2' or 'URL [TAB] keyword1, keyword2'");
      } else {
        onMappingsChange(newMappings);
        setError(null);

        // Auto trigger remote URL downloads if any detected
        if (detectedUrls.length > 0 && onIngestRemoteUrls) {
          onIngestRemoteUrls(detectedUrls);
        }
      }
    } catch (err) {
      setError("Failed to parse keyword input.");
    }
  };

  const handleApplyPasteText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) {
      setError("Please paste your URLs and keywords.");
      return;
    }
    processText(pasteText);
    setPasteText('');
  };

  const parseAndApplyFile = async (file: File) => {
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        // raw: false ensures strings like "014" or "007" are preserved with leading zeros
        const wb = XLSX.read(buffer, { type: 'array', cellText: true, raw: false });
        const firstSheetName = wb.SheetNames[0];
        const sheet = wb.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, raw: false, defval: '' });

        let constructedText = '';
        rows.forEach((row) => {
          if (!row || row.length < 2) return;
          const col0 = String(row[0] || '').trim();
          // Skip header row if it contains 'URL' / 'File Name'
          if (/^(url|file|file\s*name|original\s*url|link)$/i.test(col0) && /^(keyword|key|keywords|words|term)$/i.test(String(row[1] || '').trim())) {
            return;
          }
          if (col0) {
            const keywords = row.slice(1).map(c => String(c || '').trim()).filter(Boolean).join(', ');
            if (keywords) {
              constructedText += `${col0}\t${keywords}\n`;
            }
          }
        });

        if (constructedText.trim()) {
          processText(constructedText);
        } else {
          setError("لم يتم العثور على أعمدة صالحة للروابط والكلمات في ملف الإكسيل. تأكد أن العمود الأول للملف أو الرابط والأعمدة التالية للكلمات.");
        }
      } else {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          processText(content);
        };
        reader.readAsText(file);
      }
    } catch (err) {
      console.error('Error importing file:', err);
      setError("فشل قراءة الملف. يرجى التأكد من صحة تنسيق ملف .txt أو .csv أو .xlsx.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    parseAndApplyFile(file);
    e.target.value = '';
  };

  // Drag-and-drop support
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

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.txt') || lower.endsWith('.tsv') || lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        parseAndApplyFile(file);
      } else {
        setError("الملفات المدعومة هي: .xlsx, .xls, .csv, .tsv, .txt");
      }
    }
  };

  // Manual configuration
  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualFile.trim() || !manualKeyword.trim()) return;

    let targetFile = manualFile.trim();
    if (/^www\./i.test(targetFile)) {
      targetFile = `https://${targetFile}`;
    }
    
    // Auto append .pdf if not exists and is not a URL
    if (!/^https?:\/\//i.test(targetFile) && !targetFile.toLowerCase().endsWith('.pdf')) {
      targetFile += '.pdf';
    }

    const keyword = manualKeyword.trim();
    const newMappings = { ...mappings };
    
    if (!newMappings[targetFile]) {
      newMappings[targetFile] = [];
    }
    
    if (!newMappings[targetFile].includes(keyword)) {
      newMappings[targetFile].push(keyword);
    }

    onMappingsChange(newMappings);

    // Auto trigger remote URL download if it is a URL
    if (/^https?:\/\//i.test(targetFile) && onIngestRemoteUrls) {
      onIngestRemoteUrls([targetFile]);
    }

    setManualFile('');
    setManualKeyword('');
    setError(null);
  };

  // Bulk Apply Configuration
  const handleApplyBulkKeywords = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkKeywordsText.trim()) {
      setError("Please enter or import at least one keyword.");
      return;
    }
    if (bulkSelectedFiles.length === 0) {
      setError("Please select at least one PDF file to map keywords to.");
      return;
    }

    const keywords = bulkKeywordsText
      .split(/[\n,;\r\t]+/)
      .map(k => k.trim())
      .filter(k => k.length > 0);

    if (keywords.length === 0) {
      setError("No valid keywords found.");
      return;
    }

    const newMappings = { ...mappings };
    let addedCount = 0;

    bulkSelectedFiles.forEach((fileName) => {
      if (!newMappings[fileName]) {
        newMappings[fileName] = [];
      }
      keywords.forEach((keyword) => {
        if (!newMappings[fileName].includes(keyword)) {
          newMappings[fileName].push(keyword);
          addedCount++;
        }
      });
    });

    onMappingsChange(newMappings);
    setBulkKeywordsText('');
    setError(null);
  };

  // Bulk List upload handler
  const handleBulkImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array', cellText: true, raw: false });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, raw: false, defval: '' });
        const keywords: string[] = [];
        rows.forEach(r => {
          if (!r) return;
          r.forEach(cell => {
            const str = String(cell || '').trim();
            if (str && !keywords.includes(str)) {
              keywords.push(str);
            }
          });
        });

        if (keywords.length > 0) {
          setBulkKeywordsText(keywords.join(', '));
          setError(null);
        } else {
          setError("لم يتم العثور على كلمات في ملف الإكسيل.");
        }
      } else {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          const keywords = content
            .split(/\r?\n/)
            .map(k => k.trim())
            .filter(k => k.length > 0);
          
          if (keywords.length > 0) {
            setBulkKeywordsText(keywords.join(', '));
            setError(null);
          } else {
            setError("No keywords found in the selected file.");
          }
        };
        reader.readAsText(file);
      }
    } catch (err) {
      console.error('Error importing bulk keywords:', err);
      setError("فشل قراءة ملف الكلمات.");
    }
    e.target.value = '';
  };

  const handleRemoveKeyword = (fileName: string, keyword: string) => {
    const newMappings = { ...mappings };
    if (newMappings[fileName]) {
      newMappings[fileName] = newMappings[fileName].filter(k => k !== keyword);
      if (newMappings[fileName].length === 0) {
        delete newMappings[fileName];
      }
      onMappingsChange(newMappings);
    }
  };

  const handleClearAll = () => {
    onMappingsChange({});
    setError(null);
  };

  const totalKeywords = Object.values(mappings).reduce((acc, curr) => acc + curr.length, 0);

  // Filter and paginate Configured Keywords
  const allMappingEntries = useMemo(() => Object.entries(mappings), [mappings]);
  
  const filteredMappingEntries = useMemo(() => {
    if (!mappingSearch.trim()) return allMappingEntries;
    const lower = mappingSearch.toLowerCase();
    return allMappingEntries.filter(([fileName, keywords]) => 
      fileName.toLowerCase().includes(lower) || 
      keywords.some(k => k.toLowerCase().includes(lower))
    );
  }, [allMappingEntries, mappingSearch]);

  const totalMappingPages = Math.ceil(filteredMappingEntries.length / mappingPageSize) || 1;
  const safeMappingPage = Math.min(Math.max(1, mappingPage), totalMappingPages);
  const startMappingIndex = (safeMappingPage - 1) * mappingPageSize;
  const endMappingIndex = Math.min(startMappingIndex + mappingPageSize, filteredMappingEntries.length);
  const paginatedMappingEntries = useMemo(() => {
    return filteredMappingEntries.slice(startMappingIndex, endMappingIndex);
  }, [filteredMappingEntries, startMappingIndex, endMappingIndex]);

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-12 gap-6 ${className}`}>
      {/* Upload & Form side */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <h3 className="text-lg font-semibold font-display text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#8b5cf6]" />
          <span>1. Keyword Map Setup (تحديد الكلمات الدلالية)</span>
        </h3>

        {/* Tab Headers */}
        <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('bulk')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold font-display transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'bulk'
                ? 'bg-[#8b5cf6] text-white shadow-md shadow-purple-500/10'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span>Bulk Map</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('file')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold font-display transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'file'
                ? 'bg-[#8b5cf6] text-white shadow-md shadow-purple-500/10'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Map</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('paste')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold font-display transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'paste'
                ? 'bg-[#8b5cf6] text-white shadow-md shadow-purple-500/10'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Paste Text</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('single')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold font-display transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'single'
                ? 'bg-[#8b5cf6] text-white shadow-md shadow-purple-500/10'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Single</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="glass-panel-light border border-slate-200 dark:border-slate-800 rounded-2xl p-4 min-h-[300px] flex flex-col justify-between shadow-sm">
          {activeTab === 'bulk' && (
            <form onSubmit={handleApplyBulkKeywords} className="flex flex-col gap-4 h-full justify-between flex-1">
              <div className="flex flex-col gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Keywords List (قائمة الكلمات الدلالية)
                    </label>
                    <button
                      type="button"
                      onClick={() => bulkFileInputRef.current?.click()}
                      className="text-[10px] text-[#7c3aed] dark:text-[#a78bfa] hover:text-[#6d28d9] dark:hover:text-[#c4b5fd] flex items-center gap-1 bg-purple-50 dark:bg-purple-900/30 px-2.5 py-1 rounded-lg border border-purple-100 dark:border-purple-800/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-all cursor-pointer font-bold"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload List (.xlsx, .txt)</span>
                    </button>
                    <input
                      ref={bulkFileInputRef}
                      type="file"
                      accept=".txt,.tsv,.csv,.xlsx,.xls"
                      onChange={handleBulkImportFile}
                      className="hidden"
                    />
                  </div>
                  <textarea
                    placeholder="Type or paste keywords separated by commas or newlines (e.g., Approved, Verified, Rejected)"
                    value={bulkKeywordsText}
                    onChange={(e) => setBulkKeywordsText(e.target.value)}
                    rows={4}
                    className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs py-2.5 px-3.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#8b5cf6] focus:border-[#8b5cf6] focus:bg-white dark:focus:bg-slate-900 transition-all resize-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Apply to PDFs (تطبيق على ملفات الـ PDF)
                  </label>
                  
                  {pdfFiles.length === 0 ? (
                    <div className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 rounded-xl p-3 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>No PDFs are currently uploaded. Please upload PDFs in Step 2 to enable bulk mapping.</span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                        <span>Select target files:</span>
                        <div className="flex gap-2.5">
                          <button
                            type="button"
                            onClick={() => setBulkSelectedFiles(pdfFiles.map(f => f.name))}
                            className="text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 transition-colors cursor-pointer"
                          >
                            Select All ({pdfFiles.length})
                          </button>
                          <span>|</span>
                          <button
                            type="button"
                            onClick={() => setBulkSelectedFiles([])}
                            className="text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 transition-colors cursor-pointer"
                          >
                            Deselect All
                          </button>
                        </div>
                      </div>

                      {pdfFiles.length > 10 && (
                        <div className="relative">
                          <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Filter files list..."
                            value={bulkFileSearch}
                            onChange={(e) => setBulkFileSearch(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-[11px] pl-7 pr-2.5 py-1 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono"
                          />
                        </div>
                      )}
                      
                      <div className="max-h-[120px] overflow-y-auto bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 rounded-xl p-2 flex flex-col gap-1">
                        {pdfFiles
                          .filter(f => !bulkFileSearch.trim() || f.name.toLowerCase().includes(bulkFileSearch.toLowerCase()))
                          .slice(0, 50)
                          .map((file) => (
                            <label
                              key={file.name}
                              className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 p-1.5 rounded-lg border border-slate-200/55 dark:border-slate-700/50 cursor-pointer transition-colors"
                            >
                              <input
                                type="checkbox"
                                checked={bulkSelectedFiles.includes(file.name)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setBulkSelectedFiles([...bulkSelectedFiles, file.name]);
                                  } else {
                                    setBulkSelectedFiles(bulkSelectedFiles.filter(name => name !== file.name));
                                  }
                                }}
                                className="rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[#8b5cf6] focus:ring-[#8b5cf6]"
                              />
                              <span className="truncate font-mono text-[11px] flex-1 text-slate-800 dark:text-slate-200">{file.name}</span>
                            </label>
                          ))}
                        {pdfFiles.filter(f => !bulkFileSearch.trim() || f.name.toLowerCase().includes(bulkFileSearch.toLowerCase())).length > 50 && (
                          <div className="text-[10px] text-center text-slate-400 py-1">
                            ... Showing first 50 files (use search to find specific files)
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={!bulkKeywordsText.trim() || pdfFiles.length === 0 || bulkSelectedFiles.length === 0}
                className="w-full bg-[#8b5cf6] hover:bg-[#7c3aed] disabled:opacity-40 text-white text-xs font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm mt-3"
              >
                <ListPlus className="w-4 h-4" />
                <span>Map to {bulkSelectedFiles.length} Selected PDFs</span>
              </button>
            </form>
          )}

          {activeTab === 'file' && (
            <div className="flex flex-col gap-3.5 flex-1 justify-center">
              {/* Duplicate mapping mode option */}
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-200/60 dark:border-slate-800 flex flex-col gap-2 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                    <span>طريقة الحفظ (Handling Mode)</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {dupHandlingMode === 'reset' 
                      ? 'سيتم مسح الكلمات السابقة تماماً واعتماد الملف الجديد' 
                      : dupHandlingMode === 'reset_matched'
                      ? 'سيتم استبدال كلمات الملفات المذكورة فقط'
                      : 'سيتم دمج الكلمات مع الكلمات السابقة'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="dupMode"
                      value="reset"
                      checked={dupHandlingMode === 'reset'}
                      onChange={() => setDupHandlingMode('reset')}
                      className="w-3.5 h-3.5 text-[#8b5cf6] focus:ring-[#8b5cf6] border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <span className="font-semibold text-purple-600 dark:text-purple-400">استبدال الكل (Overwrite All)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="dupMode"
                      value="reset_matched"
                      checked={dupHandlingMode === 'reset_matched'}
                      onChange={() => setDupHandlingMode('reset_matched')}
                      className="w-3.5 h-3.5 text-[#8b5cf6] focus:ring-[#8b5cf6] border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <span>المطابق فقط (Overwrite Matched)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="dupMode"
                      value="merge"
                      checked={dupHandlingMode === 'merge'}
                      onChange={() => setDupHandlingMode('merge')}
                      className="w-3.5 h-3.5 text-[#8b5cf6] focus:ring-[#8b5cf6] border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <span>دمج (Merge)</span>
                  </label>
                </div>
              </div>

              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center min-h-[150px] ${
                  dragActive
                    ? 'border-[#8b5cf6] bg-purple-50 dark:bg-purple-900/20 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50 dark:bg-slate-900/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.tsv,.csv,.xlsx,.xls"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="p-3 bg-purple-50 dark:bg-purple-900/30 rounded-xl mb-3 text-[#8b5cf6] border border-purple-100 dark:border-purple-800/40">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">
                  Click to upload or drag Excel (.xlsx, .csv) or Text (.txt)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[280px] mx-auto leading-relaxed">
                  Excel: <code className="text-[#8b5cf6] dark:text-[#a78bfa] bg-purple-50 dark:bg-purple-900/30 px-1 py-0.5 rounded">Col 1: URL/File, Col 2: Keyword</code><br />
                  Text: <code className="text-[#8b5cf6] dark:text-[#a78bfa] bg-purple-50 dark:bg-purple-900/30 px-1 py-0.5 rounded">URL [TAB] keyword</code>
                </p>
              </div>
            </div>
          )}

          {activeTab === 'paste' && (
            <form onSubmit={handleApplyPasteText} className="flex flex-col gap-3 h-full justify-between flex-1">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Paste URLs & Mapped Keywords (لصق الروابط والكلمات)
                  </label>
                  <span className="text-[10px] text-slate-400">Line-by-line</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Format: <code className="text-[#8b5cf6] dark:text-[#a78bfa] bg-purple-50 dark:bg-purple-900/30 px-1 py-0.5 rounded font-mono">URL | keyword1, keyword2</code> or <code className="text-[#8b5cf6] dark:text-[#a78bfa] bg-purple-50 dark:bg-purple-900/30 px-1 py-0.5 rounded font-mono">URL [TAB] keyword1, keyword2</code>
                </p>
                <textarea
                  placeholder="https://example.com/doc1.pdf | keyword1, keyword2&#10;https://example.com/doc2.pdf	keyword3, keyword4"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={5}
                  className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs py-2.5 px-3.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#8b5cf6] focus:border-[#8b5cf6] focus:bg-white dark:focus:bg-slate-900 transition-all font-mono placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none"
                />
              </div>

              <div className="flex flex-col gap-2">
                {/* Duplicate handling mode selector */}
                <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl border border-slate-200/60 dark:border-slate-800 flex flex-col gap-2 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">طريقة الحفظ (Handling Mode):</span>
                    <span className="text-[10px] text-slate-400">
                      {dupHandlingMode === 'reset' 
                        ? 'سيتم مسح جميع الكلمات القديمة واعتماد الجديدة فقط' 
                        : dupHandlingMode === 'reset_matched'
                        ? 'سيتم استبدال كلمات الملفات المذكورة فقط'
                        : 'سيتم دمج الكلمات الجديدة مع القديمة'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="radio"
                        name="dupModePaste"
                        value="reset"
                        checked={dupHandlingMode === 'reset'}
                        onChange={() => setDupHandlingMode('reset')}
                        className="w-3.5 h-3.5 text-[#8b5cf6]"
                      />
                      <span className="font-semibold text-purple-600 dark:text-purple-400">Overwrite All (استبدال الكل)</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="radio"
                        name="dupModePaste"
                        value="reset_matched"
                        checked={dupHandlingMode === 'reset_matched'}
                        onChange={() => setDupHandlingMode('reset_matched')}
                        className="w-3.5 h-3.5 text-[#8b5cf6]"
                      />
                      <span>Overwrite Matched (المطابق فقط)</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="radio"
                        name="dupModePaste"
                        value="merge"
                        checked={dupHandlingMode === 'merge'}
                        onChange={() => setDupHandlingMode('merge')}
                        className="w-3.5 h-3.5 text-[#8b5cf6]"
                      />
                      <span>Merge (دمج)</span>
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!pasteText.trim()}
                  className="w-full bg-[#8b5cf6] hover:bg-[#7c3aed] disabled:opacity-40 text-white text-xs font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <FileText className="w-4 h-4" />
                  <span>Process & Map URLs / Keywords</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'single' && (
            <form onSubmit={handleAddManual} className="flex flex-col gap-4 flex-1 justify-center">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Target PDF Name</label>
                <input
                  type="text"
                  placeholder="e.g. document.pdf or PDF URL"
                  value={manualFile}
                  onChange={(e) => setManualFile(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-sm py-2 px-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#8b5cf6] focus:border-[#8b5cf6] focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Keyword to Search</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="e.g. Approved"
                    value={manualKeyword}
                    onChange={(e) => setManualKeyword(e.target.value)}
                    className="flex-1 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-sm py-2 px-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#8b5cf6] focus:border-[#8b5cf6] focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!manualFile.trim() || !manualKeyword.trim()}
                    className="bg-[#8b5cf6] hover:bg-[#7c3aed] disabled:opacity-40 text-white p-2.5 rounded-xl transition-all font-medium flex items-center justify-center cursor-pointer shadow-sm"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-400 text-xs p-3 rounded-xl animate-fade-in">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Mappings view side */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold font-display text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <span>Configured Keywords</span>
            <span className="bg-purple-100 dark:bg-purple-900/40 text-[#7c3aed] dark:text-[#a78bfa] text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border border-purple-200 dark:border-purple-800/60">
              {totalKeywords} Keywords
            </span>
          </h3>
          {totalKeywords > 0 && (
            <button
              onClick={handleClearAll}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors flex items-center gap-1 cursor-pointer font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Config</span>
            </button>
          )}
        </div>

        {/* Scrollable list card */}
        <div className="glass-panel-light border border-slate-200 dark:border-slate-800 rounded-2xl flex-1 flex flex-col min-h-[354px] max-h-[354px] shadow-sm">
          {totalKeywords === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 dark:text-slate-400">
              <FileSpreadsheet className="w-10 h-10 stroke-1 text-slate-400 dark:text-slate-500 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No keyword mappings loaded yet.</p>
              <p className="text-xs mt-1 max-w-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Map keywords using the Bulk tool, upload a text map file, or add files manually.
              </p>
            </div>
          ) : (
            <>
              {/* Search filter for mapped files */}
              {allMappingEntries.length > 5 && (
                <div className="p-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search mapped URLs, files or keywords..."
                      value={mappingSearch}
                      onChange={(e) => {
                        setMappingSearch(e.target.value);
                        setMappingPage(1);
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs pl-8 pr-3 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                {paginatedMappingEntries.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    No mapped files match your search.
                  </div>
                ) : (
                  paginatedMappingEntries.map(([fileName, keywords]) => (
                    <div
                      key={fileName}
                      className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800/80 rounded-xl p-3 flex flex-col gap-2 transition-all hover:border-slate-300 dark:hover:border-slate-700"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate pr-4 font-mono">
                          {fileName}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200/40 dark:border-slate-700/50 flex-shrink-0">
                          {keywords.length} kw
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {keywords.map((kw, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 transition-all hover:border-rose-200 dark:hover:border-rose-900/50 group"
                          >
                            <span className="font-mono">{kw}</span>
                            <button
                              onClick={() => handleRemoveKeyword(fileName, kw)}
                              className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors rounded p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Pagination footer for Configured Keywords */}
              {filteredMappingEntries.length > mappingPageSize && (
                <div className="flex items-center justify-between px-3 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-2xl">
                  <span>
                    {startMappingIndex + 1}-{endMappingIndex} of {filteredMappingEntries.length} files
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setMappingPage(prev => Math.max(1, prev - 1))}
                      disabled={safeMappingPage === 1}
                      className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5 font-mono font-bold text-slate-700 dark:text-slate-300">
                      {safeMappingPage}/{totalMappingPages}
                    </span>
                    <button
                      onClick={() => setMappingPage(prev => Math.min(totalMappingPages, prev + 1))}
                      disabled={safeMappingPage >= totalMappingPages}
                      className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

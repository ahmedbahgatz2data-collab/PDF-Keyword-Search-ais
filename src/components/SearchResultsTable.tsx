import React, { useState, useMemo, useEffect } from 'react';
import { SearchResult } from '../types';
import { Search, Download, FileSpreadsheet, ArrowUpDown, CheckCircle2, AlertCircle, HelpCircle, FileX, ExternalLink, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

interface SearchResultsTableProps {
  results: SearchResult[];
  onDownload: () => void;
  onDownloadExcel?: () => void;
  className?: string;
  fileUrls?: Record<string, string>;
}

export default function SearchResultsTable({ results, onDownload, onDownloadExcel, className = '', fileUrls = {} }: SearchResultsTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FOUND' | 'NOT FOUND' | 'NO KEYWORD' | 'LOAD ERROR'>('ALL');
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  // Sort state
  const [sortField, setSortField] = useState<'filename' | 'keyword' | 'status' | 'pageNumber'>('filename');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Reset to page 1 on filter or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, pageSize]);

  const handleSort = (field: 'filename' | 'keyword' | 'status' | 'pageNumber') => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const toggleRow = (id: string) => {
    setExpandedRows(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  // Helper to highlight matched keyword in context snippet
  const highlightKeyword = (text: string, keyword: string): React.ReactNode => {
    if (!text || text === '-' || !keyword) return text;
    
    const lowerText = text.toLowerCase();
    const lowerKeyword = lowerText.replace(/\s/g, '').includes(keyword.toLowerCase().replace(/\s/g, '')) 
      ? keyword.toLowerCase() 
      : keyword.toLowerCase(); // keep standard fallback
    
    const index = lowerText.indexOf(lowerKeyword);
    
    if (index === -1) {
      // Try soft match without spacing
      return <span>{text}</span>;
    }
    
    const before = text.substring(0, index);
    const match = text.substring(index, index + keyword.length);
    const after = text.substring(index + keyword.length);
    
    return (
      <span className="break-words">
        {before}
        <mark className="bg-yellow-200 dark:bg-yellow-300 text-amber-950 font-bold px-1 py-0.5 rounded shadow-sm">{match}</mark>
        {after}
      </span>
    );
  };

  // Filter and sort results
  const filteredAndSortedResults = useMemo(() => {
    let list = [...results];

    // Filter by status
    if (statusFilter !== 'ALL') {
      list = list.filter(r => r.status === statusFilter);
    }

    // Filter by search term (search inside filename, keyword, or context)
    if (searchTerm.trim() !== '') {
      const lowerSearch = searchTerm.toLowerCase();
      list = list.filter(
        r =>
          r.filename.toLowerCase().includes(lowerSearch) ||
          r.keyword.toLowerCase().includes(lowerSearch) ||
          r.context.toLowerCase().includes(lowerSearch)
      );
    }

    // Sort results
    list.sort((a, b) => {
      let valueA: any = a[sortField];
      let valueB: any = b[sortField];

      // Handle missing values
      if (valueA === undefined) valueA = '';
      if (valueB === undefined) valueB = '';

      if (typeof valueA === 'string') {
        return sortDirection === 'asc'
          ? valueA.localeCompare(valueB)
          : valueB.localeCompare(valueA);
      } else {
        // Numbers
        return sortDirection === 'asc' ? valueA - valueB : valueB - valueA;
      }
    });

    return list;
  }, [results, searchTerm, statusFilter, sortField, sortDirection]);

  // Pagination calculation
  const totalPages = Math.ceil(filteredAndSortedResults.length / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredAndSortedResults.length);

  const paginatedResults = useMemo(() => {
    return filteredAndSortedResults.slice(startIndex, endIndex);
  }, [filteredAndSortedResults, startIndex, endIndex]);

  // Counts for filters
  const stats = useMemo(() => {
    const counts = {
      ALL: results.length,
      FOUND: 0,
      'NOT FOUND': 0,
      'NO KEYWORD': 0,
      'LOAD ERROR': 0
    };
    results.forEach(r => {
      if (r.status in counts) {
        counts[r.status as keyof typeof counts]++;
      }
    });
    return counts;
  }, [results]);

  const getStatusStyle = (status: SearchResult['status']) => {
    switch (status) {
      case 'FOUND':
        return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40';
      case 'NOT FOUND':
        return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40';
      case 'NO KEYWORD':
        return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/40';
      case 'LOAD ERROR':
        return 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-900/40';
      default:
        return 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700';
    }
  };

  const getStatusIcon = (status: SearchResult['status']) => {
    switch (status) {
      case 'FOUND':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'NOT FOUND':
        return <FileX className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'NO KEYWORD':
        return <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'LOAD ERROR':
        return <AlertCircle className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
    }
  };

  return (
    <div className={`flex flex-col gap-4 ${className}`}>
      {/* Filters and search line */}
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400 dark:text-slate-500">
            <Search className="w-4 h-4" />
          </span>
          <input
            type="text"
            placeholder="Search results..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-sm py-2 pl-9 pr-4 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#8b5cf6] focus:border-[#8b5cf6] focus:bg-white dark:focus:bg-slate-900 transition-all font-sans placeholder-slate-400 dark:placeholder-slate-500"
          />
        </div>

        {/* Action Buttons */}
        {results.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {onDownloadExcel && (
              <button
                onClick={onDownloadExcel}
                className="w-full sm:w-auto bg-[#107c41] hover:bg-[#0f6b38] text-white font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 shadow-sm hover:shadow cursor-pointer"
                title="تصدير النتائج إلى ملف إكسيل (.xlsx) - يحفظ الأصفار والكلمات بالكامل كنصوص صريحة (Text)"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>تحميل تقرير Excel (.xlsx)</span>
              </button>
            )}
            <button
              onClick={onDownload}
              className="w-full sm:w-auto bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 shadow-sm hover:shadow cursor-pointer border border-slate-200 dark:border-slate-700"
              title="تصدير النتائج في ملف نصي مجدول (.txt)"
            >
              <Download className="w-4 h-4" />
              <span>تحميل TXT (.txt)</span>
            </button>
          </div>
        )}
      </div>

      {/* Status tabs/filters */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {(['ALL', 'FOUND', 'NOT FOUND', 'NO KEYWORD', 'LOAD ERROR'] as const).map((filter) => {
          const count = stats[filter as keyof typeof stats] || 0;
          const isActive = statusFilter === filter;
          
          return (
            <button
              key={filter}
              onClick={() => setStatusFilter(filter)}
              className={`flex-1 min-w-[90px] sm:flex-initial flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-[#7c3aed] dark:text-[#a78bfa] shadow-sm border border-slate-200 dark:border-slate-700'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>{filter === 'ALL' ? 'All' : filter}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                isActive ? 'bg-[#8b5cf6]/10 text-[#7c3aed] dark:text-[#a78bfa]' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Results Table */}
      <div className="glass-panel-light border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="max-h-[460px] overflow-y-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 backdrop-blur-md">
              <tr className="text-slate-500 dark:text-slate-400 font-semibold select-none">
                <th 
                  onClick={() => handleSort('filename')}
                  className="p-4 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 transition-colors font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>File Name (اسم الملف)</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th className="p-4 font-display">Source Link (رابط المصدر)</th>
                <th 
                  onClick={() => handleSort('keyword')}
                  className="p-4 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 transition-colors font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Keyword (الكلمة)</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th 
                  onClick={() => handleSort('status')}
                  className="p-4 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 transition-colors font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Status (الحالة)</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th className="p-4 font-display">Context (سياق المطابقة)</th>
                <th className="p-4 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-150 dark:divide-slate-800">
              {filteredAndSortedResults.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 dark:text-slate-400 font-sans">
                    <FileX className="w-10 h-10 stroke-1 mx-auto mb-2 text-slate-400 dark:text-slate-500 animate-pulse" />
                    <p className="font-semibold text-slate-700 dark:text-slate-300">No results matching filters found.</p>
                    <p className="text-xs mt-1 text-slate-500 dark:text-slate-400">Try resetting your keyword searches or uploading more files.</p>
                  </td>
                </tr>
              ) : (
                paginatedResults.map((result) => {
                  const isExpanded = expandedRows[result.id];
                  const hasSnippet = result.context && result.context !== '-';
                  const originalUrl = fileUrls[result.filename];
                  
                  return (
                    <React.Fragment key={result.id}>
                      <tr 
                        className={`hover:bg-slate-50/50 dark:hover:bg-slate-900/30 transition-colors border-b border-slate-100 dark:border-slate-800/60 ${
                          result.status === 'FOUND' ? 'bg-[#10b981]/[0.02] dark:bg-[#10b981]/[0.01]' : ''
                        }`}
                      >
                        {/* Filename */}
                        <td className="p-4 font-mono font-semibold text-slate-800 dark:text-slate-200 max-w-[200px] truncate">
                          {result.filename}
                        </td>
                        
                        {/* Dedicated Source Link Column */}
                        <td className="p-4 max-w-[240px] truncate">
                          {originalUrl ? (
                            <a 
                              href={originalUrl} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-xs text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline inline-flex items-center gap-1 font-mono truncate"
                            >
                              <ExternalLink className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{originalUrl}</span>
                            </a>
                          ) : /^https?:\/\//i.test(result.filename) ? (
                            <a 
                              href={result.filename} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-xs text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline inline-flex items-center gap-1 font-mono truncate"
                            >
                              <ExternalLink className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{result.filename}</span>
                            </a>
                          ) : (
                            <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-1 rounded border border-slate-200 dark:border-slate-700/60 font-display">
                              Local File
                            </span>
                          )}
                        </td>
                        
                        {/* Keyword */}
                        <td className="p-4 text-slate-800 dark:text-slate-200 font-bold font-mono">
                          {result.keyword}
                        </td>
                        
                        {/* Status */}
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold tracking-wide ${getStatusStyle(result.status)}`}>
                            {getStatusIcon(result.status)}
                            <span>{result.status}</span>
                          </span>
                        </td>
                        
                        {/* Full Context Display (directly highlighted like before) */}
                        <td className="p-4 text-slate-600 dark:text-slate-300 font-mono text-xs max-w-sm">
                          {result.status === 'FOUND' && hasSnippet ? (
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-1.5">
                                {result.pageNumber && (
                                  <span className="bg-[#8b5cf6]/10 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/80 text-[10px] font-mono px-1.5 py-0.5 rounded flex-shrink-0 font-bold">
                                    Page {result.pageNumber}
                                  </span>
                                )}
                              </div>
                              <p className="line-clamp-3 text-slate-700 dark:text-slate-300 italic leading-relaxed text-left" title="Click arrow to expand full match context">
                                {highlightKeyword(result.context, result.keyword)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500 italic">{result.context}</span>
                          )}
                        </td>

                        {/* Expand Actions */}
                        <td className="p-4 text-right">
                          {hasSnippet && (
                            <button
                              onClick={() => toggleRow(result.id)}
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all rounded-lg cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          )}
                        </td>
                      </tr>
                      
                      {/* Expanded View with Full Text */}
                      {isExpanded && hasSnippet && (
                        <tr>
                          <td colSpan={6} className="bg-slate-50/60 dark:bg-slate-900/40 p-4 border-l-2 border-[#8b5cf6] border-b border-slate-200 dark:border-slate-800">
                            <div className="flex flex-col gap-2 font-sans text-xs sm:text-sm">
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-2 border-b border-slate-200/60 dark:border-slate-800/80">
                                <span className="font-mono flex items-center gap-2">
                                  <span>Full context matched in </span>
                                  <strong className="text-purple-700 dark:text-purple-300">{result.filename}</strong>
                                  {result.pageNumber && (
                                    <>
                                      <span>•</span>
                                      <strong className="text-purple-700 dark:text-purple-300 font-bold">Page {result.pageNumber}</strong>
                                    </>
                                  )}
                                </span>
                                <span className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/20 px-2 py-0.5 rounded font-semibold border border-amber-200 dark:border-amber-900/40">
                                  Keyword match: "{result.keyword}"
                                </span>
                              </div>
                              <p className="text-slate-800 dark:text-slate-200 mt-2 whitespace-pre-wrap leading-relaxed max-h-[220px] overflow-y-auto bg-slate-100/40 dark:bg-slate-950/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800/80 font-mono text-[11px]">
                                {highlightKeyword(result.context, result.keyword)}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredAndSortedResults.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
            <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
              <span>
                Showing <strong className="font-mono text-slate-800 dark:text-slate-200">{startIndex + 1}</strong> to{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">{endIndex}</strong> of{' '}
                <strong className="font-mono text-purple-700 dark:text-purple-400">{filteredAndSortedResults.length.toLocaleString()}</strong> results
              </span>
              <div className="flex items-center gap-1.5 ml-2 border-l border-slate-200 dark:border-slate-700 pl-3">
                <span>Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-purple-500 cursor-pointer"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={safeCurrentPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm"
                title="First Page"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={safeCurrentPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm flex items-center gap-1"
                title="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Prev</span>
              </button>

              <span className="px-3 py-1 font-mono font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                {safeCurrentPage} / {totalPages}
              </span>

              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={safeCurrentPage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm flex items-center gap-1"
                title="Next Page"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={safeCurrentPage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm"
                title="Last Page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

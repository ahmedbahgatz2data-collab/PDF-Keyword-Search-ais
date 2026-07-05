import React, { useState, useMemo } from 'react';
import { SearchResult } from '../types';
import { Search, Filter, Download, ArrowUpDown, CheckCircle2, AlertCircle, HelpCircle, FileX, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';

interface SearchResultsTableProps {
  results: SearchResult[];
  onDownload: () => void;
  className?: string;
}

export default function SearchResultsTable({ results, onDownload, className = '' }: SearchResultsTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FOUND' | 'NOT FOUND' | 'NO KEYWORD' | 'LOAD ERROR'>('ALL');
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  
  // Sort state
  const [sortField, setSortField] = useState<'filename' | 'keyword' | 'status' | 'pageNumber'>('filename');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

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

  // Helper to get text snippet around matched keyword
  const getContextSnippet = (text: string, keyword: string, maxLength: number = 160): string => {
    if (!text || text === '-' || !keyword) return text;
    
    // Convert to lowercase for matching
    const lowerText = text.toLowerCase();
    const lowerKeyword = keyword.toLowerCase();
    
    // Find index of keyword
    let index = lowerText.indexOf(lowerKeyword);
    
    // If not found directly, maybe it's found because space-stripped matching is used.
    // In that case, we can find the closest match or just show the first characters
    if (index === -1) {
      return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
    }
    
    const start = Math.max(0, index - maxLength / 2);
    const end = Math.min(text.length, index + keyword.length + maxLength / 2);
    
    let snippet = text.substring(start, end);
    if (start > 0) snippet = '...' + snippet;
    if (end < text.length) snippet = snippet + '...';
    
    return snippet;
  };

  // Helper to highlight matched keyword in context snippet
  const highlightKeyword = (text: string, keyword: string): React.ReactNode => {
    if (!text || text === '-' || !keyword) return text;
    
    const lowerText = text.toLowerCase();
    const lowerKeyword = keyword.toLowerCase();
    const index = lowerText.indexOf(lowerKeyword);
    
    if (index === -1) {
      return <span>{text}</span>;
    }
    
    const before = text.substring(0, index);
    const match = text.substring(index, index + keyword.length);
    const after = text.substring(index + keyword.length);
    
    return (
      <span className="break-words">
        {before}
        <mark className="bg-yellow-400 text-slate-950 font-semibold px-1 py-0.5 rounded shadow-sm">{match}</mark>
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
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'NOT FOUND':
        return 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
      case 'NO KEYWORD':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      case 'LOAD ERROR':
        return 'bg-purple-500/10 text-purple-400 border border-purple-500/20';
      default:
        return 'bg-slate-500/10 text-slate-400 border border-slate-500/20';
    }
  };

  const getStatusIcon = (status: SearchResult['status']) => {
    switch (status) {
      case 'FOUND':
        return <CheckCircle2 className="w-4 h-4 text-emerald-400" />;
      case 'NOT FOUND':
        return <FileX className="w-4 h-4 text-rose-400" />;
      case 'NO KEYWORD':
        return <HelpCircle className="w-4 h-4 text-amber-400" />;
      case 'LOAD ERROR':
        return <AlertCircle className="w-4 h-4 text-purple-400" />;
    }
  };

  return (
    <div className={`flex flex-col gap-4 ${className}`}>
      {/* Filters and search line */}
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </span>
          <input
            type="text"
            placeholder="Search results..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-black/35 border border-white/10 text-slate-100 text-sm py-2 pl-9 pr-4 rounded-xl focus:outline-none focus:border-[#8b5cf6] transition-all font-sans placeholder-slate-400"
          />
        </div>

        {/* Action Button */}
        {results.length > 0 && (
          <button
            onClick={onDownload}
            className="w-full md:w-auto bg-[#8b5cf6] hover:bg-[#7c3aed] text-white font-semibold text-sm px-5 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 shadow-lg shadow-purple-600/15 cursor-pointer border border-white/10"
          >
            <Download className="w-4 h-4" />
            <span>Download Results TXT</span>
          </button>
        )}
      </div>

      {/* Status tabs/filters */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-black/30 border border-white/10 rounded-xl">
        {(['ALL', 'FOUND', 'NOT FOUND', 'NO KEYWORD', 'LOAD ERROR'] as const).map((filter) => {
          const count = stats[filter as keyof typeof stats] || 0;
          const isActive = statusFilter === filter;
          
          return (
            <button
              key={filter}
              onClick={() => setStatusFilter(filter)}
              className={`flex-1 min-w-[90px] sm:flex-initial flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                isActive
                  ? 'bg-white/10 text-white shadow-sm border border-white/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{filter === 'ALL' ? 'All' : filter}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                isActive ? 'bg-[#8b5cf6]/20 text-[#a78bfa]' : 'bg-black/40 text-slate-500'
              }`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Results Table */}
      <div className="glass-panel-light border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        <div className="max-h-[460px] overflow-y-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="bg-black/45 sticky top-0 z-10 border-b border-white/10 backdrop-blur-md">
              <tr className="text-slate-400 font-semibold select-none">
                <th 
                  onClick={() => handleSort('filename')}
                  className="p-4 cursor-pointer hover:text-slate-200 transition-colors max-w-xs font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>File Name</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th 
                  onClick={() => handleSort('keyword')}
                  className="p-4 cursor-pointer hover:text-slate-200 transition-colors font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Keyword (Original)</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th 
                  onClick={() => handleSort('status')}
                  className="p-4 cursor-pointer hover:text-slate-200 transition-colors font-display"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Status</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th className="p-4 font-display">Context & Snippet</th>
                <th className="p-4 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredAndSortedResults.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center text-slate-500 font-sans">
                    <FileX className="w-10 h-10 stroke-1 mx-auto mb-2 text-slate-600 animate-pulse" />
                    <p className="font-medium text-slate-400">No results matching filters found.</p>
                    <p className="text-xs mt-1 text-slate-500">Try resetting your keyword searches or uploading more files.</p>
                  </td>
                </tr>
              ) : (
                filteredAndSortedResults.map((result) => {
                  const isExpanded = expandedRows[result.id];
                  const hasSnippet = result.context && result.context !== '-';
                  const snippet = hasSnippet ? getContextSnippet(result.context, result.keyword) : '-';
                  
                  return (
                    <React.Fragment key={result.id}>
                      <tr 
                        className={`hover:bg-white/5 transition-colors border-b border-white/5 ${
                          result.status === 'FOUND' ? 'bg-[#10b981]/[0.02]' : ''
                        }`}
                      >
                        {/* Filename */}
                        <td className="p-4 font-mono font-medium text-slate-300 max-w-xs truncate">
                          {result.filename}
                        </td>
                        
                        {/* Keyword */}
                        <td className="p-4 text-slate-200 font-semibold font-mono">
                          {result.keyword}
                        </td>
                        
                        {/* Status */}
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold tracking-wide ${getStatusStyle(result.status)}`}>
                            {getStatusIcon(result.status)}
                            <span>{result.status}</span>
                          </span>
                        </td>
                        
                        {/* Context Snippet */}
                        <td className="p-4 text-slate-400 font-sans text-xs">
                          {result.status === 'FOUND' && hasSnippet ? (
                            <div className="flex items-center gap-2">
                              {result.pageNumber && (
                                <span className="bg-[#8b5cf6]/20 text-purple-200 border border-purple-500/10 text-[10px] font-mono px-1.5 py-0.5 rounded flex-shrink-0">
                                  Page {result.pageNumber}
                                </span>
                              )}
                              <p className="truncate max-w-md text-slate-300 italic">
                                {highlightKeyword(snippet, result.keyword)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-650 italic">{result.context}</span>
                          )}
                        </td>

                        {/* Expand Actions */}
                        <td className="p-4 text-right">
                          {hasSnippet && (
                            <button
                              onClick={() => toggleRow(result.id)}
                              className="p-1 text-slate-400 hover:text-slate-200 transition-all rounded-lg hover:bg-white/5 cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          )}
                        </td>
                      </tr>
                      
                      {/* Expanded View with Full Text */}
                      {isExpanded && hasSnippet && (
                        <tr>
                          <td colSpan={5} className="bg-black/35 p-4 border-l-2 border-[#8b5cf6] border-b border-white/10">
                            <div className="flex flex-col gap-2 font-sans text-xs sm:text-sm">
                              <div className="flex items-center justify-between text-[11px] text-slate-400 pb-2 border-b border-white/5">
                                <span className="font-mono flex items-center gap-2">
                                  <span>Full context matched in </span>
                                  <strong className="text-purple-300">{result.filename}</strong>
                                  {result.pageNumber && (
                                    <>
                                      <span>•</span>
                                      <strong className="text-purple-300">Page {result.pageNumber}</strong>
                                    </>
                                  )}
                                </span>
                                <span className="text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded font-medium border border-amber-500/20">
                                  Keyword match: "{result.keyword}"
                                </span>
                              </div>
                              <p className="text-slate-200 mt-2 whitespace-pre-wrap leading-relaxed max-h-[160px] overflow-y-auto bg-black/50 p-3.5 rounded-xl border border-white/10 font-mono text-[11px]">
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
      </div>
    </div>
  );
}

import React, { useState, useRef } from 'react';
import { KeywordMapping } from '../types';
import { Upload, FileText, Plus, Trash2, Edit2, Check, AlertCircle, FileSpreadsheet } from 'lucide-react';

interface KeywordManagerProps {
  mappings: KeywordMapping;
  onMappingsChange: (newMappings: KeywordMapping) => void;
  className?: string;
}

export default function KeywordManager({ mappings, onMappingsChange, className = '' }: KeywordManagerProps) {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Manual adding state
  const [manualFile, setManualFile] = useState('');
  const [manualKeyword, setManualKeyword] = useState('');
  
  // File upload input ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processText = (text: string) => {
    try {
      const lines = text.split(/\r?\n/);
      const newMappings: KeywordMapping = { ...mappings };
      let addedCount = 0;
      
      lines.forEach((line) => {
        const parts = line.split('\t');
        if (parts.length >= 2) {
          const fileName = parts[0].trim();
          const keyword = parts[1].trim();
          
          if (fileName && keyword) {
            if (!newMappings[fileName]) {
              newMappings[fileName] = [];
            }
            // Prevent exact duplicates
            if (!newMappings[fileName].includes(keyword)) {
              newMappings[fileName].push(keyword);
              addedCount++;
            }
          }
        }
      });
      
      if (addedCount === 0) {
        setError("No valid filename-keyword tab-separated pairs found. Format: 'filename.pdf <TAB> keyword'");
      } else {
        onMappingsChange(newMappings);
        setError(null);
      }
    } catch (err) {
      setError("Failed to parse keyword file. Make sure it is plain text.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      processText(content);
    };
    reader.readAsText(file);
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
      if (file.name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          processText(content);
        };
        reader.readAsText(file);
      } else {
        setError("Only .txt files are supported for keyword maps.");
      }
    }
  };

  // Manual configuration
  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualFile.trim() || !manualKeyword.trim()) return;

    let targetFile = manualFile.trim();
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
    setManualFile('');
    setManualKeyword('');
    setError(null);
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
  const totalFilesWithKeywords = Object.keys(mappings).length;

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-12 gap-6 ${className}`}>
      {/* Upload & Form side */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <h3 className="text-lg font-semibold font-display text-slate-100 flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#8b5cf6]" />
          <span>1. Keyword Map Setup</span>
        </h3>

        {/* Drag and drop card */}
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center min-h-[160px] ${
            dragActive
              ? 'border-[#8b5cf6] bg-[#8b5cf6]/10 shadow-lg shadow-purple-500/5'
              : 'border-white/10 hover:border-white/20 bg-white/5'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div className="p-3 bg-[#8b5cf6]/10 rounded-xl mb-3 text-[#a78bfa] border border-[#8b5cf6]/20">
            <Upload className="w-6 h-6" />
          </div>
          <p className="font-medium text-sm text-slate-200">
            Click to upload or drag .txt file
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-[240px] mx-auto">
            Format: <code className="text-[#a78bfa]">filename.pdf [TAB] keyword</code>
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs p-3 rounded-xl">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Add manual section */}
        <div className="glass-panel-light border border-white/10 rounded-2xl p-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 font-display">
            Add Manually
          </h4>
          <form onSubmit={handleAddManual} className="flex flex-col gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Target PDF Name</label>
              <input
                type="text"
                placeholder="e.g. document.pdf"
                value={manualFile}
                onChange={(e) => setManualFile(e.target.value)}
                className="w-full bg-black/35 border border-white/10 text-slate-100 text-sm py-2 px-3 rounded-xl focus:outline-none focus:border-[#8b5cf6] transition-colors"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Keyword to Search</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. Approved"
                  value={manualKeyword}
                  onChange={(e) => setManualKeyword(e.target.value)}
                  className="flex-1 bg-black/35 border border-white/10 text-slate-100 text-sm py-2 px-3 rounded-xl focus:outline-none focus:border-[#8b5cf6] transition-colors"
                />
                <button
                  type="submit"
                  disabled={!manualFile.trim() || !manualKeyword.trim()}
                  className="bg-[#8b5cf6] hover:bg-[#7c3aed] disabled:opacity-40 text-white p-2.5 rounded-xl transition-all font-medium flex items-center justify-center cursor-pointer border border-white/10"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Mappings view side */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold font-display text-slate-300 flex items-center gap-2">
            <span>Configured Keywords</span>
            <span className="bg-[#8b5cf6]/20 text-[#a78bfa] text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border border-[#8b5cf6]/20">
              {totalKeywords} Keywords
            </span>
          </h3>
          {totalKeywords > 0 && (
            <button
              onClick={handleClearAll}
              className="text-xs text-slate-400 hover:text-rose-400 transition-colors flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Config</span>
            </button>
          )}
        </div>

        {/* Scrollable list card */}
        <div className="glass-panel-light border border-white/10 rounded-2xl flex-1 flex flex-col min-h-[295px] max-h-[380px]">
          {totalKeywords === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <FileSpreadsheet className="w-10 h-10 stroke-1 text-slate-600 mb-2" />
              <p className="text-sm text-slate-400">No keyword mappings loaded yet.</p>
              <p className="text-xs mt-1 max-w-sm text-slate-500">
                Upload a tab-separated text map file or type mapping manually using the form on the left.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
              {Object.entries(mappings).map(([fileName, keywords]) => (
                <div
                  key={fileName}
                  className="bg-black/35 border border-white/10 rounded-xl p-3 flex flex-col gap-2 transition-all hover:border-white/20"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-200 truncate pr-4 font-mono">
                      {fileName}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono bg-black/40 px-2 py-0.5 rounded border border-white/10 flex-shrink-0">
                      {keywords.length} kw
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {keywords.map((kw, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 bg-white/5 text-slate-300 text-xs px-2.5 py-1 rounded-lg border border-white/10 transition-all hover:border-rose-900/40 group"
                      >
                        <span className="font-mono">{kw}</span>
                        <button
                          onClick={() => handleRemoveKeyword(fileName, kw)}
                          className="text-slate-500 hover:text-rose-400 transition-colors rounded p-0.5 group-hover:text-slate-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

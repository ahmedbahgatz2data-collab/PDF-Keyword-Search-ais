import React, { useState, useRef } from 'react';
import { Upload, File, Trash2, AlertTriangle, CheckCircle, FileUp, Loader2 } from 'lucide-react';
import { KeywordMapping, ActiveDownload } from '../types';

interface PDFFileUploaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  className?: string;
  activeDownloads?: ActiveDownload[];
  onRemoveDownload?: (id: string) => void;
}

export default function PDFFileUploader({
  uploadedFiles,
  keywordMappings,
  onFilesChange,
  className = '',
  activeDownloads = [],
  onRemoveDownload,
}: PDFFileUploaderProps) {
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFiles = (files: FileList) => {
    const validFiles: File[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        // Prevent duplicate file uploads in list
        if (!uploadedFiles.some(f => f.name === file.name)) {
          validFiles.push(file);
        }
      }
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
      </div>

      {/* Uploaded Files Manager */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold font-display text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <span>Uploaded & Remote PDFs (ملفات الـ PDF المدرجة)</span>
            <span className="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border border-emerald-200 dark:border-emerald-800/60">
              {uploadedFiles.length + activeDownloads.filter(d => d.status !== 'failed').length} files
            </span>
          </h3>
          {uploadedFiles.length > 0 && (
            <button
              onClick={() => onFilesChange([])}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors flex items-center gap-1 cursor-pointer font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Files</span>
            </button>
          )}
        </div>

        {/* Scrollable file manager */}
        <div className="glass-panel-light border border-slate-200 dark:border-slate-800 rounded-2xl flex-1 flex flex-col min-h-[190px] max-h-[190px] overflow-y-auto p-3 gap-2 shadow-sm">
          {uploadedFiles.length === 0 && activeDownloads.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center text-slate-500 dark:text-slate-400">
              <File className="w-10 h-10 stroke-1 text-slate-400 dark:text-slate-500 mb-1" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No PDF files uploaded yet.</p>
            </div>
          ) : (
            <>
              {/* Active, Pending and Failed Remote Downloads */}
              {activeDownloads.map((dl) => (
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
                              جاري التحميل... {dl.progress}%
                            </span>
                          )}
                          {dl.status === 'pending' && (
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              في الانتظار...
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
                              فشل التحميل: {dl.error}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {dl.status === 'failed' && onRemoveDownload && (
                      <button
                        onClick={() => onRemoveDownload(dl.id)}
                        className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors p-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer flex-shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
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

              {/* Uploaded Local Files */}
              {uploadedFiles.map((file) => {
                const mappedKw = keywordMappings[file.name] || [];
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
                            {formatFileSize(file.size)}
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useRef } from 'react';
import { Upload, File, Trash2, AlertTriangle, CheckCircle, FileUp } from 'lucide-react';
import { KeywordMapping } from '../types';

interface PDFFileUploaderProps {
  uploadedFiles: File[];
  keywordMappings: KeywordMapping;
  onFilesChange: (newFiles: File[]) => void;
  className?: string;
}

export default function PDFFileUploader({
  uploadedFiles,
  keywordMappings,
  onFilesChange,
  className = '',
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
        <h3 className="text-md font-semibold font-display text-slate-100 flex items-center gap-2">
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
              ? 'border-[#10b981] bg-[#10b981]/10 shadow-lg shadow-emerald-500/5'
              : 'border-white/10 hover:border-white/20 bg-white/5'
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
          <p className="font-medium text-sm text-slate-200">
            Click to upload or drag PDFs
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-[240px] mx-auto">
            You can select and process multiple PDF files simultaneously.
          </p>
        </div>
      </div>

      {/* Uploaded Files Manager */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold font-display text-slate-300 flex items-center gap-2">
            <span>Uploaded & Remote PDFs (ملفات الـ PDF المدرجة)</span>
            <span className="bg-[#10b981]/20 text-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border border-emerald-500/10">
              {uploadedFiles.length} files
            </span>
          </h3>
          {uploadedFiles.length > 0 && (
            <button
              onClick={() => onFilesChange([])}
              className="text-xs text-slate-400 hover:text-rose-400 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Files</span>
            </button>
          )}
        </div>

        {/* Scrollable file manager */}
        <div className="glass-panel-light border border-white/10 rounded-2xl flex-1 flex flex-col min-h-[190px] max-h-[190px] overflow-y-auto p-3 gap-2">
          {uploadedFiles.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center text-slate-500">
              <File className="w-10 h-10 stroke-1 text-slate-600 mb-1" />
              <p className="text-sm text-slate-400">No PDF files uploaded yet.</p>
            </div>
          ) : (
            uploadedFiles.map((file) => {
              const mappedKw = keywordMappings[file.name] || [];
              const isAligned = mappedKw.length > 0;
              
              return (
                <div
                  key={file.name}
                  className="bg-black/35 border border-white/10 hover:border-white/20 transition-all rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="p-2 bg-[#10b981]/10 rounded-lg text-[#10b981] flex-shrink-0">
                      <File className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-200 truncate font-mono">
                        {file.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-slate-400 font-mono">
                          {formatFileSize(file.size)}
                        </span>
                        <span className="text-slate-500">•</span>
                        {isAligned ? (
                          <span className="flex items-center gap-1 text-[11px] text-[#10b981]">
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span className="font-mono">{mappedKw.length} Keyword{mappedKw.length > 1 ? 's' : ''} mapped</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-[11px] text-amber-500">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>No keyword mapped</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  <button
                    onClick={() => handleRemoveFile(file.name)}
                    className="text-slate-500 hover:text-rose-400 transition-colors p-2 rounded-lg hover:bg-rose-500/5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

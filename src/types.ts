export interface SearchResult {
  id: string;
  filename: string;
  keyword: string;
  status: 'FOUND' | 'NOT FOUND' | 'NO KEYWORD' | 'LOAD ERROR';
  context: string;
  pageNumber?: number; // Visual enhancement: show which page the word was found on!
}

export interface KeywordMapping {
  [filename: string]: string[];
}

export interface SearchProgress {
  total: number;
  current: number;
  statusText: string;
  percentage: number;
}

export type AudioLanguage = 'ar' | 'en' | null;

export interface FileWithStatus {
  file: File;
  status: 'idle' | 'reading' | 'done' | 'error';
  mappedKeywords: string[];
}

export interface SearchSession {
  id: string;
  date: string;
  filenames: string[];
  keywords: string[];
  matchCount: number;
}

export type DownloadMode = 'auto' | 'browser' | 'server';

export interface ActiveDownload {
  id: string;
  url: string;
  name: string;
  status: 'pending' | 'downloading' | 'completed' | 'failed';
  progress: number;
  size?: number;
  error?: string;
  source?: 'server' | 'browser';
  errorCode?: string;
}

export interface DownloadBatchResult {
  totalSubmitted: number;
  uniqueSubmitted: number;
  duplicatesInBatch: number;
  alreadyExistingCount: number;
  queuedCount: number;
  retriedCount: number;
  success: boolean;
}


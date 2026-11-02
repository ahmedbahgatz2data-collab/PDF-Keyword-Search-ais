import * as XLSX from 'xlsx';
import { SearchResult } from '../types';

/**
 * Exports search results to a native Microsoft Excel (.xlsx) file.
 * CRITICAL: Explicitly forces every cell to be of type 'string' (t: 's') with '@' text formatting.
 * This guarantees that Excel never strips leading zeros (e.g. '014' will NOT become '14')
 * and never converts long numeric strings into scientific notation.
 */
export function exportResultsToExcel(
  results: SearchResult[],
  fileUrls: Record<string, string> = {},
  customFileName = 'Search_Results_Report.xlsx'
) {
  if (!results || results.length === 0) return;

  const headers = [
    'File Name (اسم الملف)',
    'Original URL (رابط المصدر)',
    'Keyword (الكلمة الدلالية)',
    'Status (الحالة)',
    'Page Number (رقم الصفحة)',
    'Matched Context (سياق المطابقة)'
  ];

  const rows = results.map(r => [
    String(r.filename || ''),
    String(fileUrls[r.filename] || ''),
    String(r.keyword !== undefined && r.keyword !== null ? r.keyword : ''),
    String(r.status || ''),
    String(r.pageNumber !== undefined && r.pageNumber !== null ? r.pageNumber : '-'),
    String(r.context ? r.context.replace(/\r?\n/g, ' ').replace(/\t/g, ' ').trim() : '-')
  ]);

  const aoaData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoaData);

  // Force all cells to explicit string type ('s') with text format ('@')
  // This prevents Microsoft Excel from auto-converting numeric-looking strings like '014' to number 14
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
  for (let R = range.s.r; R <= range.e.r; ++R) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cellRef = XLSX.utils.encode_cell({ r: R, c: C });
      if (ws[cellRef]) {
        ws[cellRef].t = 's'; // Force type: string
        ws[cellRef].z = '@'; // Force number format: text
        ws[cellRef].v = String(ws[cellRef].v ?? '');
      }
    }
  }

  // Adjust column widths for optimal display in Excel
  ws['!cols'] = [
    { wch: 32 }, // File Name
    { wch: 50 }, // URL
    { wch: 22 }, // Keyword
    { wch: 16 }, // Status
    { wch: 15 }, // Page Number
    { wch: 65 }  // Context
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Results');

  XLSX.writeFile(wb, customFileName);
}

/**
 * Exports search results to a tab-delimited text file (.txt).
 * Prepends UTF-8 BOM so Excel and text editors properly interpret Arabic/Unicode characters.
 */
export function exportResultsToTxt(
  results: SearchResult[],
  fileUrls: Record<string, string> = {},
  customFileName = 'results.txt'
) {
  if (!results || results.length === 0) return;

  let txtContent = `File Name\tOriginal URL\tKeyword\tStatus\tPage Number\tMatched Context\n`;

  results.forEach((r) => {
    const originalUrl = fileUrls[r.filename] || '';
    const safeContext = r.context ? r.context.replace(/\r?\n/g, ' ').replace(/\t/g, ' ').trim() : '-';
    const keywordStr = String(r.keyword !== undefined && r.keyword !== null ? r.keyword : '');
    txtContent += `${r.filename}\t${originalUrl}\t${keywordStr}\t${r.status}\t${r.pageNumber !== undefined ? r.pageNumber : '-'}\t${safeContext}\n`;
  });

  // UTF-8 BOM (\uFEFF) ensures Excel opens the text file with proper encoding
  const blob = new Blob(['\uFEFF' + txtContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = customFileName;
  link.click();
  URL.revokeObjectURL(url);
}

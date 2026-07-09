import * as pdfjsLib from 'pdfjs-dist';

// Set the worker source to the matching version CDN for reliable worker execution in all iframe/sandboxed environments
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

export interface PDFPageData {
  pageNumber: number;
  text: string;
}

/**
 * Extracts text page-by-page from a PDF File object.
 * @param file The PDF File object
 * @returns Array of page data containing page numbers and full text content, or null if loading fails
 */
export async function extractTextFromPDF(file: File): Promise<PDFPageData[] | null> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    // Load the document using the pdfjsLib library
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdfDoc = await loadingTask.promise;
    
    const pageNumbers = Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1);
    
    const pagesData = await Promise.all(
      pageNumbers.map(async (i) => {
        const page = await pdfDoc.getPage(i);
        const textContent = await page.getTextContent();
        
        // Map and join strings from text items, attempting to preserve lines
        let pageText = '';
        let lastY = -1;
        
        for (const itemObj of textContent.items) {
          const item = itemObj as any;
          if (item.transform) {
            const currentY = item.transform[5];
            if (lastY !== -1 && Math.abs(currentY - lastY) > 5) {
              pageText += '\n';
            }
            lastY = currentY;
          }
          if (item.str) {
            pageText += item.str + ' ';
          }
        }
          
        return {
          pageNumber: i,
          text: pageText,
        };
      })
    );
    
    return pagesData;
  } catch (error) {
    console.error(`Error parsing PDF ${file.name}:`, error);
    return null;
  }
}

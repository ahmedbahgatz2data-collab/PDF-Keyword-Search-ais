import * as pdfjsLib from 'pdfjs-dist';

// Set the worker source to the matching version CDN for reliable worker execution in all iframe/sandboxed environments
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

export interface PDFPageData {
  pageNumber: number;
  text: string;
}

/**
 * Extracts text page-by-page from a PDF File or Blob object.
 * @param file The PDF File or Blob object
 * @returns Array of page data containing page numbers and full text content, or null if loading fails
 */
export async function extractTextFromPDF(file: File | Blob): Promise<PDFPageData[] | null> {
  let pdfDoc: any = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    // Load the document using the pdfjsLib library
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    pdfDoc = await loadingTask.promise;
    
    const pagesData: PDFPageData[] = [];
    
    for (let i = 1; i <= pdfDoc.numPages; i++) {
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
      
      pagesData.push({
        pageNumber: i,
        text: pageText,
      });

      // Cleanup page resources
      try {
        page.cleanup();
      } catch (e) {}

      // Yield control to the main thread after every page to prevent UI freezing and allow pause/cancel events to register instantly
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    
    return pagesData;
  } catch (error) {
    const fileName = (file as any).name || 'PDF Document';
    console.error(`Error parsing PDF ${fileName}:`, error);
    return null;
  } finally {
    if (pdfDoc) {
      try {
        await pdfDoc.destroy();
      } catch (e) {}
    }
  }
}

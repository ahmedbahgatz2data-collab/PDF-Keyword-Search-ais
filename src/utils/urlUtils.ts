/**
 * Utility functions for URL validation, filename extraction, and deduplication
 * for remote PDF loading and scraping.
 * URLs are strictly preserved as-is without altering cases, paths, query parameters, or protocols.
 */

/**
 * Returns trimmed URL as-is without modifying or stripping path tokens, case, or query params.
 */
export function normalizePdfUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  return rawUrl.trim();
}

/**
 * Extracts the file name from a URL path if available.
 */
export function getFilenameFromUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    const segments = urlObj.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      const last = decodeURIComponent(segments[segments.length - 1]);
      if (last) {
        return last;
      }
    }
  } catch {
    const segments = url.split('/').filter(Boolean);
    if (segments.length > 0) {
      const last = segments[segments.length - 1].split('?')[0].split('#')[0];
      if (last) return decodeURIComponent(last);
    }
  }
  return '';
}

/**
 * Deduplicates an array of URLs within a single batch.
 * Compares URLs strictly as-is (trimmed), preserving characters, casing, and query/path exactness.
 * Returns unique URLs (as-is) and count of duplicates in the batch.
 */
export function deduplicateUrls(urls: string[]): { uniqueUrls: string[]; duplicatesCount: number } {
  const seen = new Set<string>();
  const uniqueUrls: string[] = [];
  let duplicatesCount = 0;

  for (const raw of urls) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (seen.has(trimmed)) {
      duplicatesCount++;
    } else {
      seen.add(trimmed);
      uniqueUrls.push(trimmed);
    }
  }

  return { uniqueUrls, duplicatesCount };
}

import express from 'express';
import path from 'path';

// Lazy load got-scraping to prevent require of ESM issues in bundled environments
let gotScraping: any = null;
async function initGotScraping() {
  if (!gotScraping) {
    try {
      const mod = await import('got-scraping');
      gotScraping = mod.gotScraping;
    } catch (e) {
      console.error("Failed to load got-scraping:", e);
    }
  }
  return gotScraping;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// Increase payload size just in case
app.use(express.json({ limit: '50mb' }));

// Health Check API
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Helper to verify a buffer actually contains PDF bytes (within first 1024 bytes)
function isValidPdfBuffer(buffer: Buffer, contentType?: string): boolean {
  if (!buffer || buffer.length < 5) return false;
  const headerSlice = buffer.subarray(0, Math.min(1024, buffer.length)).toString('ascii');
  if (headerSlice.includes('%PDF-')) return true;
  if (contentType && contentType.toLowerCase().includes('application/pdf')) {
    return buffer.length > 100 && !headerSlice.toLowerCase().includes('<html');
  }
  return false;
}

// Helper to detect network/connect errors where a fallback fetch on the same server IP won't help
function isUnreachableNetworkError(err: any): boolean {
  const code = String(err?.code || err?.cause?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  const networkCodes = new Set([
    'ETIMEDOUT',
    'ESOCKETTIMEDOUT',
    'ERR_PROXY_TUNNEL',
    'ECONNREFUSED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN'
  ]);
  if (networkCodes.has(code)) return true;
  return (
    msg.includes('proxy tunnel timed out') ||
    msg.includes('timeout awaiting') ||
    msg.includes('connect etimedout') ||
    msg.includes('econnrefused') ||
    msg.includes('ehostunreach') ||
    msg.includes('enetunreach') ||
    msg.includes('getaddrinfo enotfound')
  );
}

// Extract clean filename from Content-Disposition or URL path
function extractFilename(finalHeaders: Record<string, any>, currentUrl: string): string {
  const contentDisposition = finalHeaders['content-disposition'] || finalHeaders['Content-Disposition'];
  if (contentDisposition && typeof contentDisposition === 'string') {
    // Support RFC 5987 UTF-8 filename*=UTF-8''...
    const utf8Match = contentDisposition.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;\n]+)/);
    if (utf8Match && utf8Match[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim().replace(/['"]/g, ''));
        if (decoded) return decoded.replace(/[/\\:*?"<>|]/g, '_');
      } catch (e) {}
    }
    const match = contentDisposition.match(/filename\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\n]+))/i);
    const rawName = match?.[1] || match?.[2] || match?.[3];
    if (rawName && rawName.trim()) {
      return rawName.trim().replace(/[/\\:*?"<>|]/g, '_');
    }
  }

  try {
    const urlObj = new URL(currentUrl);
    const segments = urlObj.pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1];
    if (lastSegment) {
      const decoded = decodeURIComponent(lastSegment).replace(/[/\\:*?"<>|]/g, '_');
      if (decoded.toLowerCase().endsWith('.pdf')) {
        return decoded;
      }
      return `${decoded}.pdf`;
    }
  } catch (e) {}

  return 'document.pdf';
}

// Advanced Redirect Scraper and Stealth PDF Fetcher
app.post('/api/fetch-pdf', async (req, res) => {
  const { url, stealth, timeoutMs } = req.body;

  if (!url || typeof url !== 'string') {
    return res.status(400).json({
      success: false,
      errorCode: 'INVALID_URL',
      error: 'Target URL is required.'
    });
  }

  const trimmedUrl = url.trim();
  let parsedInitial: URL;
  try {
    parsedInitial = new URL(trimmedUrl);
  } catch {
    return res.status(400).json({
      success: false,
      errorCode: 'INVALID_URL',
      error: 'Invalid URL format.'
    });
  }

  if (parsedInitial.protocol !== 'http:' && parsedInitial.protocol !== 'https:') {
    return res.status(400).json({
      success: false,
      errorCode: 'INVALID_URL',
      error: 'Only http:// and https:// URLs are supported.'
    });
  }

  // Clamp timeouts cleanly (fast connect fail, generous transfer window)
  const requestTimeoutMs = Math.min(Math.max(Number(timeoutMs) || 30000, 5000), 60000);
  const connectTimeoutMs = Math.min(10000, requestTimeoutMs);

  const logs: string[] = [];
  const addLog = (msg: string) => {
    logs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
  };

  let errorCode = 'FETCH_ERROR';
  let httpStatus: number | undefined;

  try {
    addLog(`Initiating fetch request on backend...`);
    addLog(`Target: ${trimmedUrl}`);
    addLog(`Stealth Mode: ${stealth ? 'ENABLED 🛡️' : 'DISABLED ⚠️'} | Timeout: ${Math.round(requestTimeoutMs / 1000)}s`);

    let currentUrl = trimmedUrl;
    let finalBuffer: Buffer | null = null;
    let finalHeaders: Record<string, any> = {};
    const maxHops = 10;
    let hop = 0;

    while (hop < maxHops) {
      hop++;
      addLog(`Hop ${hop}: Attempting to fetch URL: ${currentUrl}`);

      let origin = '';
      try {
        const parsed = new URL(currentUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          errorCode = 'INVALID_URL';
          throw new Error(`Unsupported redirect protocol: ${parsed.protocol}`);
        }
        origin = parsed.origin;
      } catch (e: any) {
        if (errorCode === 'INVALID_URL') throw e;
      }

      let fetched = false;
      let shouldSkipStandardFallback = false;

      if (stealth) {
        const scraper = await initGotScraping();
        if (scraper) {
          // Try HTTP/2 first, then downgrade to HTTP/1.1 if protocol/TLS/403 issues occur (common on direct origin servers)
          for (const useHttp2 of [true, false]) {
            try {
              addLog(`Stealth fetch (${useHttp2 ? 'HTTP/2' : 'HTTP/1.1'})...`);
              const options: any = {
                url: currentUrl,
                http2: useHttp2,
                followRedirect: false,
                headerGeneratorOptions: {
                  browsers: ['chrome', 'edge'],
                  devices: ['desktop'],
                  operatingSystems: ['windows', 'macos']
                },
                headers: {
                  'Accept': 'application/pdf,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                  'Accept-Language': 'en-US,en;q=0.9',
                  'Upgrade-Insecure-Requests': '1',
                  'Cache-Control': 'no-cache',
                  ...(origin ? { 'Referer': origin + '/' } : {})
                },
                responseType: 'buffer',
                retry: { limit: 0 },
                timeout: {
                  connect: connectTimeoutMs,
                  secureConnect: connectTimeoutMs,
                  request: requestTimeoutMs
                }
              };

              const response = await scraper(options);
              httpStatus = response.statusCode;
              addLog(`Response Status (Stealth ${useHttp2 ? 'H2' : 'H1.1'}): ${response.statusCode}`);

              const isRedirect = response.statusCode >= 300 && response.statusCode < 400;
              const location = response.headers.location;

              if (isRedirect && location) {
                const nextUrl = new URL(location, currentUrl).href;
                addLog(`Redirect detected (HTTP ${response.statusCode}) -> ${nextUrl}`);
                currentUrl = nextUrl;
                fetched = true;
                break;
              }

              if (response.statusCode >= 400) {
                errorCode = response.statusCode === 403 || response.statusCode === 429 ? 'BLOCKED_OR_RATE_LIMITED' : 'HTTP_ERROR';
                // Try HTTP/1.1 on protocol/WAF/server errors only
                if (useHttp2 && (response.statusCode === 400 || response.statusCode === 403 || response.statusCode === 406 || response.statusCode >= 500)) {
                  addLog(`⚠️ HTTP ${response.statusCode} with HTTP/2, retrying with HTTP/1.1...`);
                  continue;
                }
                if (response.statusCode === 401 || response.statusCode === 404 || response.statusCode === 410) {
                  shouldSkipStandardFallback = true;
                }
                throw new Error(`Server returned HTTP Error Status: ${response.statusCode}`);
              }

              finalBuffer = response.rawBody || response.body;
              finalHeaders = response.headers || {};
              fetched = true;
              break;
            } catch (stealthErr: any) {
              const unreachable = isUnreachableNetworkError(stealthErr);
              addLog(`⚠️ Stealth (${useHttp2 ? 'H2' : 'H1.1'}) failed: ${stealthErr.message || stealthErr}`);
              if (unreachable) {
                // Don't waste time retrying HTTP/1.1 or standard fetch against an unreachable/blocked host IP
                errorCode = 'NETWORK_TIMEOUT';
                shouldSkipStandardFallback = true;
                const targetHost = origin || currentUrl;
                const codeLabel = stealthErr?.code || 'TIMEOUT';
                throw new Error(`Host ${targetHost} is unreachable from the server (${codeLabel}); try direct browser download mode.`);
              }
              if (shouldSkipStandardFallback) {
                throw stealthErr;
              }
              if (!useHttp2) {
                addLog(`Falling back to standard fetch...`);
              }
            }
          }

          if (fetched) {
            if (finalBuffer) break;
            continue; // redirect hop
          }
        } else {
          addLog(`Stealth Engine (got-scraping) unavailable, using standard fetch...`);
        }
      }

      if (!fetched && !shouldSkipStandardFallback) {
        addLog(`Performing standard HTTP fetch (timeout ${Math.round(requestTimeoutMs / 1000)}s)...`);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);

        try {
          const response = await fetch(currentUrl, {
            method: 'GET',
            redirect: 'manual',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept': 'application/pdf,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9',
              ...(origin ? { 'Referer': origin + '/' } : {})
            },
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          httpStatus = response.status;
          addLog(`Response Status (Standard): ${response.status}`);

          const isRedirect = response.status >= 300 && response.status < 400;
          const location = response.headers.get('location');

          if (isRedirect && location) {
            const nextUrl = new URL(location, currentUrl).href;
            addLog(`Redirect detected (HTTP ${response.status}) -> ${nextUrl}`);
            currentUrl = nextUrl;
            continue;
          }

          if (response.status >= 400) {
            errorCode = response.status === 403 || response.status === 429 ? 'BLOCKED_OR_RATE_LIMITED' : 'HTTP_ERROR';
            throw new Error(`Server returned HTTP Error Status: ${response.status}`);
          }

          const arrayBuffer = await response.arrayBuffer();
          finalBuffer = Buffer.from(arrayBuffer);

          finalHeaders = {};
          response.headers.forEach((value, key) => {
            finalHeaders[key] = value;
          });
          break;
        } catch (fetchErr: any) {
          clearTimeout(timeoutId);
          if (fetchErr.name === 'AbortError' || isUnreachableNetworkError(fetchErr)) {
            errorCode = 'NETWORK_TIMEOUT';
            throw new Error(`Connection timed out after ${Math.round(requestTimeoutMs / 1000)}s (server IP may be blocked or host is slow).`);
          }
          throw fetchErr;
        }
      }
    }

    if (!finalBuffer || finalBuffer.length === 0) {
      errorCode = 'EMPTY_BODY';
      throw new Error('The requested URL returned empty content.');
    }

    const contentType = String(finalHeaders['content-type'] || finalHeaders['Content-Type'] || '');
    if (!isValidPdfBuffer(finalBuffer, contentType)) {
      errorCode = 'NOT_A_PDF';
      throw new Error(`URL did not return a valid PDF document (Content-Type: ${contentType || 'unknown'}).`);
    }

    addLog(`Success! Valid PDF fetched. Size: ${finalBuffer.length} bytes.`);

    const filename = extractFilename(finalHeaders, currentUrl);
    const pdfBase64 = finalBuffer.toString('base64');

    res.json({
      success: true,
      logs,
      filename,
      pdfBase64,
      size: finalBuffer.length
    });

  } catch (err: any) {
    const isExpectedUpstreamError = new Set([
      'NETWORK_TIMEOUT',
      'BLOCKED_OR_RATE_LIMITED',
      'HTTP_ERROR',
      'NOT_A_PDF',
      'EMPTY_BODY',
      'INVALID_URL'
    ]).has(errorCode);

    if (isExpectedUpstreamError) {
      console.warn(`[Fetch PDF] Upstream ${errorCode}:`, err?.message || err);
    } else {
      console.error('Fetch PDF Error:', err?.message || err);
    }

    addLog(`❌ Error (${errorCode}): ${err.message || err}`);
    const statusCode = errorCode === 'NETWORK_TIMEOUT' ? 504 : httpStatus && httpStatus >= 400 ? 502 : 500;
    res.status(statusCode).json({
      success: false,
      errorCode,
      httpStatus,
      error: err.message || 'An error occurred while fetching the PDF.',
      logs
    });
  }
});

// Start the server
async function startServer() {
  const isProduction = process.env.NODE_ENV === "production";

  console.log("---------------- [Stealth Server] Startup Environment Diagnostics ----------------");
  console.log(`NODE_ENV:      ${process.env.NODE_ENV}`);
  console.log(`process.cwd(): ${process.cwd()}`);
  console.log(`isProduction:  ${isProduction}`);
  console.log("---------------------------------------------------------------------------------");

  if (!isProduction) {
    console.log("Mounting Vite dev middleware...");
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Resolve distPath from APP_DIST_PATH (used by Electron) or relative to process.cwd()
    const distPath = process.env.APP_DIST_PATH || path.join(process.cwd(), 'dist');

    console.log(`Serving static production files from: ${distPath}`);
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`[Stealth Server] Running on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} in ${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'} mode`);
  });
}

startServer();

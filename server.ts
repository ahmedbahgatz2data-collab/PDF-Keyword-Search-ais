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
const PORT = 3000;

// Increase payload size just in case
app.use(express.json({ limit: '50mb' }));

// Health Check API
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Advanced Redirect Scraper and Stealth PDF Fetcher
app.post('/api/fetch-pdf', async (req, res) => {
  const { url, stealth } = req.body;

  if (!url) {
    return res.status(400).json({ success: false, error: 'Target URL is required.' });
  }

  const logs: string[] = [];
  const addLog = (msg: string) => {
    logs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
  };

  try {
    addLog(`Initiating fetch request on backend...`);
    addLog(`Target: ${url}`);
    addLog(`Stealth Mode: ${stealth ? 'ENABLED 🛡️' : 'DISABLED ⚠️'}`);

    let currentUrl = url;
    let finalBuffer: Buffer | null = null;
    let finalHeaders: any = {};
    const maxHops = 10;
    let hop = 0;

    while (hop < maxHops) {
      hop++;
      addLog(`Hop ${hop}: Attempting to fetch URL: ${currentUrl}`);

      let origin = '';
      try {
        const parsed = new URL(currentUrl);
        origin = parsed.origin;
      } catch (e) {}

      let fetchedWithStealth = false;

      if (stealth) {
        try {
          const scraper = await initGotScraping();
          if (!scraper) {
            throw new Error('Stealth Engine (got-scraping) could not be initialized on the server.');
          }

          addLog(`Configuring anti-fingerprinting profile (Chrome/Edge, Windows/MacOS)...`);
          
          const options: any = {
            url: currentUrl,
            http2: true,
            followRedirect: false,
            headerGeneratorOptions: {
              browsers: ['chrome', 'edge'],
              devices: ['desktop'],
              operatingSystems: ['windows', 'macos']
            },
            headers: {
              'Accept-Language': 'en-US,en;q=0.9',
              'Upgrade-Insecure-Requests': '1',
              'Cache-Control': 'max-age=0',
              ...(origin ? { 'Referer': origin + '/' } : {})
            },
            responseType: 'buffer',
            retry: { limit: 0 }, // prevent hanging on bad connections
            timeout: {
              request: 15000 // 15 seconds timeout
            }
          };

          const response = await scraper(options);
          addLog(`Response Status (Stealth): ${response.statusCode}`);

          const isRedirect = response.statusCode >= 300 && response.statusCode < 400;
          const location = response.headers.location;

          if (isRedirect && location) {
            const nextUrl = new URL(location, currentUrl).href;
            addLog(`Redirect detected (HTTP ${response.statusCode}) -> Redirecting to: ${nextUrl}`);
            currentUrl = nextUrl;
            continue;
          }

          if (response.statusCode >= 400) {
            throw new Error(`Server returned HTTP Error Status: ${response.statusCode}`);
          }

          finalBuffer = response.rawBody || response.body;
          finalHeaders = response.headers;
          fetchedWithStealth = true;
          break;
        } catch (stealthErr: any) {
          addLog(`⚠️ Stealth fetch failed or timed out: ${stealthErr.message || stealthErr}. Falling back to standard fetch...`);
        }
      }

      if (!stealth || !fetchedWithStealth) {
        // Non-stealth mode (standard fetch)
        addLog(`Performing standard HTTP fetch with timeout...`);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 seconds timeout

        try {
          const response = await fetch(currentUrl, {
            method: 'GET',
            redirect: 'manual', // manual redirect tracking so we can show logs
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'application/pdf, */*',
              ...(origin ? { 'Referer': origin + '/' } : {})
            },
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          addLog(`Response Status: ${response.status}`);

          const isRedirect = response.status >= 300 && response.status < 400;
          const location = response.headers.get('location');

          if (isRedirect && location) {
            const nextUrl = new URL(location, currentUrl).href;
            addLog(`Redirect detected (HTTP ${response.status}) -> Redirecting to: ${nextUrl}`);
            currentUrl = nextUrl;
            continue;
          }

          if (response.status >= 400) {
            throw new Error(`Server returned HTTP Error Status: ${response.status}`);
          }

          const arrayBuffer = await response.arrayBuffer();
          finalBuffer = Buffer.from(arrayBuffer);
          
          // Convert headers to plain object
          response.headers.forEach((value, key) => {
            finalHeaders[key] = value;
          });
          break;
        } catch (fetchErr: any) {
          clearTimeout(timeoutId);
          if (fetchErr.name === 'AbortError') {
            throw new Error('Standard fetch timed out after 15 seconds.');
          }
          throw fetchErr;
        }
      }
    }

    if (!finalBuffer || finalBuffer.length === 0) {
      throw new Error('The requested URL returned empty or invalid content.');
    }

    addLog(`Success! PDF fetched. Size: ${finalBuffer.length} bytes.`);

    // Extract filename
    let filename = 'document.pdf';
    const contentDisposition = finalHeaders['content-disposition'] || finalHeaders['Content-Disposition'];
    if (contentDisposition && typeof contentDisposition === 'string') {
      const match = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
      if (match && match[1]) {
        filename = match[1].replace(/['"]/g, '');
      }
    } else {
      // Try to parse from final url
      try {
        const urlObj = new URL(currentUrl);
        const lastSegment = urlObj.pathname.split('/').pop();
        if (lastSegment && lastSegment.toLowerCase().endsWith('.pdf')) {
          filename = decodeURIComponent(lastSegment);
        }
      } catch (e) {}
    }

    const pdfBase64 = finalBuffer.toString('base64');

    res.json({
      success: true,
      logs,
      filename,
      pdfBase64,
      size: finalBuffer.length
    });

  } catch (err: any) {
    console.error('Fetch PDF Error:', err);
    addLog(`❌ Error: ${err.message || err}`);
    res.status(500).json({
      success: false,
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
    // Resolve distPath relative to process.cwd() (handles both running server.ts directly or from a bundled location)
    const distPath = path.join(process.cwd(), 'dist');

    console.log(`Serving static production files from: ${distPath}`);
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Stealth Server] Running on http://localhost:${PORT} in ${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'} mode`);
  });
}

startServer();

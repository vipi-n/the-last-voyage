import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROJECT_DIR = path.resolve(new URL('..', import.meta.url).pathname);
const OUT_DIR = path.join(PROJECT_DIR, 'screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const PORT = 4175;
const BASE_URL = `http://127.0.0.1:${PORT}/`;

function resolveChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function startPreviewServer() {
  const proc = spawn(
    path.join(PROJECT_DIR, 'node_modules/.bin/vite'),
    ['preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: PROJECT_DIR,
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview server timeout')), 15000);
    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.includes(String(PORT))) {
        clearTimeout(timeout);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });
    proc.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Preview server exited early with code ${code}`));
    });
  });
}

async function run() {
  const server = await startPreviewServer();
  const consoleErrors = [];
  const pageErrors = [];

  let browser;
  try {
    const executablePath = resolveChromeExecutable();
    const launchOptions = {
      headless: true,
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--enable-unsafe-swiftshader',
        '--window-size=1920,1080'
      ]
    };
    if (executablePath) {
      launchOptions.executablePath = executablePath;
    }

    browser = await chromium.launch(launchOptions);

    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto(`${BASE_URL}?t=2.0&paused=1&hideUI=1`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__VOYAGE__), { timeout: 15000 });
    await page.waitForTimeout(350);

    const checkpoints = [
      { t: 5.0, file: '01_t05s_stern_nearby_closeup.png' },
      { t: 13.5, file: '02_t13s_broadside_nearby_waterline.png' },
      { t: 19.5, file: '03_t19s_prow_figurehead_nearby.png' },
      { t: 24.5, file: '04_t24s_decks_sails_nearby.png' },
      { t: 31.2, file: '05_t31s_hero_swell_impact.png' },
      { t: 44.2, file: '06_t44s_back_sunset_horizon.png' }
    ];

    const report = {
      capturedAt: new Date().toISOString(),
      viewport: '1920x1080',
      quality: 'high',
      checkpoints: [],
      realtimeFps: null,
      consoleErrors,
      pageErrors
    };

    for (const cp of checkpoints) {
      const stats = await page.evaluate((sec) => {
        window.__VOYAGE__.setCleanCapture(true);
        window.__VOYAGE__.setPaused(true);
        window.__VOYAGE__.seek(sec);
        return window.__VOYAGE__.getStats();
      }, cp.t);

      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

      await page.screenshot({ path: path.join(OUT_DIR, cp.file), type: 'png' });
      report.checkpoints.push({ file: cp.file, ...stats });
      console.log(
        `Captured ${cp.file} | pitch=${stats.shipPitchDeg.toFixed(2)}° roll=${stats.shipRollDeg.toFixed(2)}°`
      );
    }

    await page.evaluate(() => {
      window.__VOYAGE__.setCleanCapture(false);
      window.__VOYAGE__.seek(44.5);
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: path.join(OUT_DIR, '07_clean_sunset_final_1920x1080.png'), type: 'png' });

    const fpsResult = await page.evaluate(async () => {
      window.__VOYAGE__.setCleanCapture(true);
      window.__VOYAGE__.seek(4.0);
      window.__VOYAGE__.setPaused(false);
      let frames = 0;
      const start = performance.now();
      return await new Promise((resolve) => {
        const tick = () => {
          frames++;
          const elapsed = performance.now() - start;
          if (elapsed >= 2500) {
            window.__VOYAGE__.setPaused(true);
            resolve({
              fps: (frames * 1000) / elapsed,
              frames,
              elapsedMs: elapsed
            });
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      });
    });

    report.realtimeFps = Number(fpsResult.fps.toFixed(1));
    fs.writeFileSync(path.join(OUT_DIR, 'qa_report.json'), JSON.stringify(report, null, 2));

    console.log(`\nLive 1920x1080 FPS: ${report.realtimeFps} FPS`);
    console.log(`Console Errors: ${consoleErrors.length} | Page Errors: ${pageErrors.length}`);
    if (consoleErrors.length) console.error('Console errors:', consoleErrors);
    if (pageErrors.length) console.error('Page errors:', pageErrors);
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

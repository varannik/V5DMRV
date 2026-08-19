/**
 * Isometric Certify UI Automator
 *
 * Headless browser worker that drives Isometric Certify's "Create new project"
 * UI on behalf of MinRV. This is necessary because Isometric's public API has
 * **no `POST /mrv/v0/projects`** endpoint as of 2026-05; only `GET /projects`.
 * (See `Backend/docs/isometric-endpoint-matrix.md` and the absence of any
 * `createCertifyProject` method in `Backend/service/isometricApiClient.js`.)
 *
 * The automator is intentionally:
 *   • Opt-in (controlled by `CERTIFY_AUTO_CREATE_ENABLED=true`).
 *   • Best-effort (any failure falls back to the existing deep-link handoff —
 *     never blocks project creation).
 *   • Stateless (one fresh browser per job — no cookie/session sharing).
 *   • Fail-fast (60s page nav timeout, 90s total job timeout).
 *
 * Selectors are written defensively: each step tries several locator strategies
 * (label-text, placeholder, role, data-testid) so small UI tweaks don't
 * immediately break the worker. When something does break, the screenshot
 * + step log written to `Backend/logs/certify-automator/` makes the new
 * selectors trivial to capture.
 *
 * Configuration (all via env vars; missing creds → automator is a no-op):
 *   CERTIFY_AUTO_CREATE_ENABLED  "true" to enable; defaults to false
 *   CERTIFY_LOGIN_URL            e.g. https://registry.sandbox.isometric.com/login
 *   CERTIFY_CREATE_URL           e.g. https://registry.sandbox.isometric.com/account/certify
 *   CERTIFY_LOGIN_EMAIL          shared MinRV-org Isometric login
 *   CERTIFY_LOGIN_PASSWORD       password (or app-password if MFA used)
 *   CERTIFY_AUTOMATOR_HEADFUL    "true" to launch a visible browser (debugging only)
 *   CERTIFY_AUTOMATOR_LOG_DIR    log + screenshot dir (defaults to ./logs/certify-automator)
 */

import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import logger from '../logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lazy-load puppeteer so importing this file doesn't pay the boot cost
// every time the server starts. Only the first call pays it.
let _puppeteerPromise = null;
const loadPuppeteer = async () => {
  if (!_puppeteerPromise) {
    _puppeteerPromise = import('puppeteer').then((m) => m.default || m);
  }
  return _puppeteerPromise;
};

const isEnabled = () =>
  String(process.env.CERTIFY_AUTO_CREATE_ENABLED || '').toLowerCase() === 'true';

const getConfig = () => ({
  loginUrl:
    process.env.CERTIFY_LOGIN_URL ||
    'https://registry.sandbox.isometric.com/login',
  createUrl:
    process.env.CERTIFY_CREATE_URL ||
    'https://registry.sandbox.isometric.com/account/certify',
  email: process.env.CERTIFY_LOGIN_EMAIL || '',
  password: process.env.CERTIFY_LOGIN_PASSWORD || '',
  headful: String(process.env.CERTIFY_AUTOMATOR_HEADFUL || '').toLowerCase() === 'true',
  logDir:
    process.env.CERTIFY_AUTOMATOR_LOG_DIR ||
    path.resolve(__dirname, '..', 'logs', 'certify-automator'),
  navTimeoutMs: Number(process.env.CERTIFY_NAV_TIMEOUT_MS || 60_000),
  totalTimeoutMs: Number(process.env.CERTIFY_TOTAL_TIMEOUT_MS || 90_000),
});

/** True when env is configured enough to attempt automation. */
export const isAutomatorReady = () => {
  const cfg = getConfig();
  return isEnabled() && !!cfg.email && !!cfg.password;
};

const ensureLogDir = async (dir) => {
  try { await fs.mkdir(dir, { recursive: true }); } catch { /* best-effort */ }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Try several Puppeteer locators in order; the first hit wins.
 * Returns the matching ElementHandle or null.
 */
const findFirst = async (page, locators, timeoutMs = 8_000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (const loc of locators) {
      try {
        if (loc.kind === 'selector') {
          const el = await page.$(loc.value);
          if (el) return el;
        } else if (loc.kind === 'role') {
          // Prefer the new locator API when available (Puppeteer 22+).
          if (typeof page.locator === 'function') {
            try {
              const handle = await page.locator(`role=${loc.value}`).waitHandle({ timeout: 500 });
              if (handle) return handle;
            } catch { /* try next */ }
          }
        } else if (loc.kind === 'text') {
          // ::-p-text() pierces shadow DOM and is built into Puppeteer 22+.
          const el = await page.$(`::-p-text(${loc.value})`);
          if (el) return el;
        } else if (loc.kind === 'xpath') {
          const matches = await page.$$(`::-p-xpath(${loc.value})`);
          if (matches?.[0]) return matches[0];
        }
      } catch { /* swallow and try next */ }
    }
    await sleep(150);
  }
  return null;
};

const safeType = async (handle, value) => {
  if (!handle) return false;
  try {
    await handle.click({ clickCount: 3 }); // select existing text
    await handle.press('Backspace');
    await handle.type(value, { delay: 18 });
    return true;
  } catch (err) {
    return false;
  }
};

const safeClick = async (handle) => {
  if (!handle) return false;
  try { await handle.click(); return true; } catch { return false; }
};

const screenshot = async (page, dir, label) => {
  try {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `${ts}__${label}.png`);
    await page.screenshot({ path: file, fullPage: true });
    return file;
  } catch { return null; }
};

const writeRunLog = async (dir, runId, lines) => {
  try {
    await fs.appendFile(
      path.join(dir, `${runId}.log`),
      lines.map((l) => `[${new Date().toISOString()}] ${l}`).join('\n') + '\n'
    );
  } catch { /* best-effort */ }
};

/**
 * Drive the Certify "Create new project" wizard end-to-end.
 *
 * @param {object} draft
 * @param {string} draft.name
 * @param {string} [draft.description]
 * @param {string} [draft.countryCode]            ISO alpha-2 (e.g. 'US')
 * @param {string} [draft.countryName]            Full country name for fuzzy match
 * @param {string} [draft.pathwayLabel]           e.g. 'Mineralization'
 * @param {string} [draft.protocolName]           e.g. 'Open System Ex-situ Mineralization'
 * @param {Array<{name:string, required:boolean}>} [draft.modules]
 * @returns {Promise<{success:boolean, isometricProjectId?:string, supplierId?:string, screenshot?:string|null, error?:string}>}
 */
export const automateCreateCertifyProject = async (draft) => {
  if (!isAutomatorReady()) {
    return { success: false, error: 'automator_not_configured' };
  }

  const cfg = getConfig();
  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await ensureLogDir(cfg.logDir);

  const log = (msg) => {
    logger.info(`🤖 [certify-automator ${runId}] ${msg}`);
    void writeRunLog(cfg.logDir, runId, [msg]);
  };

  log(`Starting automated create — name="${draft.name}" pathway="${draft.pathwayLabel}" protocol="${draft.protocolName}"`);

  const puppeteer = await loadPuppeteer();
  let browser;
  let lastShot = null;

  // Wrap the whole thing in a hard timeout so a hung UI doesn't pin the
  // Node process indefinitely.
  const job = (async () => {
    browser = await puppeteer.launch({
      headless: cfg.headful ? false : 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
      ],
      defaultViewport: { width: 1366, height: 900 },
    });

    const page = await browser.newPage();
    page.setDefaultTimeout(cfg.navTimeoutMs);
    page.setDefaultNavigationTimeout(cfg.navTimeoutMs);
    await page.setUserAgent(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 MinRV-Automator/1.0'
    );

    // ---------------- LOGIN ----------------
    log(`Navigating to login: ${cfg.loginUrl}`);
    await page.goto(cfg.loginUrl, { waitUntil: 'domcontentloaded' });

    // If we're already authenticated (e.g. /login redirects to /account), skip.
    const url0 = page.url();
    if (!/\/login(\?|$|#|\/)/.test(url0)) {
      log(`Already authenticated (landed at ${url0})`);
    } else {
      const emailField = await findFirst(page, [
        { kind: 'selector', value: 'input[type="email"]' },
        { kind: 'selector', value: 'input[name="email"]' },
        { kind: 'selector', value: 'input[autocomplete="username"]' },
        { kind: 'selector', value: 'input[placeholder*="email" i]' },
      ]);
      if (!emailField) throw new Error('Could not find email field on login page');
      await safeType(emailField, cfg.email);

      // Some IDPs split email + password into two screens — try clicking
      // a "Continue" button first if there's no password field yet.
      const pwdFieldImmediate = await page.$('input[type="password"]');
      if (!pwdFieldImmediate) {
        const continueBtn = await findFirst(page, [
          { kind: 'text', value: 'Continue' },
          { kind: 'text', value: 'Next' },
          { kind: 'selector', value: 'button[type="submit"]' },
        ], 4_000);
        await safeClick(continueBtn);
        await sleep(800);
      }

      const pwdField = await findFirst(page, [
        { kind: 'selector', value: 'input[type="password"]' },
        { kind: 'selector', value: 'input[name="password"]' },
        { kind: 'selector', value: 'input[autocomplete="current-password"]' },
      ]);
      if (!pwdField) throw new Error('Could not find password field on login page');
      await safeType(pwdField, cfg.password);

      const loginBtn = await findFirst(page, [
        { kind: 'selector', value: 'button[type="submit"]' },
        { kind: 'text', value: 'Sign in' },
        { kind: 'text', value: 'Log in' },
      ]);
      if (!loginBtn) throw new Error('Could not find login submit button');

      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: cfg.navTimeoutMs }).catch(() => null),
        safeClick(loginBtn),
      ]);
      log(`Login submitted; landed at ${page.url()}`);

      // Detect MFA prompts so we can give a useful error.
      const mfaHit = await findFirst(page, [
        { kind: 'text', value: 'Two-factor' },
        { kind: 'text', value: 'verification code' },
        { kind: 'text', value: 'Enter your code' },
      ], 1_500);
      if (mfaHit) {
        lastShot = await screenshot(page, cfg.logDir, 'mfa-blocked');
        throw new Error('MFA prompt detected — automator cannot continue. Disable MFA on the service account or use an app-password if supported.');
      }
    }

    // ---------------- NAVIGATE TO CREATE WIZARD ----------------
    log(`Navigating to Certify create page: ${cfg.createUrl}`);
    await page.goto(cfg.createUrl, { waitUntil: 'domcontentloaded' });
    await sleep(800);

    const newProjectBtn = await findFirst(page, [
      { kind: 'text', value: '+ New project' },
      { kind: 'text', value: 'New project' },
      { kind: 'text', value: 'Create new project' },
      { kind: 'text', value: 'Create project' },
      { kind: 'role', value: 'button[name="New project"]' },
    ], 6_000);
    if (newProjectBtn) {
      log('Clicking "New project" button');
      await safeClick(newProjectBtn);
      await sleep(600);
    } else {
      log('No explicit New-Project button found — assuming wizard is already open');
    }

    // ---------------- STEP 1: PROJECT DETAILS ----------------
    log('Step 1 — filling project details');
    const titleField = await findFirst(page, [
      { kind: 'selector', value: 'input[name="title" i]' },
      { kind: 'selector', value: 'input[name="name" i]' },
      { kind: 'selector', value: 'input[placeholder*="title" i]' },
      { kind: 'selector', value: 'input[placeholder*="name" i]' },
    ]);
    await safeType(titleField, draft.name);

    if (draft.description) {
      const descField = await findFirst(page, [
        { kind: 'selector', value: 'textarea[name="description" i]' },
        { kind: 'selector', value: 'textarea[placeholder*="description" i]' },
        { kind: 'selector', value: 'textarea' },
      ], 3_000);
      if (descField) await safeType(descField, draft.description);
    }

    // Country — try a combobox / select first.
    if (draft.countryName || draft.countryCode) {
      const countryTrigger = await findFirst(page, [
        { kind: 'selector', value: 'input[name="country" i]' },
        { kind: 'selector', value: 'input[placeholder*="country" i]' },
        { kind: 'selector', value: 'button[role="combobox"][aria-label*="country" i]' },
      ], 4_000);
      if (countryTrigger) {
        await safeClick(countryTrigger);
        await sleep(300);
        await safeType(countryTrigger, draft.countryName || draft.countryCode);
        await sleep(500);
        const opt = await findFirst(page, [
          { kind: 'text', value: draft.countryName || draft.countryCode },
        ], 3_000);
        if (opt) await safeClick(opt);
      }
    }

    // Pathway tile.
    if (draft.pathwayLabel) {
      const pathwayTile = await findFirst(page, [
        { kind: 'text', value: draft.pathwayLabel },
      ], 4_000);
      if (pathwayTile) await safeClick(pathwayTile);
      else log(`Pathway tile "${draft.pathwayLabel}" not found — Certify may have changed wording`);
    }

    await safeClick(await findFirst(page, [
      { kind: 'text', value: 'Continue' },
      { kind: 'selector', value: 'button[type="submit"]' },
    ]));
    await sleep(700);

    // ---------------- STEP 2: PROTOCOL ----------------
    log('Step 2 — selecting protocol');
    if (draft.protocolName) {
      const protoRow = await findFirst(page, [
        { kind: 'text', value: draft.protocolName },
      ], 6_000);
      if (protoRow) await safeClick(protoRow);
      else log(`Protocol "${draft.protocolName}" not found — Certify may not have it yet`);
    }
    await safeClick(await findFirst(page, [
      { kind: 'text', value: 'Continue' },
    ]));
    await sleep(700);

    // ---------------- STEP 3: MODULES ----------------
    // Required modules are pre-checked by Certify; optional ones we add.
    log('Step 3 — confirming modules');
    if (Array.isArray(draft.modules)) {
      for (const m of draft.modules.filter((x) => !x.required)) {
        const row = await findFirst(page, [{ kind: 'text', value: m.name }], 1_500);
        if (row) await safeClick(row);
      }
    }
    await safeClick(await findFirst(page, [
      { kind: 'text', value: 'Continue' },
    ]));
    await sleep(700);

    // ---------------- STEP 4: SUMMARY → CREATE ----------------
    log('Step 4 — submitting');
    const createBtn = await findFirst(page, [
      { kind: 'text', value: 'Create project' },
      { kind: 'text', value: 'Create' },
    ]);
    if (!createBtn) throw new Error('Create button not found on summary step');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: cfg.navTimeoutMs }).catch(() => null),
      safeClick(createBtn),
    ]);

    // Certify usually redirects to /projects/<prj_id>/... after create.
    await sleep(1_500);
    const finalUrl = page.url();
    log(`Post-create URL: ${finalUrl}`);

    const idMatch = finalUrl.match(/\/(prj_[A-Za-z0-9]+)/);
    if (!idMatch) {
      lastShot = await screenshot(page, cfg.logDir, 'no-id-in-url');
      throw new Error(`Could not parse Certify project id from URL: ${finalUrl}`);
    }

    const isometricProjectId = idMatch[1];
    log(`✅ Certify project created: ${isometricProjectId}`);
    return { success: true, isometricProjectId };
  })();

  // ------------- Total job timeout wrapper -------------
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(
      () => reject(new Error(`Automator hard timeout after ${cfg.totalTimeoutMs}ms`)),
      cfg.totalTimeoutMs
    )
  );

  try {
    return await Promise.race([job, timeoutPromise]);
  } catch (err) {
    log(`❌ Automator failed: ${err.message}`);
    if (browser) {
      try {
        const pages = await browser.pages();
        const lastPage = pages[pages.length - 1];
        if (lastPage) lastShot = await screenshot(lastPage, cfg.logDir, 'failure');
      } catch { /* ignore */ }
    }
    return { success: false, error: err.message, screenshot: lastShot };
  } finally {
    if (browser) {
      try { await browser.close(); } catch { /* ignore */ }
    }
  }
};

export default { automateCreateCertifyProject, isAutomatorReady };

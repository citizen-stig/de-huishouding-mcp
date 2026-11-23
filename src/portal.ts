import type { Browser, BrowserContext, Page } from 'playwright-core';
import { launchBrowser } from './browser.js';
import { PortalError } from './errors.js';
import { extractNav, extractPage } from './extract.js';
import { pdfToText } from './pdf.js';
import type { ExtractOptions, NavEntry, PageContent } from './types.js';

export interface PortalConfig {
  baseUrl: string;
  username: string;
  password: string;
  headless?: boolean;
}

export interface Target {
  /** APEX page id (e.g. "1180") or menu name (e.g. "Mijn saldo"). */
  page?: string;
  /** Full portal URL, e.g. one returned by an earlier call. */
  url?: string;
}

const APP_ID = '610';
const LOGIN_PATH = '/apex/f?p=TPL:LOGIN_DESKTOP:::::TPL_APP:EPL';
/** Close the browser after this long without a tool call; the next call starts it again. */
const IDLE_CLOSE_MS = 10 * 60 * 1000;

export class Portal {
  private browser?: Browser;
  private ctx?: BrowserContext;
  private page?: Page;
  private session?: string;
  private nav?: NavEntry[];
  private docLinks = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();
  private idleTimer?: NodeJS.Timeout;
  /** Set once the portal rejects the credentials, so we never retry them and lock the account. */
  private authFailure?: string;

  constructor(private cfg: PortalConfig) {}

  /** Serialises all browser work: MCP clients may call tools concurrently. */
  run<T>(fn: (page: Page) => Promise<T>): Promise<T> {
    clearTimeout(this.idleTimer);
    const next = this.queue.then(async () => fn(await this.browserPage()));
    this.queue = next
      .catch(() => undefined)
      .then(() => {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(() => {
          this.queue = this.queue.then(() => this.close());
        }, IDLE_CLOSE_MS);
        this.idleTimer.unref();
      });
    return next;
  }

  private async browserPage(): Promise<Page> {
    if (this.authFailure) throw new PortalError(this.authFailure);
    if (this.browser && !this.browser.isConnected()) await this.close();
    if (this.page && !this.page.isClosed()) return this.page;
    this.browser ??= await launchBrowser(this.cfg.headless ?? true);
    this.ctx ??= await this.browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'nl-NL' });
    this.page = await this.ctx.newPage();
    this.page.setDefaultTimeout(30000);
    return this.page;
  }

  private isLoginPage(page: Page): boolean {
    return /p=(TPL|600:101)\b|LOGIN/i.test(page.url());
  }

  private async login(page: Page): Promise<void> {
    if (this.authFailure) throw new PortalError(this.authFailure);
    // Document links carry checksums bound to the old session.
    this.docLinks.clear();
    const changed = (detail: string) =>
      new PortalError(
        'The portal website looks different than expected, so it could not be read. The portal may have been updated; ' +
          'check that you can log in at ' + this.cfg.baseUrl + ' in a normal browser, and look for a newer version of this extension.',
        detail,
      );
    const resp = await page.goto(`${this.cfg.baseUrl}${LOGIN_PATH}`, { waitUntil: 'networkidle' });
    if (resp && resp.status() >= 500) throw new Error(`HTTP ${resp.status()} from the portal login page`);
    const userField = page.locator('#P101_USERNAME');
    const passField = page.locator('#P101_PASSWORD');
    if (!(await userField.count()) || !(await passField.count())) throw changed('Login form fields not found');
    await userField.fill(this.cfg.username);
    await passField.fill(this.cfg.password);
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.keyboard.press('Enter')]);
    if (this.isLoginPage(page) || (await passField.count()) > 0) {
      // The portal reports the reason in the address, base64-encoded in chunks.
      let err: string | null = null;
      try {
        const msg = new URL(page.url()).searchParams.get('notification_msg');
        if (msg) err = Buffer.from(msg.replace(/\.,?/g, ''), 'base64url').toString('utf8').replace(/<[^>]*>/g, ' ');
      } catch {
        // fall through to the on-page alert
      }
      err ??= await page.locator('.t-Alert, .a-Notification').first().textContent({ timeout: 2000 }).catch(() => null);
      this.authFailure =
        'The portal did not accept the username and password. Check them by logging in at ' + this.cfg.baseUrl +
        ' in a normal browser, then correct them in Claude Desktop under Settings > Extensions > de HuisHouding > Configure. ' +
        'No further login attempts will be made until the settings change, to avoid locking the account.' +
        (err?.trim() ? ` The portal said: "${err.replace(/\s+/g, ' ').trim().slice(0, 250)}"` : '');
      throw new PortalError(this.authFailure);
    }
    this.session = new URL(page.url()).searchParams.get('p')?.split(':')[2];
    if (!this.session) throw changed('No session id in the address after login: ' + page.url());
    this.nav = await extractNav(page);
  }

  private async ensureLoggedIn(page: Page): Promise<void> {
    if (this.session) return;
    await this.login(page);
  }

  private withSession(url: string): string {
    // Rewrite the session segment of f?p=APP:PAGE:SESSION:... to the live one.
    return url.replace(/([?&]p=[^:&]+:[^:&]*:)[^:&]*/, `$1${this.session}`);
  }

  private resolveTarget(t: Target): string {
    if (t.url) return this.withSession(t.url.startsWith('http') ? t.url : `${this.cfg.baseUrl}/apex/${t.url.replace(/^\/?apex\//, '')}`);
    if (!t.page) throw new PortalError('Provide either page or url');
    const byName = this.nav?.find((n) => n.name.toLowerCase() === t.page!.toLowerCase() || n.page === t.page);
    let app = APP_ID;
    let pg = byName?.page ?? t.page;
    if (pg.includes(':')) [app, pg] = pg.split(':');
    if (!byName && !/^\d+$/.test(pg)) {
      const fuzzy = this.nav?.filter((n) => n.name.toLowerCase().includes(t.page!.toLowerCase())) ?? [];
      if (fuzzy.length === 1) pg = fuzzy[0].page;
      else if (fuzzy.length > 1) throw new PortalError(`Ambiguous page name "${t.page}": ${fuzzy.map((f) => f.name).join(', ')}`);
      else throw new PortalError(`There is no portal page called "${t.page}". Use list_pages to see the available pages.`);
    }
    return `${this.cfg.baseUrl}/apex/f?p=${app}:${pg}:${this.session}:::::`;
  }

  /** Navigates to a target, re-authenticating once if the session has expired. */
  async goto(page: Page, target: Target): Promise<void> {
    await this.ensureLoggedIn(page);
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = this.resolveTarget(target);
      await page.goto(url, { waitUntil: 'networkidle' });
      if (!this.isLoginPage(page)) {
        await this.rememberDocLinks(page);
        return;
      }
      this.session = undefined;
      await this.login(page);
    }
    throw new PortalError('The portal keeps asking to log in again. Try again in a few minutes.');
  }

  private async rememberDocLinks(page: Page): Promise<void> {
    const links = await page.$$eval('a[href*="OPEN_DOC"]', (as) =>
      as.map((a) => (a.getAttribute('href') ?? '').match(/\('([^']+)'\)/)?.[1]?.replace(/&amp;/g, '&')).filter(Boolean),
    );
    for (const rel of links as string[]) {
      const id = rel.match(/AI_LADH_NR:(\d+)/)?.[1];
      if (id) this.docLinks.set(id, new URL(rel, page.url()).href);
    }
  }

  async listPages(): Promise<NavEntry[]> {
    return this.run(async (page) => {
      await this.ensureLoggedIn(page);
      return this.nav ?? [];
    });
  }

  async getPage(target: Target, opts: ExtractOptions & { pdfText: boolean; select?: Record<string, string> }): Promise<PageContent> {
    return this.run(async (page) => {
      await this.goto(page, target);
      if (opts.select) await this.applySelects(page, opts.select);
      return this.readCurrent(page, opts);
    });
  }

  private async applySelects(page: Page, select: Record<string, string>): Promise<void> {
    for (const [key, value] of Object.entries(select)) {
      const handle = await page.evaluateHandle(
        ({ key }) => {
          const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
          for (const s of document.querySelectorAll('select')) {
            const label = s.closest('.t-Form-fieldContainer')?.querySelector('.t-Form-label, label')?.textContent;
            if (s.id === key || norm(label) === norm(key)) return s;
          }
          return null;
        },
        { key },
      );
      const el = handle.asElement();
      if (!el) throw new PortalError(`This page has no filter called "${key}". The available filters are listed at the end of the page content.`);
      const chosen = await el.evaluate((s: HTMLSelectElement, value: string) => {
        const norm = (x: string) => x.replace(/\s+/g, ' ').trim().toLowerCase();
        const opt = [...s.options].find((o) => norm(o.text) === norm(value) || o.value === value) ?? [...s.options].find((o) => norm(o.text).includes(norm(value)));
        return opt ? opt.value : null;
      }, value);
      if (chosen === null) throw new PortalError(`The filter "${key}" has no option "${value}". Read the page without a filter to see the available options.`);
      await Promise.all([
        page.waitForLoadState('networkidle').catch(() => undefined),
        el.selectOption(chosen),
      ]);
      // APEX dynamic actions may submit the page or refresh regions; give both a chance to finish.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      await page.waitForLoadState('networkidle');
    }
  }

  private async readCurrent(page: Page, opts: ExtractOptions & { pdfText: boolean }): Promise<PageContent> {
    const content = await extractPage(page, opts);
    if (opts.pdfText) {
      for (const pdf of content.pdfs) {
        try {
          const { data } = await this.fetchBinary(pdf.url);
          pdf.text = await pdfToText(data);
        } catch (e) {
          pdf.error = String(e);
        }
      }
    }
    return content;
  }

  private async fetchBinary(url: string): Promise<{ data: Buffer; filename?: string; contentType?: string }> {
    const resp = await this.ctx!.request.get(this.withSession(url), { maxRedirects: 5, timeout: 60000 });
    if (!resp.ok()) throw new Error(`HTTP ${resp.status()} fetching ${url}`);
    const headers = resp.headers();
    const cd = headers['content-disposition'] ?? '';
    const fn = cd.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? cd.match(/filename="?([^";]+)"?/)?.[1];
    return { data: await resp.body(), filename: fn ? decodeURIComponent(fn) : undefined, contentType: headers['content-type'] };
  }

  /** Downloads a document by id (AI_LADH_NR) or URL. Ids must have been seen on a page in this session. */
  async getDocument(ref: { docId?: string; url?: string }): Promise<{ data: Buffer; filename?: string; contentType?: string }> {
    return this.run(async (page) => {
      await this.ensureLoggedIn(page);
      let url = ref.url;
      if (!url && ref.docId) url = this.docLinks.get(ref.docId);
      if (!url) throw new PortalError(`Unknown document id ${ref.docId}. Open the page listing it first (get_page / list_documents) so its link is known, then retry.`);
      const res = await this.fetchBinary(url);
      if (/text\/html/.test(res.contentType ?? '')) {
        // Session probably expired: log in again and retry once.
        this.session = undefined;
        await this.login(page);
        const retry = await this.fetchBinary(url);
        if (/text\/html/.test(retry.contentType ?? '')) {
          throw new PortalError('The portal session was renewed and the document link is no longer valid. Open the page that lists the document again (get_page / list_documents), then retry.');
        }
        return retry;
      }
      return res;
    });
  }

  async screenshot(target?: Target): Promise<Buffer> {
    return this.run(async (page) => {
      if (target && (target.page || target.url)) await this.goto(page, target);
      else await this.ensureLoggedIn(page);
      return page.screenshot({ fullPage: true, type: 'png' });
    });
  }

  async close(): Promise<void> {
    clearTimeout(this.idleTimer);
    await this.browser?.close().catch(() => undefined);
    this.browser = undefined;
    this.ctx = undefined;
    this.page = undefined;
    this.session = undefined;
  }
}

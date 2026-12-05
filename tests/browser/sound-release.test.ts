/**
 * The release the page's sound tables come from, read off the page.
 *
 * `tests/render/sound-priority.test.ts` pins the tables themselves.
 * This pins the other half, which no unit test can see: that the
 * settings store, the panel and the renderer are joined up, that a
 * stored choice is in force before the player touches anything, and
 * that **the voice does not move it** -- the voice is which sound
 * plays and the release is which sound wins a tick; they share the
 * music control and are two halves of it.
 *
 * And that the text and the graphics, which are not the sound at
 * all, move neither half.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import type { Browser } from 'playwright';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { serve } from '../../tools/dev/serve.mjs';
import { REPO } from '../helpers/fixtures.ts';

/** The port is assigned, never chosen: a number nobody picks cannot clash. */
let browser: Browser;
let server: Server;
let base = '';

beforeAll(async () => {
  server = (await serve(0, REPO)) as Server;
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const preinstalled = '/opt/pw-browsers/chromium';
  browser = await chromium.launch(
    existsSync(preinstalled)
      ? { executablePath: preinstalled,
          args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }
      : { args: ['--autoplay-policy=no-user-gesture-required'] },
  );
}, 120_000);

afterAll(async () => {
  await browser?.close();
  server?.close();
});

async function open(stored: Record<string, string>) {
  const page = await browser.newPage();
  await page.addInitScript((s) => {
    try {
      window.localStorage.setItem('prince.settings.v2', JSON.stringify(s));
    } catch { /* a private window: the defaults then, which is the point */ }
  }, { language: 'en', text: 'original', graphics: 'original',
       music: 'original', map: 'original', aspect: 'original-4-3', ...stored });
  await page.goto(`${base}/web/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => typeof (window as never as { __princeSoundRelease?: unknown })
      .__princeSoundRelease === 'function',
    null, { timeout: 30_000 },
  );
  return page;
}

const release = (page: Awaited<ReturnType<typeof open>>): Promise<string> =>
  page.evaluate(() => (window as never as
    { __princeSoundRelease: () => string }).__princeSoundRelease());

describe('the release the page plays', () => {
  it('is 1.0 when nothing was chosen', async () => {
    const page = await open({});
    expect(await release(page)).toBe('1.0');
    await page.close();
  }, 120_000);

  it('is 1.3 before the player touches anything, when that was stored', async () => {
    const page = await open({ music: '1.3' });
    // The sound is built behind the opening page, so the choice has to
    // survive the gesture that lets the page sound.
    await page.evaluate(() => (window as never as
      { __princeDismissOpening: () => void }).__princeDismissOpening());
    expect(await release(page)).toBe('1.3');
    await page.close();
  }, 120_000);

  it('follows the panel, both ways, with no reload', async () => {
    const page = await open({});
    const pick = async (value: string): Promise<void> => {
      await page.selectOption('#settings-fields #setting-music', value);
    };
    await pick('1.3');
    expect(await release(page)).toBe('1.3');
    await pick('original');
    expect(await release(page)).toBe('1.0');
    // The voice is the other half: it does not move the release.
    await pick('high-1.3');
    expect(await release(page)).toBe('1.3');
    await pick('high');
    expect(await release(page)).toBe('1.0');
    await page.close();
  }, 120_000);

  it('does not move when the text or the graphics do', async () => {
    // Loaded with 1.4's artwork, so the enhanced picture is the picture
    // half alone and moves without loading the page again.
    const page = await open({ music: '1.3', graphics: '1.4' });
    await page.selectOption('#settings-fields #setting-text', 'high');
    await page.selectOption('#settings-fields #setting-graphics', 'high-1.4');
    expect(await release(page)).toBe('1.3');
    await page.close();
  }, 120_000);

  it('reads a first-version store in this version\'s terms', async () => {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      try {
        window.localStorage.removeItem('prince.settings.v2');
        window.localStorage.setItem('prince.settings.v1', JSON.stringify({
          language: 'en', quality: 'high', graphics: '1.4', music: '1.3',
          map: 'original', aspect: 'original-4-3',
        }));
      } catch { /* a private window */ }
    });
    await page.goto(`${base}/web/index.html`, { waitUntil: 'load' });
    await page.waitForFunction('window.__princeReady === true', null, { timeout: 30_000 });
    const picked = await page.evaluate(() => ['text', 'graphics', 'music']
      .map((k) => (document.querySelector(`#opening-fields #setting-${k}`) as
        HTMLSelectElement | null)?.value));
    expect(picked).toEqual(['high', 'high-1.4', 'high-1.3']);
    expect(await release(page)).toBe('1.3');
    await page.close();
  }, 120_000);

  /**
   * Two older shapes of the store, under the same key: the artwork as a
   * menu of its own beside `graphics`, and `graphics: high`, the
   * enhanced picture over 1.0's artwork, which is offered no more.
   * Enhanced stays enhanced, and 1.4 stays 1.4.
   */
  it('folds the older graphics values into the one menu', async () => {
    const valueOf = async (stored: Record<string, string>): Promise<string> => {
      const page = await open(stored);
      const value = await page.evaluate(() => (document.querySelector(
        '#opening-fields #setting-graphics') as HTMLSelectElement).value);
      await page.close();
      return value;
    };
    expect(await valueOf({ graphics: 'high', artwork: '1.4' })).toBe('high-1.4');
    expect(await valueOf({ graphics: 'high', artwork: 'original' })).toBe('high-1.4');
    expect(await valueOf({ graphics: 'original', artwork: '1.4' })).toBe('1.4');
    expect(await valueOf({ graphics: 'original', artwork: 'original' })).toBe('original');
  }, 120_000);

  it('offers three graphics values, the enhanced one in 1.4 alone', async () => {
    const page = await open({});
    const offered = await page.evaluate(() => [...(document.querySelector(
      '#settings-fields #setting-graphics') as HTMLSelectElement).options]
      .map((o) => `${o.value}:${o.textContent}:${o.disabled ? 'off' : 'on'}`));
    expect(offered).toEqual([
      'original:As released (1.0):on', '1.4:Version 1.4:on', 'high-1.4:Enhanced (1.4):on',
    ]);
    await page.close();
  }, 120_000);

  /** Storage seeded once, not on every load, so a reload reads what was chosen. */
  async function seededOnce(graphics: string) {
    const page = await browser.newPage();
    await page.addInitScript((g) => {
      try {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.removeItem('prince.settings.v1');
        localStorage.setItem('prince.settings.v2', JSON.stringify({ graphics: g }));
      } catch { /* a private window */ }
    }, graphics);
    await page.goto(`${base}/web/index.html`, { waitUntil: 'load' });
    await page.waitForFunction('window.__princeReady === true', null, { timeout: 30_000 });
    return page;
  }
  /** A change that loads the page, made without Playwright retrying it across the reload. */
  const pickAndReload = async (page: import('playwright').Page, where: string,
    value: string): Promise<void> => {
    const loaded = page.waitForEvent('load', { timeout: 30_000 });
    await page.evaluate(([w, v]) => {
      const select = document.querySelector(`${w} #setting-graphics`) as HTMLSelectElement;
      select.value = v!;
      select.dispatchEvent(new Event('change'));
    }, [where, value]);
    await loaded;
    await page.waitForFunction('window.__princeReady === true', null, { timeout: 30_000 });
  };
  const graphicsNow = (page: import('playwright').Page, where: string): Promise<string> =>
    page.evaluate((w) => (document.querySelector(
      `${w} #setting-graphics`) as HTMLSelectElement).value, where);

  /**
   * A release is read when the page loads, so choosing one the page was
   * not loaded with loads it again -- and it comes back with the
   * choice, because it is already stored. Moving the picture half alone
   * does not.
   */
  it('loads the page again when the opening page changes the release', async () => {
    const page = await seededOnce('1.4');
    let loads = 0;
    page.on('load', () => { loads++; });
    await page.selectOption('#opening-fields #setting-graphics', 'high-1.4');
    await page.waitForTimeout(500);
    expect(loads, 'the picture half is live').toBe(0);
    await pickAndReload(page, '#opening-fields', 'original');
    expect(await graphicsNow(page, '#opening-fields')).toBe('original');
    expect(await page.evaluate(() => document.getElementById('opening')?.hidden),
      'the opening page is shown again: the game had not begun').toBe(false);
    await page.close();
  }, 120_000);

  /**
   * From the panel the game is under way, so the level that was being
   * played comes back where it was, and the opening page is not shown
   * again.
   */
  it('carries the game in progress across a release changed in the panel', async () => {
    const page = await seededOnce('original');
    await page.evaluate(() => (window as never as {
      __princeDismissOpening(): void; __princeGoToLevel(n: number): void;
    }).__princeDismissOpening());
    await page.evaluate(() => (window as never as {
      __princeGoToLevel(n: number): void;
    }).__princeGoToLevel(3));
    // The level is up once there is a game to save, not when the
    // view index says 3: the level is still being built then.
    await page.waitForFunction(
      () => (window as never as { __princeLevel(): number }).__princeLevel() === 3
        && (window as never as { __princeState(): unknown }).__princeState() !== null,
      null, { timeout: 30_000 },
    );
    await pickAndReload(page, '#settings-fields', 'high-1.4');
    expect(await page.evaluate(
      () => (window as never as { __princeLevel(): number }).__princeLevel())).toBe(3);
    expect(await page.evaluate(() => document.getElementById('opening')?.hidden)).toBe(true);
    expect(await graphicsNow(page, '#settings-fields')).toBe('high-1.4');
    await page.close();
  }, 120_000);
});

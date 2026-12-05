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
    const page = await open({ music: '1.3' });
    await page.selectOption('#settings-fields #setting-text', 'high');
    await page.selectOption('#settings-fields #setting-graphics', 'high');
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
   * The artwork was a menu of its own beside `graphics` for one
   * version of the store, under the same key. It is one menu now, and
   * a player who had chosen 1.4 keeps it.
   */
  it('folds a stored artwork choice into the graphics menu', async () => {
    const page = await open({ graphics: 'high', artwork: '1.4' });
    const value = await page.evaluate(() => (document.querySelector(
      '#opening-fields #setting-graphics') as HTMLSelectElement).value);
    expect(value).toBe('high-1.4');
    // The panel offers only the release the page was loaded with: a
    // level's sprites are built once when it loads.
    const offered = await page.evaluate(() => [...(document.querySelector(
      '#settings-fields #setting-graphics') as HTMLSelectElement).options]
      .map((o) => `${o.value}:${o.disabled ? 'off' : 'on'}`));
    expect(offered).toEqual(['original:off', '1.4:on', 'high:off', 'high-1.4:on']);
    await page.close();
  }, 120_000);

  /**
   * A release chosen on the opening page is read when the page loads,
   * so choosing one the page was not loaded with loads it again -- and
   * comes back with the choice, because it is already stored. Moving
   * the picture half alone does not.
   */
  it('loads the page again when the opening page changes the release', async () => {
    // Seeded once, not on every load, so the reload reads what was chosen.
    const page = await browser.newPage();
    await page.addInitScript(() => {
      try {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.removeItem('prince.settings.v1');
        localStorage.setItem('prince.settings.v2', JSON.stringify({ graphics: 'original' }));
      } catch { /* a private window */ }
    });
    await page.goto(`${base}/web/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector(
      '#opening-fields #setting-graphics') !== null, null, { timeout: 30_000 });
    const navigations: string[] = [];
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations.push(f.url()); });
    await page.selectOption('#opening-fields #setting-graphics', 'high');
    await page.waitForTimeout(500);
    expect(navigations).toEqual([]);
    await Promise.all([
      page.waitForEvent('load', { timeout: 30_000 }),
      page.selectOption('#opening-fields #setting-graphics', 'high-1.4'),
    ]);
    await page.waitForFunction(() => document.querySelector(
      '#opening-fields #setting-graphics') !== null, null, { timeout: 30_000 });
    const value = await page.evaluate(() => (document.querySelector(
      '#opening-fields #setting-graphics') as HTMLSelectElement).value);
    expect(value).toBe('high-1.4');
    await page.close();
  }, 120_000);
});

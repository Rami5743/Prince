/**
 * What the player has chosen, and how the rest of the page hears about it.
 *
 * Six settings, all of them stored in the browser so that a reload
 * opens on the same game the player left. Most of them can be changed
 * while the game is running. Two halves cannot -- the map, and the
 * release half of `graphics`: a different map is a different game, and
 * a level's sprites are built once when it loads -- so the map is
 * offered on the opening page only, and a graphics value of the other
 * release loads the page again, carrying the game in progress across.
 *
 * **Nothing in `src/pop` reads any of this.** The engine is measured
 * against captures of a real PRINCE.EXE and must not learn that a player
 * has preferences: the language is a text table the shell hands to the
 * renderer, `text` and `graphics` are which pictures the renderer was
 * given, and the music is which device the sound player drives. The game plays the same
 * ticks whatever is chosen here, and `tools/dev/page-port.ts` goes on
 * requiring the page to draw the headless port's own picture.
 */

export type Language = 'en' | 'he';
/** How the game's own words are drawn: the release's bitmap font, or crisp. */
export type TextQuality = 'original' | 'high';
/**
 * The picture and the artwork's release, in one control: `original` and
 * `1.4` are the 320x200 picture the game shipped with, in 1.0's artwork
 * and in 1.4's, and `high-1.4` is the upscaled one with the repainted
 * Prince over it, always in 1.4's artwork -- the owner kept that one
 * enhanced value and not an enhanced 1.0.
 */
export type Graphics = 'original' | '1.4' | 'high-1.4';
export type Picture = 'original' | 'high';
export type ArtRelease = '1.0' | '1.4';
/**
 * The voice and the release of the sound, in one control: `original` and
 * `1.3` play the release's plain voice, `high` and `high-1.3` the rich
 * one, and the `1.3` in a name is that release's sound priorities.
 */
export type Music = 'original' | '1.3' | 'high' | 'high-1.3';
export type SoundVoice = 'original' | 'high';
export type SoundRelease = '1.0' | '1.3';
export type MapChoice = 'original' | '4d';
export type Aspect = 'original-4-3' | 'square-pixels';

export interface Settings {
  /** The language of every word on the page and in the game. */
  language: Language;
  /**
   * The words the game draws: `original` is the release's own bitmap
   * font in the 320x200 surface, `high` a vector face on a canvas of
   * its own. It touches nothing else.
   */
  text: TextQuality;
  /**
   * The picture and the artwork, read apart with `graphicsPicture` and
   * `graphicsRelease`. The picture half is the 320x200 the game
   * shipped with, or the upscaled picture with the repainted Prince
   * over it, and it moves live. The release half is 1.0, or the last
   * DOS release's own `VDUNGEON`, `VPALACE`, `TITLE`, `SKEL` and
   * `PRINCE.DAT` -- **not** a different map: 1.4's `LEVELS.DAT` is
   * byte for byte 1.0's. That half is read once, when the page loads,
   * because a level's sprites are built once when it loads.
   */
  graphics: Graphics;
  /**
   * The sound: which voice plays it and which DOS release's rules pick
   * the sound that wins a tick. 1.0 is the release every measurement in
   * this project is taken against; 1.3 is the three bytes the later
   * release moved. The two halves are read with `musicVoice` and
   * `musicRelease`.
   */
  music: Music;
  /**
   * Which levels. `original` is the game's own; `4d` is the map of
   * "4-D Prince of Persia", a 1994 modification, whose six new levels
   * are 2 to 7 -- the rest of its eleven are the original's, and the
   * five records it has not got are the original's too.
   */
  map: MapChoice;
  /** The shape of a pixel: as a CRT drew it, or square. */
  aspect: Aspect;
}

export const DEFAULTS: Settings = {
  language: 'en',
  text: 'original',
  graphics: 'original',
  music: 'original',
  map: 'original',
  aspect: 'original-4-3',
};

/** The values each setting may take, in the order they are offered. */
export const CHOICES = {
  language: ['en', 'he'],
  text: ['original', 'high'],
  graphics: ['original', '1.4', 'high-1.4'],
  music: ['original', '1.3', 'high', 'high-1.3'],
  map: ['original', '4d'],
  aspect: ['original-4-3', 'square-pixels'],
} as const satisfies { [K in keyof Settings]: readonly Settings[K][] };

/** The picture half of `graphics`. */
export function graphicsPicture(graphics: Graphics): Picture {
  return graphics === 'high-1.4' ? 'high' : 'original';
}

/** The release half of `graphics`. */
export function graphicsRelease(graphics: Graphics): ArtRelease {
  return graphics === 'original' ? '1.0' : '1.4';
}

/** The voice half of `music`. */
export function musicVoice(music: Music): SoundVoice {
  return music === 'high' || music === 'high-1.3' ? 'high' : 'original';
}

/** The release half of `music`. */
export function musicRelease(music: Music): SoundRelease {
  return music === '1.3' || music === 'high-1.3' ? '1.3' : '1.0';
}

const KEY = 'prince.settings.v2';
/**
 * The first version, where one `quality` drove the words, the picture
 * and the voice, and `graphics` was the artwork's release. It is read
 * once, when there is nothing under `KEY`, so a returning player keeps
 * what they chose.
 */
const KEY_V1 = 'prince.settings.v1';

/** A first-version object in this version's terms. */
export function fromV1(raw: unknown): Partial<Settings> {
  if (typeof raw !== 'object' || raw === null) return {};
  const old = raw as Record<string, unknown>;
  const high = old.quality === 'high';
  const r13 = old.music === '1.3';
  const out: Record<string, unknown> = { ...old };
  delete out.quality;
  out.text = high ? 'high' : 'original';
  const r14 = old.graphics === '1.4';
  out.graphics = high ? 'high-1.4' : (r14 ? '1.4' : 'original');
  out.music = high ? (r13 ? 'high-1.3' : 'high') : (r13 ? '1.3' : 'original');
  return out as Partial<Settings>;
}

/**
 * Two older shapes of the second version, under the same storage key:
 * the artwork as a setting of its own, `artwork: '1.4'`, beside
 * `graphics: 'original' | 'high'`; and `graphics: 'high'`, the enhanced
 * picture over 1.0's artwork, which is offered no more. Enhanced is
 * kept enhanced, so it becomes `high-1.4`.
 */
export function foldGraphics(raw: unknown): Partial<Settings> {
  if (typeof raw !== 'object' || raw === null) return {};
  const old = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...old };
  delete out.artwork;
  if (old.graphics === 'high') out.graphics = 'high-1.4';
  else if (old.artwork === '1.4' && old.graphics !== 'high-1.4') out.graphics = '1.4';
  return out as Partial<Settings>;
}

/** A setting the storage does not recognise is the default, not a crash. */
function clean(raw: unknown): Settings {
  const out = { ...DEFAULTS };
  if (typeof raw !== 'object' || raw === null) return out;
  const given = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const allowed = CHOICES[key] as readonly string[];
    const value = given[key];
    if (typeof value === 'string' && allowed.includes(value)) {
      (out as Record<string, string>)[key] = value;
    }
  }
  return out;
}

/**
 * The store.
 *
 * Every read goes through `get`, every write through `set`, and a write
 * tells the listeners which key moved so that a panel can redraw the one
 * thing that changed rather than the page.
 *
 * Browser storage can throw -- a private window, blocked site data -- so
 * both ends are wrapped and the page works with none of it: the settings
 * are then simply not remembered between loads.
 */
export class SettingsStore {
  private value: Settings;
  private readonly listeners = new Set<(s: Settings, key: keyof Settings) => void>();

  constructor(initial?: Partial<Settings>) {
    this.value = clean({ ...read(), ...initial });
  }

  get all(): Readonly<Settings> { return this.value; }

  get<K extends keyof Settings>(key: K): Settings[K] { return this.value[key]; }

  /** Returns true when the value really moved. */
  set<K extends keyof Settings>(key: K, value: Settings[K]): boolean {
    const allowed = CHOICES[key] as readonly string[];
    if (!allowed.includes(value as string)) return false;
    if (this.value[key] === value) return false;
    this.value = { ...this.value, [key]: value };
    write(this.value);
    for (const listener of this.listeners) listener(this.value, key);
    return true;
  }

  /** Called with the whole settings object and the key that moved. */
  onChange(listener: (s: Settings, key: keyof Settings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function read(): Partial<Settings> {
  try {
    const text = window.localStorage.getItem(KEY);
    if (text !== null) return foldGraphics(JSON.parse(text));
    const old = window.localStorage.getItem(KEY_V1);
    return old === null ? {} : fromV1(JSON.parse(old));
  } catch {
    return {};
  }
}

function write(value: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // A private window, or site data turned off. The game still plays.
  }
}


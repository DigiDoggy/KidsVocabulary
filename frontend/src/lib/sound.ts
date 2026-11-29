import { useCallback, useEffect, useState } from 'react';

/*
 * Sounds for the child area. Effects are synthesised with the Web Audio API (no audio files to ship or
 * license); words are spoken with the browser's speech synthesis in the target language.
 */

const STORAGE_KEY = 'kv.sound';

type AudioContextClass = typeof AudioContext;

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Ctor: AudioContextClass | undefined =
    globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/**
 * Mobile browsers only start audio from a user gesture: call this in a tap or submit handler, before any
 * await, so the effects that follow an answer can play.
 */
export function unlockAudio() {
  const ctx = audio();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}

interface Note {
  /** start in seconds from now */
  at: number;
  /** length in seconds */
  length: number;
  /** frequency at the start and (optionally) at the end, in Hz */
  from: number;
  to?: number;
  /** vibrato depth in Hz */
  wobble?: number;
}

function play(notes: Note[], type: OscillatorType, volume: number) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime + 0.02;
  const out = ctx.createGain();
  out.gain.value = volume;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  filter.connect(out).connect(ctx.destination);

  for (const n of notes) {
    const osc = ctx.createOscillator();
    osc.type = type;
    const start = now + n.at;
    const end = start + n.length;
    osc.frequency.setValueAtTime(n.from, start);
    if (n.to) osc.frequency.linearRampToValueAtTime(n.to, end);
    if (n.wobble) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 6;
      depth.gain.value = n.wobble;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(end);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(1, start + 0.03);
    env.gain.setValueAtTime(1, end - 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(env).connect(filter);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

/** A short rising "ta-da". */
export function playCorrect() {
  play(
    [
      { at: 0, length: 0.12, from: 784 },
      { at: 0.11, length: 0.12, from: 988 },
      { at: 0.22, length: 0.28, from: 1319 },
    ],
    'triangle',
    0.35,
  );
}

/** The "sad trombone": three falling notes and a long wobbling slide down. */
export function playWrong() {
  play(
    [
      { at: 0, length: 0.32, from: 294 },
      { at: 0.34, length: 0.32, from: 277 },
      { at: 0.68, length: 0.32, from: 262 },
      { at: 1.02, length: 0.9, from: 247, to: 220, wobble: 5 },
    ],
    'sawtooth',
    0.18,
  );
}

/** How long {@link playWrong} lasts, so speech can wait for it. */
/** A soft two-note "try again" for toddlers: no trombone, nothing that sounds like a failure. */
export function playTryAgain() {
  play(
    [
      { at: 0, length: 0.16, from: 523 },
      { at: 0.17, length: 0.22, from: 659 },
    ],
    'sine',
    0.12,
  );
}

export const WRONG_SOUND_MS = 1950;

// --- speech -------------------------------------------------------------------------------------------

function synth(): SpeechSynthesis | null {
  return typeof globalThis.speechSynthesis === 'undefined' ? null : globalThis.speechSynthesis;
}

function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() ?? [];
  const prefix = lang.toLowerCase();
  const matching = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === prefix);
  return matching.find((v) => v.localService) ?? matching[0] ?? null;
}

/** Whether the device can speak this language; voices load asynchronously, so this updates. */
export function useCanSpeak(lang: string): boolean {
  const [can, setCan] = useState(() => voiceFor(lang) !== null);
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const update = () => setCan(voiceFor(lang) !== null);
    update();
    s.addEventListener?.('voiceschanged', update);
    return () => s.removeEventListener?.('voiceschanged', update);
  }, [lang]);
  return can;
}

/** Speaks a word in the given language; does nothing if the device has no voice for it. */
export function speak(text: string, lang: string) {
  const s = synth();
  const voice = voiceFor(lang);
  if (!s || !voice || typeof SpeechSynthesisUtterance === 'undefined') return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.85;
  s.speak(u);
}

// --- pre-generated clips ------------------------------------------------------------------------------
//
// Browsers have no voice for some languages (Estonian on most devices). For those, short clips are
// generated once (scripts/generate-clips.mjs) and served from /sounds/{lang}/, listed in manifest.json as
// {"text": "file.m4a"} (texts in lower case). The clips are not kept in git: when they are missing, the
// browser voice is used, and a language with neither logs one error and stays silent instead of failing.

type Clips = Record<string, string> | null;

const clipManifests = new Map<string, Promise<Clips>>();
const reported = new Set<string>();

function isClipList(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The clip list of a language, or null when it is missing (no file, or the SPA page instead of JSON). */
function clipsFor(lang: string): Promise<Clips> {
  let manifest = clipManifests.get(lang);
  if (!manifest) {
    manifest =
      typeof fetch === 'undefined'
        ? Promise.resolve(null)
        : fetch(`/sounds/${lang}/manifest.json`)
            .then((r) => (r.ok ? r.json() : null))
            .then((json: unknown) => (isClipList(json) ? json : null))
            .catch(() => null);
    clipManifests.set(lang, manifest);
  }
  return manifest;
}

/** Logs a missing sound once, so a silent device can be explained without breaking the game. */
function reportMissing(key: string, message: string) {
  if (reported.has(key)) return;
  reported.add(key);
  console.error(message);
}

/** Starts loading the clip list of a language, so the first prompt is not delayed. */
export function preloadClips(lang: string) {
  void clipsFor(lang);
}

/** For tests: forget loaded clip lists and reported errors. */
export function resetClips() {
  clipManifests.clear();
  reported.clear();
}

/**
 * True when this device cannot speak the language at all: no browser voice and no generated clips.
 * Null while it is not known yet.
 */
export function useSoundMissing(lang: string): boolean | null {
  const canSpeak = useCanSpeak(lang);
  const [hasClips, setHasClips] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    setHasClips(null);
    void clipsFor(lang).then((clips) => live && setHasClips(clips !== null && Object.keys(clips).length > 0));
    return () => {
      live = false;
    };
  }, [lang]);
  if (canSpeak) return false;
  return hasClips === null ? null : !hasClips;
}

let speechRun = 0;
let playing: HTMLAudioElement | null = null;

function playToEnd(url: string): Promise<boolean> {
  if (typeof Audio === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    const a = new Audio(url);
    playing = a;
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    a.play().catch(() => resolve(false));
  });
}

function sayToEnd(text: string, lang: string): Promise<void> {
  const s = synth();
  const voice = voiceFor(lang);
  if (!s || !voice || typeof SpeechSynthesisUtterance === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.8;
    // some browsers never fire "end": do not wait for ever
    const timer = setTimeout(resolve, 3000 + 200 * text.length);
    u.onend = u.onerror = () => {
      clearTimeout(timer);
      resolve();
    };
    s.speak(u);
  });
}

/**
 * The clips that say a text: its own clip, otherwise the longest runs of its words that have clips
 * ("kus on number" = "kus on" + "number"). Empty when some word has no clip.
 */
function clipFiles(text: string, clips: Clips): string[] {
  if (!clips) return [];
  if (clips[text]) return [clips[text]];
  const words = text.split(/\s+/).filter(Boolean);
  const files: string[] = [];
  for (let i = 0; i < words.length; ) {
    let end = words.length;
    while (end > i && !clips[words.slice(i, end).join(' ')]) end--;
    if (end === i) return [];
    files.push(clips[words.slice(i, end).join(' ')]);
    i = end;
  }
  return files;
}

/**
 * Speaks several parts one after another, each in its own language (a prompt, then a letter): a
 * pre-generated clip when there is one, otherwise the browser voice. A new call stops the previous one.
 */
export function speakAll(parts: { text: string; lang: string }[]) {
  stopSpeaking();
  const run = speechRun;
  void (async () => {
    for (const part of parts) {
      if (!part.text) continue;
      const clips = await clipsFor(part.lang);
      if (run !== speechRun) return;
      const files = clipFiles(part.text.toLocaleLowerCase(part.lang), clips);
      const urls = files.map((f) => `/sounds/${part.lang}/${f}`);
      let played = urls.length > 0;
      let url: string | null = null;
      for (const u of urls) {
        if (await playToEnd(u)) continue;
        played = false;
        url = u;
        break;
      }
      if (run !== speechRun) return;
      if (played) continue;
      if (url) reportMissing(url, `Sound clip ${url} for "${part.text}" could not be played.`);
      if (voiceFor(part.lang)) {
        await sayToEnd(part.text, part.lang);
      } else if (!clips) {
        reportMissing(
          part.lang,
          `Audio clips for "${part.lang}" are missing (/sounds/${part.lang}/manifest.json) and the browser has no ` +
            `voice for it: generate them with "node scripts/generate-clips.mjs ${part.lang}".`,
        );
      }
      if (run !== speechRun) return;
    }
  })();
}

/** Plays a recorded sound file; resolves false when it cannot be played (missing file, no audio). */
export async function playFile(url: string): Promise<boolean> {
  if (typeof Audio === 'undefined') return false;
  try {
    await new Audio(url).play();
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  speechRun++;
  synth()?.cancel();
  playing?.pause();
  playing = null;
}

// --- the child's sound switch -------------------------------------------------------------------------

function readSetting(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Sound on or off, chosen by the child and remembered on this device. */
export function useSoundSetting(): [boolean, () => void] {
  const [on, setOn] = useState(readSetting);
  const toggle = useCallback(() => {
    setOn((was) => {
      const next = !was;
      try {
        localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
      } catch {
        // private mode: the choice lasts until the page is closed
      }
      if (!next) stopSpeaking();
      return next;
    });
  }, []);
  return [on, toggle];
}

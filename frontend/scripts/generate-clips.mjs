#!/usr/bin/env node
/*
 * Generates the spoken clips of the toddler area for a language that browsers have no voice for
 * (Estonian on most devices). Run once; the clips are static files and are not kept in git:
 *
 *   node scripts/generate-clips.mjs et                     # every text, provider from .env
 *   node scripts/generate-clips.mjs et --only "a,j,7"      # just these texts (a sample)
 *   node scripts/generate-clips.mjs et --out ../tmp-clips/s --bitrate 32
 *
 * Providers (CLIPS_PROVIDER in the environment or .env):
 *   tartunlp : Neurokone speech synthesis (TartuNLP / Institute of the Estonian Language), needs
 *              TARTUNLP_TTS_URL and optionally TARTUNLP_SPEAKER; model licence CC BY-NC-SA 4.0.
 *   azure    : Azure AI Speech, needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.
 * Endpoints and keys come only from the environment or the repository's git-ignored .env.
 *
 * Writes public/sounds/{lang}/*.m4a (AAC, mono, silence trimmed) and manifest.json
 * ({"text": "file.m4a"}, texts in lower case). Existing clips are kept; --force makes them again.
 * Texts: every letter (spoken by name), the example words, the digits 0-10 and, when the child UI exists
 * in this language, the spoken prompts of the toddler games. Encoding uses ffmpeg, or afconvert on macOS.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGUAGES = ['et'];
/** prompts spoken in the child's UI language (see FindLetter, FindNumber and NumbersGame) */
const PROMPT_KEYS = ['whereIs', 'whereIsNumber', 'findAmount', 'howMany'];
const PARALLEL = 4;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const lang = args[0];
const force = args.includes('--force');
const option = (name) => {
  const i = args.indexOf(name);
  return i > 0 ? args[i + 1] : undefined;
};
if (!LANGUAGES.includes(lang)) {
  console.error(`Usage: node scripts/generate-clips.mjs <${LANGUAGES.join('|')}> [--only a,b] [--out dir] [--bitrate kbps] [--force]`);
  process.exit(2);
}

const env = { ...readDotEnv(join(root, '..', '.env')), ...process.env };
const providerName = env.CLIPS_PROVIDER || (env.TARTUNLP_TTS_URL ? 'tartunlp' : 'azure');
const provider = { tartunlp: tartuNlp, azure }[providerName];
if (!provider) {
  console.error(`Unknown CLIPS_PROVIDER "${providerName}" (tartunlp or azure).`);
  process.exit(2);
}
const synthesize = provider();
const bitrate = Number(option('--bitrate') ?? 40);
const encoder = findEncoder();

const only = option('--only')?.split(',').map((s) => s.trim().toLocaleLowerCase(lang));
const texts = collectTexts(lang).filter((t) => !only || only.includes(t.text));
const outDir = option('--out') ? resolve(option('--out')) : join(root, 'public', 'sounds', lang);
mkdirSync(outDir, { recursive: true });
const manifestFile = join(outDir, 'manifest.json');
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
const work = mkdtempSync(join(tmpdir(), 'clips-'));

let made = 0;
const queue = [...texts];
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const file = `${createHash('sha1').update(item.text).digest('hex').slice(0, 12)}.m4a`;
      // keep clips made another way (e.g. the letter names and numbers): only --force replaces them
      const existing = manifest[item.text];
      if (!force && existing && existsSync(join(outDir, existing))) continue;
      manifest[item.text] = file;
      if (!force && existsSync(join(outDir, file))) continue;
      const audio = await synthesize(item.text, item.letter);
      encode(audio, join(outDir, file));
      made++;
      process.stdout.write('.');
    }
  }),
);
rmSync(work, { recursive: true, force: true });
const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b, lang)));
writeFileSync(manifestFile, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`\n${lang}: ${texts.length} texts, ${made} new clips (${providerName}, AAC ${bitrate} kbps) in ${outDir}`);

function collectTexts(language) {
  const lower = (s) => s.toLocaleLowerCase(language);
  const alphabet = JSON.parse(readFileSync(join(root, 'src/i18n/locales/alphabet', `${language}.json`), 'utf8'));
  const list = [];
  const seen = new Set();
  const add = (text, letter = false) => {
    const t = lower(text.trim());
    if (t && !seen.has(t)) {
      seen.add(t);
      list.push({ text: t, letter });
    }
  };
  for (const l of alphabet.letters) {
    if (l.sound !== false) add(l.lower, true);
    for (const w of l.words) add(w.word);
  }
  for (let d = 0; d <= 10; d++) add(String(d));
  const catalog = join(root, 'src/i18n/locales', `${language}.json`);
  if (existsSync(catalog)) {
    const little = JSON.parse(readFileSync(catalog, 'utf8')).little ?? {};
    for (const k of PROMPT_KEYS) if (little[k]) add(little[k]);
  }
  return list;
}

// --- providers: each returns (text, isLetter) => Promise<{ wav?: Buffer, mp3?: Buffer }> -------------

function tartuNlp() {
  const url = env.TARTUNLP_TTS_URL;
  if (!url) fail('Set TARTUNLP_TTS_URL (environment or .env).');
  const speaker = env.TARTUNLP_SPEAKER || 'mari';
  const speed = Number(env.TARTUNLP_SPEED || 0.9);
  return async (text) => {
    // a single letter is read by its name ("j" -> "jott")
    const r = await retry(text, () =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'kidsvocab-clips' },
        body: JSON.stringify({ text, speaker, speed }),
      }),
    );
    return { wav: Buffer.from(await r.arrayBuffer()) };
  };
}

function azure() {
  const key = env.AZURE_SPEECH_KEY;
  const region = env.AZURE_SPEECH_REGION;
  if (!key || !region) fail('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (environment or .env).');
  const voice = env.AZURE_SPEECH_VOICE || 'et-EE-AnuNeural';
  return async (text, letter) => {
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = letter ? `<say-as interpret-as="characters">${escaped}</say-as>` : escaped;
    const ssml =
      `<speak version="1.0" xml:lang="et-EE"><voice name="${voice}">` +
      `<prosody rate="-10%">${body}</prosody></voice></speak>`;
    const r = await retry(text, () =>
      fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'riff-24khz-16bit-mono-pcm',
          'User-Agent': 'kidsvocab-clips',
        },
        body: ssml,
      }),
    );
    return { wav: Buffer.from(await r.arrayBuffer()) };
  };
}

async function retry(text, request) {
  for (let attempt = 1; ; attempt++) {
    let r;
    try {
      r = await request();
    } catch (e) {
      if (attempt < 4) continue;
      throw e;
    }
    if (r.ok) return r;
    if ((r.status === 429 || r.status >= 500) && attempt < 4) {
      await new Promise((res) => setTimeout(res, 3000 * attempt));
      continue;
    }
    throw new Error(`${providerName} answered HTTP ${r.status} for "${text}"`);
  }
}

// --- audio: trim silence, normalise, encode ----------------------------------------------------------

/** Reads a mono WAV (16-bit PCM or 32-bit float) into samples in [-1, 1]. */
function readWav(buf) {
  let pos = 12;
  let format = 1;
  let bits = 16;
  let channels = 1;
  let rate = 22050;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      format = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      rate = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    } else if (id === 'data') {
      const bytes = bits / 8;
      const end = Math.min(buf.length, body + size);
      const n = Math.floor((end - body) / (bytes * channels));
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const at = body + i * bytes * channels;
        samples[i] = format === 3 ? buf.readFloatLE(at) : buf.readInt16LE(at) / 32768;
      }
      return { samples, rate };
    }
    pos = body + size + (size % 2);
  }
  throw new Error('No audio data in the WAV answer');
}

/** Cuts leading and trailing silence (keeps 60 ms), fades the edges and normalises the peak to -1 dBFS. */
function trim({ samples, rate }) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return { samples, rate };
  const threshold = peak * 0.02;
  let first = samples.findIndex((s) => Math.abs(s) > threshold);
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]) <= threshold) last--;
  const pad = Math.round(rate * 0.06);
  first = Math.max(0, first - pad);
  last = Math.min(samples.length - 1, last + pad);
  const out = samples.slice(first, last + 1);
  const gain = 0.89 / peak;
  const fade = Math.min(Math.round(rate * 0.01), out.length >> 1);
  for (let i = 0; i < out.length; i++) {
    const edge = Math.min(1, i / fade, (out.length - 1 - i) / fade);
    out[i] *= gain * edge;
  }
  return { samples: out, rate };
}

function writeWav({ samples, rate }) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return buf;
}

function findEncoder() {
  for (const tool of ['ffmpeg', 'afconvert']) {
    try {
      execFileSync('which', [tool], { stdio: 'ignore' });
      return tool;
    } catch {
      // not installed
    }
  }
  fail('Install ffmpeg (or run on macOS, which has afconvert) to encode the clips.');
}

function encode({ wav }, target) {
  const source = join(work, `${createHash('sha1').update(target).digest('hex')}.wav`);
  writeFileSync(source, writeWav(trim(readWav(wav))));
  if (encoder === 'ffmpeg') {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-c:a', 'aac', '-b:a', `${bitrate}k`, '-ac', '1', target]);
  } else {
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(bitrate * 1000), source, target]);
  }
  rmSync(source);
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

function readDotEnv(file) {
  if (!existsSync(file)) return {};
  const values = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) values[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

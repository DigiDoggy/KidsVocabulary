import { renderHook, waitFor } from '@testing-library/react';
import { resetClips, speakAll, useSoundMissing } from './sound';

/** Browser voices for English only; utterances end at once. */
function stubSpeech() {
  const spoken: string[] = [];
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [{ lang: 'en-GB', localService: true, name: 'Test voice' }],
    speak: (u: { text: string; onend?: () => void }) => {
      spoken.push(`voice:${u.text}`);
      setTimeout(() => u.onend?.(), 0);
    },
    cancel: vi.fn(),
  });
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string;
      onend?: () => void;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  return spoken;
}

/** Audio elements that "play" by recording their URL and ending at once. */
function stubAudio(spoken: string[]) {
  vi.stubGlobal(
    'Audio',
    class {
      onended?: () => void;
      onerror?: () => void;
      constructor(private url: string) {}
      play() {
        spoken.push(`clip:${this.url}`);
        setTimeout(() => this.onended?.(), 0);
        return Promise.resolve();
      }
      pause() {}
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetClips();
});

describe('speakAll', () => {
  it('plays a generated clip where the language has one and the browser voice elsewhere, in order', async () => {
    const spoken = stubSpeech();
    stubAudio(spoken);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input) === '/sounds/et/manifest.json'
        ? new Response(JSON.stringify({ õ: 'f1.mp3', 'kus on täht': 'f2.mp3' }), { status: 200 })
        : new Response('', { status: 404 }),
    );

    speakAll([
      { text: 'Where is the letter', lang: 'en' },
      { text: 'Õ', lang: 'et' },
    ]);

    await waitFor(() => expect(spoken).toEqual(['voice:Where is the letter', 'clip:/sounds/et/f1.mp3']));
  });

  it('puts a phrase without its own clip together from the clips of its words', async () => {
    const spoken = stubSpeech();
    stubAudio(spoken);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ 'kus on': 'k.wav', number: 'n.wav', '5': '5.wav' }), { status: 200 }),
    );

    speakAll([
      { text: 'Kus on number', lang: 'et' },
      { text: '5', lang: 'et' },
      { text: 'kus on kass', lang: 'et' },
      { text: 'cat', lang: 'en' },
    ]);

    await waitFor(() =>
      expect(spoken).toEqual([
        'clip:/sounds/et/k.wav',
        'clip:/sounds/et/n.wav',
        'clip:/sounds/et/5.wav',
        'voice:cat',
      ]),
    );
  });

  it('stays silent for a text without a clip in a language without a voice', async () => {
    const spoken = stubSpeech();
    stubAudio(spoken);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    speakAll([
      { text: 'kass', lang: 'et' },
      { text: 'cat', lang: 'en' },
    ]);

    await waitFor(() => expect(spoken).toEqual(['voice:cat']));
  });

  it('logs one error and keeps going when the clips of a language without a voice are missing', async () => {
    const spoken = stubSpeech();
    stubAudio(spoken);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // nginx answers an unknown path with the SPA page, not with 404
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<!doctype html>', { status: 200 }));

    speakAll([
      { text: 'kass', lang: 'et' },
      { text: 'koer', lang: 'et' },
      { text: 'cat', lang: 'en' },
    ]);

    await waitFor(() => expect(spoken).toEqual(['voice:cat']));
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('Audio clips for "et" are missing');
  });
});

describe('useSoundMissing', () => {
  it('is true only for a language with neither a browser voice nor clips', async () => {
    stubSpeech();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input) === '/sounds/et/manifest.json'
        ? new Response('', { status: 404 })
        : new Response(JSON.stringify({ kass: 'k.m4a' }), { status: 200 }),
    );

    const et = renderHook(() => useSoundMissing('et'));
    const en = renderHook(() => useSoundMissing('en'));
    const de = renderHook(() => useSoundMissing('de'));

    await waitFor(() => expect(et.result.current).toBe(true));
    expect(en.result.current).toBe(false);
    await waitFor(() => expect(de.result.current).toBe(false));
  });
});

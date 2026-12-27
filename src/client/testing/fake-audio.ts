/** What a page asked the stand-in for the audio device to do. */
export interface FakeAudio {
  /** Each source that was started: its file, its level, and when in the device's time. */
  readonly started: { readonly url: string; readonly level: number; readonly at: number }[];
  readonly fetched: string[];
  state: "suspended" | "running";
  stopped: number;
  /** The device's clock, in seconds. */
  now: number;
}

/**
 * Puts a stand-in for `AudioContext` and `fetch` in place with `stub`, which
 * is the test's `vi.stubGlobal`. A decoded file knows its address, and is
 * `seconds` long.
 */
export function fakeAudio(stub: (name: string, value: unknown) => void, seconds = 1): FakeAudio {
  const heard: FakeAudio = { started: [], fetched: [], state: "suspended", stopped: 0, now: 0 };
  let last = { gain: { value: 1 } };
  class FakeAudioContext {
    readonly destination = {};
    get currentTime() {
      return heard.now;
    }
    get state() {
      return heard.state;
    }
    resume = () => {
      heard.state = "running";
      return Promise.resolve();
    };
    suspend = () => {
      heard.state = "suspended";
      return Promise.resolve();
    };
    decodeAudioData = (bytes: ArrayBuffer) =>
      Promise.resolve({ url: new TextDecoder().decode(bytes), duration: seconds });
    createGain() {
      last = { gain: { value: 1 } };
      return { ...last, connect: (to: unknown) => to };
    }
    createBufferSource() {
      const gain = () => last.gain.value;
      const source = {
        buffer: null as { url: string } | null,
        playbackRate: { value: 1 },
        onended: null as (() => void) | null,
        connect: (to: unknown) => to,
        stop: () => {
          heard.stopped += 1;
        },
        start: (at = heard.now) => {
          heard.started.push({ url: source.buffer?.url ?? "", level: gain(), at });
        },
      };
      return source;
    }
  }
  stub("AudioContext", FakeAudioContext);
  stub("fetch", (url: string) => {
    heard.fetched.push(url);
    return Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(url).buffer),
    });
  });
  return heard;
}

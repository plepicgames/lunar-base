/** What a page asked the stand-in for the audio device to do. */
export interface FakeAudio {
  /** Each source that was started: its file, its level, and when in the device's time. */
  readonly started: { readonly url: string; readonly level: number; readonly at: number }[];
  readonly fetched: string[];
  state: "suspended" | "running";
  stopped: number;
  /** The device's clock, in seconds. */
  now: number;
  /** Each player of a piece that was made: its file, whether it plays, and how loud. */
  readonly players: FakePlayer[];
  /** A browser that lets nothing start outside a press refuses `play()`. */
  refuses: boolean;
}

export interface FakePlayer {
  readonly src: string;
  loop: boolean;
  preload: string;
  currentTime: number;
  playing: boolean;
  /** How often it was started. */
  starts: number;
  level: number;
  play: () => Promise<void>;
  pause: () => void;
}

/**
 * Puts a stand-in for `AudioContext` and `fetch` in place with `stub`, which
 * is the test's `vi.stubGlobal`. A decoded file knows its address, and is
 * `seconds` long.
 */
export function fakeAudio(stub: (name: string, value: unknown) => void, seconds = 1): FakeAudio {
  const heard: FakeAudio = {
    started: [],
    fetched: [],
    state: "suspended",
    stopped: 0,
    now: 0,
    players: [],
    refuses: false,
  };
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
      const made = { gain: { value: 1 } };
      last = made;
      return { ...made, connect: (to: unknown) => to };
    }
    createMediaElementSource(player: FakePlayer) {
      // What it is joined to next is its gain: the test reads its level when it plays.
      return {
        connect: (to: { gain: { value: number } }) => {
          Object.defineProperty(player, "level", { get: () => to.gain.value });
          return to;
        },
      };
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
  stub(
    "Audio",
    // A function and not an arrow: the page makes it with `new`.
    function Audio(src: string): FakePlayer {
      const player: FakePlayer = {
        src,
        loop: false,
        preload: "auto",
        currentTime: 0,
        playing: false,
        starts: 0,
        level: 1,
        play: () => {
          if (heard.refuses) return Promise.reject(new Error("NotAllowedError"));
          player.playing = true;
          player.starts += 1;
          return Promise.resolve();
        },
        pause: () => {
          player.playing = false;
        },
      };
      heard.players.push(player);
      return player;
    },
  );
  stub("fetch", (url: string) => {
    heard.fetched.push(url);
    return Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(url).buffer),
    });
  });
  return heard;
}

import type { ClipSource } from './media';

// One loop over its still. The still stands until the loop can play to its end; then the loop comes in, standing at its
// first picture, which is the still's own, and runs once it has covered that. If it runs dry all the same, the still comes back. An act that is left ends the
// download with it, unless the file is whole.

/** How long a loop may stand before its still comes back. At each wrap it waits for a moment, on a fast line too. */
export const DRY_AFTER_MS = 200;
/**
 * A browser that could play and has loaded nothing for this long will take no more before the loop plays. Chrome pauses a
 * download for a moment as well, and goes on by itself.
 */
export const FULL_AFTER_MS = 3000;
/** By when it has covered its still, or its still it: ClipPlayer fades by --duration-morph. */
export const COVERED_MS = 400;

// A browser can pause the loop itself: WebKit stops at the first wrap, and a
// phone can interrupt playback. It is started again this many times in a row
// before it is left standing, and a loop that ran this long before pausing
// gets those attempts back, so a refusal cannot spin.
export const RESUME_ATTEMPTS = 5;
export const RESUME_COOLDOWN_MS = 2000;

/** the share of its speed so far that a line is trusted to keep up: a phone's comes and goes */
const TRUSTED_SPEED = 0.8;
/** As a loop begins, Chrome loads no more of it until only this much is left ahead: 2.4 to 2.9 s, on every line. */
const LOADS_AGAIN_S = 2.4;
/** how close to the loop's ends counts as there, in seconds: some browsers begin and end a little inside them */
const NEARLY_S = 0.1;
const MS_PER_S = 1000;

export interface ClipPlayback {
  /** `inView`: its act is; `mayMove`: neither the stop control, a hidden tab nor a page being left holds it still */
  follow: (act: { inView: boolean; mayMove: boolean }) => void;
  dispose: () => void;
}

interface ClipPlaybackOptions {
  /** the loop is to be seen over its still, or no longer */
  onShown: (shown: boolean) => void;
  /** it cannot play here, and will not be tried again */
  onFailed: () => void;
}

/** Calls back once the next picture is on screen ('playing' can come before any is); returns the cancel. */
function onNextPicture(video: HTMLVideoElement, callback: () => void): () => void {
  if (typeof video.requestVideoFrameCallback === 'function') {
    const handle = video.requestVideoFrameCallback(callback);
    return () => video.cancelVideoFrameCallback(handle);
  }
  const onTimeUpdate = () => {
    if (video.currentTime === 0) return;
    video.removeEventListener('timeupdate', onTimeUpdate);
    callback();
  };
  video.addEventListener('timeupdate', onTimeUpdate);
  return () => video.removeEventListener('timeupdate', onTimeUpdate);
}

/** `video` is to be empty, with preload="none": its files go in and out with the act. */
export function createClipPlayback(video: HTMLVideoElement, sources: readonly ClipSource[], { onShown, onFailed }: ClipPlaybackOptions): ClipPlayback {
  // empty: no files. held: loading out of sight, at its first picture. on: playing, or paused where it was.
  // covered: its still is coming back over it
  let phase: 'empty' | 'held' | 'on' | 'covered' = 'empty';
  let inView = false;
  let wanted = false;
  let shown = false;
  let failed = false;
  /** from when, and from how many seconds of it, the line's speed is taken */
  let since = { at: 0, loaded: 0 };
  /** how many seconds of it were here when its files went out: back in, those come from the cache, and not from the line */
  let cached = 0;
  let resumes = { left: RESUME_ATTEMPTS, at: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** the loop comes in over its still */
  let comingIn: ReturnType<typeof setTimeout> | undefined;
  let cancelPicture: (() => void) | undefined;

  const secondsLoaded = () => (video.buffered.length > 0 && video.buffered.start(0) < NEARLY_S ? video.buffered.end(0) : 0);
  // false before its length is known
  const isWhole = () => secondsLoaded() >= video.duration - NEARLY_S;

  const clockFromHere = () => {
    since = { at: performance.now(), loaded: secondsLoaded() };
  };

  /**
   * The browser's own answer is not enough. Chrome gives it as well whenever a download pauses, and on a mobile line it
   * pauses one after a fixed amount, a part of the largest loop.
   */
  const canPlayThrough = () => {
    if (isWhole()) return video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
    if (video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) return false;
    if (since.loaded < cached) clockFromHere();
    const loaded = secondsLoaded();
    const loadedASecond = ((loaded - since.loaded) * MS_PER_S) / (performance.now() - since.at);
    const standsFor = Math.max(0, loaded - LOADS_AGAIN_S);
    // what is missing comes while it plays; where the clock has just begun nothing can be said (0 / 0)
    return video.duration - loaded <= loadedASecond * TRUSTED_SPEED * (video.duration - standsFor);
  };

  const show = (next: boolean) => {
    if (shown === next) return;
    shown = next;
    onShown(next);
  };

  const unload = () => {
    phase = 'empty';
    clearTimeout(timer);
    clearTimeout(comingIn);
    cached = Math.max(cached, secondsLoaded());
    video.replaceChildren();
    // without files this ends the download; a pause does not
    video.load();
  };

  /** What is left to do to a loop that nobody sees any more. */
  const settle = () => {
    if (isWhole() && !failed) {
      video.currentTime = 0;
      phase = 'held';
      if (wanted) hold();
      return;
    }
    // begun anew also where its act is still on: after a pause or a seek Chrome loads only a little ahead of the picture,
    // and the loop would soon be dry again. What is in the cache is not fetched twice
    unload();
    if (wanted && !failed) load();
  };

  const cover = () => {
    phase = 'covered';
    clearTimeout(timer);
    clearTimeout(comingIn);
    cancelPicture?.();
    video.pause();
    if (!shown) {
      settle();
      return;
    }
    show(false);
    timer = setTimeout(settle, COVERED_MS);
  };

  const fail = (why: unknown) => {
    if (failed) return;
    failed = true;
    console.warn('[landing] clip could not play; keeping the still', why);
    onFailed();
    cover();
  };

  const play = () => {
    video.muted = true;
    video.play()?.catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') {
        // a pause or the end of its download overtook this play(); nothing failed
        console.debug('[landing] clip play() interrupted', error);
        return;
      }
      fail(error);
    });
  };

  const goOn = () => {
    video.playbackRate = 1;
    resumes = { left: RESUME_ATTEMPTS, at: performance.now() };
    play();
  };

  const start = () => {
    phase = 'on';
    clearTimeout(timer);
    cancelPicture = onNextPicture(video, () => {
      show(true);
      // where all of a picture moves, two different ones over each other are a blur
      video.playbackRate = 0;
      comingIn = setTimeout(() => {
        if (wanted) goOn();
        else video.playbackRate = 1;
      }, COVERED_MS);
    });
    goOn();
  };

  const isWaiting = () => phase === 'held' && wanted;

  const startWhenReady = () => {
    if (!isWaiting()) return;
    clearTimeout(timer);
    if (canPlayThrough()) start();
    else if (video.readyState === HTMLMediaElement.HAVE_ENOUGH_DATA) timer = setTimeout(() => isWaiting() && start(), FULL_AFTER_MS);
  };

  /**
   * At a rate of 0 the loop stays on its first picture, and the browser loads it as one that plays. Paused, it would
   * not: Chrome stops part of the way on a mobile line, and an iPhone loads no picture before play().
   */
  function hold() {
    phase = 'held';
    clockFromHere();
    video.playbackRate = 0;
    play();
    startWhenReady();
  }

  function load() {
    video.replaceChildren(...sources.map(({ src, type }) => Object.assign(document.createElement('source'), { src, type })));
    hold();
  }

  // a pause the page did not ask for (WebKit stops at the loop's wrap)
  const onPause = () => {
    // it stands still as it comes in, and is played when it goes on
    if (phase !== 'on' || !wanted || video.playbackRate === 0) return;
    if (performance.now() - resumes.at > RESUME_COOLDOWN_MS) resumes.left = RESUME_ATTEMPTS;
    if (resumes.left <= 0) return;
    resumes.left -= 1;
    resumes.at = performance.now();
    if (resumes.left === 0) console.warn('[landing] clip keeps pausing itself; leaving it on its last frame');
    play();
  };

  const onWaiting = () => {
    if (phase !== 'on' || !wanted) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      // asked of the loop itself: WebKit says 'playing' a third of a second after it goes on
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) cover();
    }, DRY_AFTER_MS);
  };

  const onError = ({ target }: Event) => {
    // the browser goes on to the next file by itself
    if (target === video || target === video.lastElementChild) fail(video.error ?? 'none of its files');
  };

  const listeners: [type: string, listener: () => void][] = [
    // from here on the pictures come: what it took to ask for them says nothing about the line
    ['loadedmetadata', clockFromHere],
    ['canplay', startWhenReady],
    ['canplaythrough', startWhenReady],
    ['progress', startWhenReady],
    ['waiting', onWaiting],
    ['pause', onPause],
  ];
  listeners.forEach(([type, listener]) => video.addEventListener(type, listener));
  // on the way down: a file's own error does not bubble
  video.addEventListener('error', onError, true);

  return {
    follow(act) {
      const wants = act.inView && act.mayMove;
      if (failed || (act.inView === inView && wants === wanted)) return;
      inView = act.inView;
      wanted = wants;
      if (phase === 'empty' && wanted) load();
      else if (phase === 'held') {
        if (wanted) hold();
        else if (isWhole()) video.pause();
        else unload();
      } else if (phase === 'on') {
        if (wanted) goOn();
        else if (inView || isWhole()) {
          clearTimeout(timer);
          video.pause();
        } else cover();
      }
    },

    dispose() {
      listeners.forEach(([type, listener]) => video.removeEventListener(type, listener));
      video.removeEventListener('error', onError, true);
      cancelPicture?.();
      wanted = false;
      video.pause();
      unload();
    },
  };
}

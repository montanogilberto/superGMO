/**
 * The players of the story's videos and voices. Scenes begin when the server says so, not when somebody taps, and Safari
 * (every browser on an iPhone) only gives sound to a player that was loaded during a tap. So there is one of each for the
 * whole visit, loaded at the first tap in the menu.
 */
export const storyVideo = document.createElement('video');
storyVideo.playsInline = true;
storyVideo.preload = 'auto';
export const storyVoice = document.createElement('audio');

/** Calls back on every tap or key that lets the page make sound. Returns how to stop. */
export function onGesture(run: () => void): () => void {
  const events = new AbortController();
  for (const type of ['click', 'touchend', 'keydown'] as const) {
    // A swipe also ends in `touchend`, but gives no permission.
    window.addEventListener(type, () => { if (navigator.userActivation?.isActive !== false) run(); }, { capture: true, signal: events.signal });
  }
  return () => events.abort();
}

export function listenForFirstTap(): void {
  const stop = onGesture(() => {
    stop();
    // One that is already telling something asks for its own tap: loading it would start it over.
    for (const player of [storyVideo, storyVoice]) if (!player.getAttribute('src')) player.load();
  });
}

/** The browser wants a tap before it makes any sound. */
export const refused = (e: unknown): boolean => e instanceof DOMException && e.name === 'NotAllowedError';

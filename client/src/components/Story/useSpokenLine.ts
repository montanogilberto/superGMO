import { useEffect, useState } from 'react';
import type { TextSceneId } from '@sgmo/shared';
import { settings } from '../../utils/settings';
import { onGesture, refused, storyVoice } from '../../utils/storyMedia';

/** `<scene>-<line>.mp3`, made by tools/story-voices. */
const VOICES = import.meta.glob<string>('../../assets/voices/*.mp3', { eager: true, query: '?url', import: 'default' });
const voiceOf = (scene: TextSceneId, line: number) => VOICES[`../../assets/voices/${scene}-${line + 1}.mp3`];

/** Says the line on screen. True while the browser refuses to make a sound until the player touches the page. */
export function useSpokenLine(scene: TextSceneId, line: number, on: boolean): boolean {
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    const url = voiceOf(scene, line);
    if (!url || !on) return;
    let over = false;
    storyVoice.src = url;
    storyVoice.volume = settings.get().volume;
    const say = () => storyVoice.play().then(() => setSilent(false), (e: unknown) => { if (!over && refused(e)) setSilent(true); });
    void say();
    const stopListening = onGesture(() => { if (storyVoice.paused && storyVoice.currentTime === 0) void say(); });
    // The next one starts without waiting for the network.
    const next = voiceOf(scene, line + 1);
    if (next) void fetch(next).catch(() => undefined);
    return () => { over = true; stopListening(); storyVoice.pause(); storyVoice.removeAttribute('src'); };
  }, [scene, line, on]);
  return silent;
}

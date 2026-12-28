import { useEffect, useRef, useState } from 'react';
import { STORY, readingTime, storyLine } from '@sgmo/shared';
import type { GameView } from '../../net/view';
import { settings } from '../../utils/settings';
import { useStore } from '../../utils/store';
import { Speech } from './Speech';
import './Story.css';

/** What the cousins say while they play: on arrival, and before the third zone. It never stops the game. */
export function Radio({ view }: { view: GameView }) {
  const { lang } = useStore(settings);
  const [now, setNow] = useState<{ talk: 0 | 1; line: number } | null>(null);
  const told = useRef(-1);
  const { phase, world, level, zone, zoneActive } = view;
  const playing = phase === 'playing' && !view.training;

  useEffect(() => { if (phase === 'loading' || phase === 'lobby') { told.current = -1; setNow(null); } }, [phase, world, level]);
  useEffect(() => {
    if (!playing || zoneActive) return;
    const talk = zone === 0 ? 0 : zone === 2 ? 1 : null;
    if (talk === null || told.current >= talk) return;
    told.current = talk;
    setNow({ talk, line: 0 });
  }, [playing, zone, zoneActive]);

  const talk = now ? STORY[lang].radio[world][level - 1]?.[now.talk] : undefined;
  const raw = now ? talk?.[now.line] : undefined;
  useEffect(() => {
    if (!raw || !playing) return;
    const timer = setTimeout(() => setNow((n) => (n && talk && n.line + 1 < talk.length ? { ...n, line: n.line + 1 } : null)), readingTime(raw) * 1000);
    return () => clearTimeout(timer);
  }, [raw, talk, playing]);

  return <div className="radio" aria-live="polite" data-testid="radio">{raw && playing && <Speech key={raw} line={storyLine(raw)} />}</div>;
}

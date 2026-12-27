import { LEVELS_PER_WORLD, WORLDS, clearedIn, levelUnlocked, worldCompleted, worldIndex, worldUnlocked, type Mission, type Progress, type WorldId } from '@sgmo/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { WorldCarousel } from '../../game/WorldCarousel';
import { useT, useWorldText } from '../../i18n/useT';
import { campaign } from '../../utils/progress';
import { useStore } from '../../utils/store';

export const PREVIEWS = import.meta.glob<string>('../../assets/worlds/*.jpg', { eager: true, query: '?url', import: 'default' });

export interface WorldCard {
  id: WorldId; difficulty: number; unlocked: boolean; cleared: number; percent: number; bossBeaten: boolean; preview: string | undefined;
  levels: { level: number; cleared: boolean; unlocked: boolean }[];
}
export function cardsOf(p: Progress): WorldCard[] {
  return WORLDS.map(({ id, difficulty }) => ({
    id, difficulty, unlocked: worldUnlocked(p, id), cleared: clearedIn(p, id), percent: Math.round((clearedIn(p, id) / LEVELS_PER_WORLD) * 100), bossBeaten: worldCompleted(p, id),
    preview: PREVIEWS[`../../assets/worlds/${id}.jpg`],
    levels: Array.from({ length: LEVELS_PER_WORLD }, (_, i) => ({ level: i + 1, cleared: i < clearedIn(p, id), unlocked: levelUnlocked(p, { world: id, level: i + 1 }) })),
  }));
}
/** The level to suggest in a world: the first one still to win, or the last. */
const suggested = (c: WorldCard) => Math.min(LEVELS_PER_WORLD, c.cleared + 1);

export function useWorldSelect(initial: Mission) {
  const t = useT();
  const text = useWorldText();
  const { progress } = useStore(campaign);
  const cards = useMemo(() => cardsOf(progress), [progress]);
  const [index, setIndex] = useState(() => Math.max(0, worldIndex(initial.world)));
  const [level, setLevel] = useState(initial.level);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const carousel = useRef<WorldCarousel | null>(null);
  const [scene, setScene] = useState<'loading' | 'ready' | 'none'>('loading');
  const card = cards[index]!;

  const select = (i: number) => {
    const next = Math.max(0, Math.min(cards.length - 1, i));
    if (next === index) return;
    setIndex(next);
    setLevel(suggested(cards[next]!));
  };
  const latest = useRef(select);
  latest.current = select;

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    let live = true;
    void import('../../game/WorldCarousel').then((m) => {
      if (!live) return;
      carousel.current = new m.WorldCarousel(host, index, (i) => latest.current(i));
      carousel.current.setUnlocked(cards.map((c) => c.unlocked));
      setScene('ready');
    }).catch((e: unknown) => { console.warn('[worlds] no 3D view, using the cards only', e); if (live) setScene('none'); });
    return () => { live = false; carousel.current?.dispose(); carousel.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { carousel.current?.setUnlocked(cards.map((c) => c.unlocked)); }, [cards]);
  useEffect(() => {
    carousel.current?.setSelected(index);
    const row = strip.current; const el = row?.children[index] as HTMLElement | undefined;
    // Not `scrollIntoView`: it would also scroll the page.
    if (row && el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.clientWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [index]);

  const open = card.levels[level - 1]?.unlocked === true;
  return { t, text, cards, card, index, level, stage, strip, scene, progress, select, setLevel, open, mission: { world: card.id, level } satisfies Mission, previous: index > 0 ? cards[index - 1]!.id : null };
}

import type { Perks } from '@sgmo/shared';
import { useT } from '../i18n/useT';

/** The permanent advantages of completing a world, in words. */
export function PerkList({ perks }: { perks: Partial<Perks> }) {
  const t = useT();
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <span className="perks">{[
      perks.lives && `+${perks.lives} ${t('perk_lives')}`, perks.armor && `${percent(perks.armor)} ${t('perk_armor')}`, perks.shield && `${percent(perks.shield)} ${t('perk_shield')}`,
      perks.ammo && `${percent(perks.ammo)} ${t('perk_ammo')}`, perks.weapon && `${t('perk_weapon')} ${t(`weapon_${perks.weapon}`)}`,
    ].filter(Boolean).join(' · ')}</span>
  );
}

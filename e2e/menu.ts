import type { Mission } from '@sgmo/shared';
import type { Page } from 'playwright-core';

/** Without a `mission`, the first level this player has not won. Any other has to be open for them (see campaign.ts). */
export interface MatchChoices { character?: 'gael' | 'gilbertito' | 'grom' | 'zul'; weapon?: 'rifle' | 'heavy'; level?: 'campaign' | 'map' | 'bootcamp'; mission?: Mission; mode?: 'side' | 'shoulder' }
const on = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);

/** Goes through the menu's steps up to the last one, leaving what is not given as it was. */
export async function prepareMatch(p: Page, players: 'solo' | 'online', { character, weapon, level, mode }: MatchChoices = {}): Promise<void> {
  await on(p, `menu-${players}`).click();
  // Whoever has played before starts at the last step.
  if (await on(p, 'wizard').getAttribute('data-step') === 'mission') for (let i = 0; i < 2; i++) await on(p, 'wizard-back').click();
  if (character) await on(p, `character-${character}`).click();
  await on(p, 'wizard-next').click();
  if (weapon) await on(p, `weapon-${weapon}`).click();
  await on(p, 'wizard-next').click();
  if (level) await on(p, `level-${level}`).click();
  if (mode) await on(p, `mode-${mode}`).click();
}
/** From the last step to the match, or to the room when playing online. */
export async function confirmMatch(p: Page, players: 'solo' | 'online', { level, mission }: MatchChoices = {}): Promise<void> {
  await on(p, 'wizard-start').click();
  if (level === 'bootcamp' || level === 'map') return;
  if (players === 'online') { if (!mission) return; await on(p, 'change-mission').click(); }
  if (mission) { await on(p, `world-${mission.world}`).click(); await on(p, `level-${mission.level}`).click(); }
  await on(p, 'world-play').click();
}
/** Goes through the menu and starts the match, or opens the room when playing online. */
export async function startMatch(p: Page, players: 'solo' | 'online', choices?: MatchChoices): Promise<void> {
  await prepareMatch(p, players, choices);
  await confirmMatch(p, players, choices);
}

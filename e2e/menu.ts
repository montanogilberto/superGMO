import type { Page } from 'playwright-core';

export interface MatchChoices { character?: 'gael' | 'gilbertito' | 'grom' | 'zul'; weapon?: 'rifle' | 'heavy'; level?: 'map' | 'jungle' | 'bootcamp'; mode?: 'side' | 'shoulder' }
const on = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);

/** Goes through the menu's steps up to the last one, leaving what is not given as it was. Without a level it goes straight to the jungle, not to the map. */
export async function prepareMatch(p: Page, players: 'solo' | 'online', { character, weapon, level = 'jungle', mode }: MatchChoices = {}): Promise<void> {
  await on(p, `menu-${players}`).click();
  // Whoever has played before starts at the last step.
  if (await on(p, 'wizard').getAttribute('data-step') === 'mission') for (let i = 0; i < 2; i++) await on(p, 'wizard-back').click();
  if (character) await on(p, `character-${character}`).click();
  await on(p, 'wizard-next').click();
  if (weapon) await on(p, `weapon-${weapon}`).click();
  await on(p, 'wizard-next').click();
  await on(p, `level-${level}`).click();
  if (mode) await on(p, `mode-${mode}`).click();
}
/** Goes through the menu and starts the match, or opens the room when playing online. */
export async function startMatch(p: Page, players: 'solo' | 'online', choices?: MatchChoices): Promise<void> {
  await prepareMatch(p, players, choices);
  await on(p, 'wizard-start').click();
}

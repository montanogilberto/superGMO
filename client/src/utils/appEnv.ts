/**
 * Origin of the game server (Colyseus). Empty = the page's own origin, which is how both the dev proxy
 * and the production container work. Only set it if the client is hosted somewhere else.
 */
export const GAME_SERVER_URL: string = (import.meta.env.VITE_GAME_SERVER_URL as string | undefined)?.replace(/\/$/, '') || window.location.origin;

/** Address of manuGames, the menu of games. An empty variable counts as missing. */
export function homeUrl(configured: string | undefined, dev: boolean): string {
  return configured?.trim() || (dev ? 'http://localhost:5194' : 'https://manugames.azurewebsites.net');
}
export const HOME_URL: string = homeUrl(import.meta.env.VITE_HOME_URL as string | undefined, import.meta.env.DEV);

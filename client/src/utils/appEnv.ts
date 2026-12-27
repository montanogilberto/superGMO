/**
 * Origin of the game server (Colyseus). Empty = the page's own origin, which is how both the dev proxy
 * and the production container work. Only set it if the client is hosted somewhere else.
 */
export const GAME_SERVER_URL: string = (import.meta.env.VITE_GAME_SERVER_URL as string | undefined)?.replace(/\/$/, '') || window.location.origin;

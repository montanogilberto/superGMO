import { expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { origin: 'http://game.test' } });
const { homeUrl } = await import('../src/utils/appEnv');

it('goes to the menu of games of each environment unless another address is configured', () => {
  expect(homeUrl(undefined, true)).toBe('http://localhost:5194');
  expect(homeUrl(undefined, false)).toBe('https://manugames.azurewebsites.net');
  expect(homeUrl(' ', false)).toBe('https://manugames.azurewebsites.net');
  expect(homeUrl('https://juegos.example', true)).toBe('https://juegos.example');
});

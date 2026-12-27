# superGMO rating

**Overall: 7.4 / 10.** A very solid technical base for a first milestone. The engineering is ahead of the game itself: there is only one short level, and it is not ready for a public launch.

Reviewed 2026-12-27 at commit `40d6c46` plus the uncommitted changes present that day.

## Scores

| Area | Weight | Score | Your score | Why |
|---|---:|---:|---:|---|
| Architecture, code and docs | 15% | 9 | | Clean `shared` / `server` / `client` split; the simulation knows nothing about sockets; the README matches the code |
| Multiplayer and networking | 15% | 9 | | Server decides everything; prediction, interpolation, reconnection and page reload all work |
| Security | 15% | 8 | | Strong invitations and input validation; one visitor can fill the server |
| Testing | 15% | 8 | | Real network and browser tests; no client unit tests and no CI |
| Gameplay and content | 15% | 5 | | Good co-op ideas, but one level that bots finish in about 80 seconds |
| Interface and accessibility | 10% | 7 | | Clear screens, touch controls, two languages; some waits show no activity |
| Performance | 5% | 7 | | 61 fps on this Mac; heavy first download; not measured on a real phone |
| Launch readiness | 10% | 5 | | Good Dockerfile; no CI, no metrics, single instance only |

Scale: 5 = works but clearly incomplete, 7 = good, 9 = excellent. Scores are a judgement; the evidence is below.

## What was run

| Check | Result |
|---|---|
| `npm run typecheck` | Passes |
| `npm test` | 34 of 34 pass, 85 s |
| Client and server build | Passes, with a large-chunk warning |
| Browser scenarios `play`, `network`, `invites`, `boss` | All checks pass, no page errors |
| `npm audit --omit=dev` | Server: 0. Client: 7 high, all from one `domutils` chain under `@ionic/react` 9 |

Not checked: the Docker image, a real phone, a real mobile network, load with many rooms, and sound.

## Strengths

- **Cheating is hard.** The browser sends only intentions. Sending inputs faster does not move a player faster, and there is a test for it.
- **Invitations are carefully designed.** 256-bit single-use tokens, stored as a hash, and spent only when the guest really joins. Colyseus' public join routes are closed.
- **Disconnections are handled well.** The match pauses, the seat is held, and a reload returns the player to the same place.
- **Co-op matters in the rules.** Rescues, teamwork bonuses and a shared camera limit give players reasons to stay together.
- **The browser tests are realistic.** They read the QR from screen pixels and play with two Chrome windows.

## Problems to fix

The first three come from reading the code; they were not reproduced.

### High

1. **One visitor can fill the server.** The 200-room limit is global, and nothing limits open rooms per IP ([app.ts:57](server/src/app.ts#L57)). At 10 rooms per minute, and with lobbies lasting 30 minutes, one IP could hold every room after about 20 minutes.
   *Fix:* limit simultaneous rooms per IP.
2. **Joining can hang forever.** `attach()` finishes only when the first state arrives ([GameSession.ts:97](client/src/net/GameSession.ts#L97)). If the room closes before that, the button keeps spinning until the page is reloaded.
   *Fix:* reject the promise when the room closes, and add a timeout.
3. **The menu can start two sessions at once.** After a reload it tries to recover the old match without showing it, while the buttons stay active ([MenuLogic.ts:16](client/src/pages/game/Menu/MenuLogic.ts#L16)). Creating a room during that time can conflict with the recovered one.
   *Fix:* show "Recuperando tu partida…" and disable the buttons until it finishes.

### Medium

4. **Very little content.** One level, four zones and one boss. Bots won 10 of 10 simulated runs in 68–91 seconds, with no net loss of lives. People will be slower, but this suggests it is short and possibly too easy.
5. **No CI.** Tests run only when someone remembers to run them.
6. **No client unit tests.** `client/test` is empty. Prediction and interpolation are pure logic and easy to test.
7. **Wrong error message.** Any failure loading the engine, including a network failure, says the browser cannot show 3D ([PlayLogic.ts:63](client/src/pages/game/Play/PlayLogic.ts#L63)).
8. **Vulnerable client dependencies.** npm's only automatic fix is going back to Ionic 8. Check whether the game ever reaches that code before deciding.
9. **Heavy first load.** The main file is 1.7 MB (413 KB compressed) before the 3D engine, which adds 149 KB compressed.

### Low

10. Ready, Start, New invitation and Play again show no activity while they wait for the server ([LobbyView.tsx:64](client/src/pages/game/Lobby/LobbyView.tsx#L64)).
11. No `Content-Security-Policy` header.
12. ESLint is not installed, although the code has comments that disable its rules.
13. `jumpHeld` in [GameSim.ts:16](server/src/sim/GameSim.ts#L16) is never read.
14. The page blocks zoom (`maximum-scale=1`), which hurts low-vision players in the menus.

## What would raise the score

| Step | Areas it improves |
|---|---|
| 1. Fix problems 1, 2 and 3 | Security, interface |
| 2. Add CI with type check, tests and build | Testing, launch readiness |
| 3. Test with real people on real phones, then adjust difficulty | Gameplay, performance |
| 4. Add a second level and more enemy variety | Gameplay |
| 5. Add basic metrics: active rooms, disconnections, tick time | Launch readiness |

Accounts, statistics and leaderboards are still a proposal in [backend-integration.md](docs/backend-integration.md), so they were not scored.

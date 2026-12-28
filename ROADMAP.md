# superGMO: what is built and the road to 10 worlds

Updated 2026-12-27. The checks below were run on branch `feat/ten-worlds`: version 8 of `main` (`3c6be60`) merged with the 10 worlds and the story.

**Goal:** a campaign of 10 worlds with 5 levels each, 50 levels in total.

| | State |
|---|---|
| **In this folder** | The 10 worlds with 50 levels, alone or with two people online |

## 1. What is built in this folder

| Area | Working today |
|---|---|
| Game modes | Single player and 2-player online co-op, on computer and phone. Two cameras to choose from: classic (side) and third person |
| Joining | Private rooms, single-use QR and 6-character code, WhatsApp sharing, never a third player |
| Campaign | 10 worlds with 5 levels each, world select screen, saved progress and rewards. See section 2 |
| Story | Prologue, arrival at each world, boss scenes, radio talk in all 50 levels, epilogue. Selva 5 and the training use videos. Both players vote to skip. Its 28 pictures are not made yet ([prompts](docs/story-prompts.md)) |
| Training | A short course outside the campaign: run, climb and fight against the clock |
| T-Rex | In every level of the Selva: tamed with meat, ridden, with cannons and its own life |
| Voice | Voice chat between the two players |
| Enemies | Grunt, gunner, drone, generator, and the boss *Coloso de Hierro* with 4 attacks and a faster second half |
| Weapons and pickups | Rifle or heavy rifle to start with; spread, laser, health, extra life and meat in the levels |
| Co-op rules | Rescue a fallen teammate, teamwork and full-squad bonuses, shared camera limit, 5 lives per level |
| Characters | Gael Soldier (player 1) and Gilbertito Soldier (player 2), modelled and rigged |
| Network | The server decides everything; movement prediction, pause and recovery after a disconnection or page reload |
| Graphics | Three quality settings, generated textures, sky, fog, shadows, foliage, glow and explosions |
| Sound | Synthesized effects, and synthesized music for each world |
| Interface | Menu, lobby, HUD, touch controls, options, how to play, Spanish and English |
| Publishing | Dockerfile that serves the page and the game from one container |

### Check results

| Check | Result |
|---|---|
| `npm run typecheck` | Passes |
| `npm run build` | Passes, with a large-file warning (main file 1.8 MB, 457 KB compressed) |
| `npm test` | 164 of 164 pass |
| Browser: `network`, `invites`, `campaign`, `boss`, `play` | Pass |
| Browser: third person, T-Rex, training, weapons, buttons, voice, story, videos, opening, screens | Pass |
| Browser: 10 worlds and their bosses | All open without errors. Loading took up to 45 s on a very busy computer |

Not checked: a real phone, a real mobile network, the Docker image, sound, and many rooms at once.

### Not in this folder yet

- Accounts, statistics and leaderboards ([proposal](docs/backend-integration.md))

## 2. The 10 worlds

Worlds are played in order: completing one opens the next. Inside a world, winning a level opens the following one.
Names are the ones used in the game. Every world has its own enemies, dangers and boss.

| # | World | Difficulty | Dangers | Boss (health) | Reward for completing it |
|---:|---|---:|---|---|---|
| 1 | **Selva** | 1 | Mud, shells | Coloso de Hierro (4,800) | Start with the spread weapon |
| 2 | **Playa** | 1 | Tide, mines, shells | Cangrejo Acorazado (4,600) | +1 life |
| 3 | **Ciudad** | 2 | Fire, steam, missiles | Behemot (5,000) | 8% less enemy damage |
| 4 | **Desierto** | 2 | Quicksand, sandstorm, shells | Gusano de Arena (5,000) | +25% ammunition |
| 5 | **Nieve** | 3 | Deep snow, blizzard, icicles | Yeti Glacial (5,200) | +1 life |
| 6 | **Volcán** | 3 | Lava, geysers, lava bombs | Titán de Magma (5,400) | 35% less danger damage |
| 7 | **Fábrica** | 4 | Acid, conveyor belts, presses | Maestro de la Forja (5,600) | Start with the laser |
| 8 | **Océano** | 4 | Currents, vents, depth charges | Kraken (5,700) | 8% less enemy damage |
| 9 | **Planeta Alien** | 5 | Slime, spores, plasma | Reina de la Colmena (5,900) | +25% ammunition, 15% less danger damage |
| 10 | **Espacio** | 5 | Gravity wells, lasers, meteors | Señor Supremo (6,600) | +2 lives, 10% less enemy damage |

### The 50 levels

| World | Level 1 | Level 2 | Level 3 | Level 4 | Level 5 (boss) |
|---|---|---|---|---|---|
| Selva | Desembarco verde | Ruinas perdidas | Pantano enemigo | Fuego en la maleza | El Coloso |
| Playa | Cabeza de playa | La estación de radar | Campo minado | Bajo los morteros | Pinzas de acero |
| Ciudad | Avenida tomada | Sin señal | Barrio en llamas | Lluvia de misiles | El Behemot |
| Desierto | Mar de dunas | Oro negro | Ojo de la tormenta | Templo sepultado | Lo que hay debajo |
| Nieve | Bajo cero | Estación polar | Lluvia de hielo | La gran ventisca | Guarida del Yeti |
| Volcán | Tierra quemada | La perforación | Campo de géiseres | Cielo de fuego | Corazón del volcán |
| Fábrica | Turno de noche | Línea de montaje | Derrame químico | Producción total | La Forja |
| Océano | Descenso | El reactor hundido | Fumarolas | Cargas de profundidad | El abismo |
| Planeta Alien | Primer contacto | Bosque de esporas | La colmena | Tormenta de plasma | La Reina |
| Espacio | Muelle orbital | Red de láseres | Pozo de gravedad | Lluvia de meteoros | El Señor Supremo |

Every world follows the same shape:

| Level | Zones | Main idea |
|---:|---:|---|
| 1 | 3 | Meet the world and its enemies |
| 2 and 3 | 3 | Destroy an objective, such as a generator or a radar |
| 4 | 4 | The longest fight, with an objective |
| 5 | 3 | Two fights, then the boss. The jungle has 4 zones: it is the original level, with its videos |

### How progress works

- The host chooses the level among those they have unlocked, and both players play it together.
- Each player gets their own experience and progress. A level still locked for the guest gives them experience only.
- Progress is saved in the browser and signed by the server, so it cannot be edited. It needs no account, but it does not follow the player to another device.

### Progress of the work

| Part | State |
|---|---|
| Rules, 50 levels, enemies and bosses | Done |
| Server: level choice, unlocking, transitions, rewards | Done, with tests |
| Difficulty | Bots won all 600 simulated runs, alone and in pairs. People have not played it |
| 3D scenery, light, weather and music of each world | Done. Nobody has listened to the music yet |
| World select screen, lobby and results | Done |
| Browser tests | Done: `npx tsx e2e/worlds.ts` and `npm run e2e -- campaign` |
| Merge with `main` | Done on branch `feat/ten-worlds`; not merged into `main` yet |

## 3. Next steps, in order

### Step 1. Finish the worlds

- [x] Scenery, light, weather and music for the 10 worlds
- [x] World select screen with name, preview, difficulty, progress, boss and locked state
- [x] "Next level" and rewards on the results screen
- [x] [`docs/worlds.md`](docs/worlds.md): how to add a world

*Done when:* the 50 levels open in the browser, and two players move from one level to the next together.

### Step 2. Merge and secure

- [x] Commit the current work **before** the merge, so there is a point to go back to (`f607e56`).
- [x] Merge the worlds with version 8, on branch `feat/ten-worlds`.
- [ ] Merge that branch into `main`.
- [x] Run every check again on the merged code.
- [ ] Play the jungle boss level, by a person, to confirm it feels the same.
- [x] Fix the "both see the same enemies" check in [e2e/run.ts](e2e/run.ts). It failed twice because there were no enemies on either screen to compare, so it does not show a sync error.
- [x] Add CI: type check, tests and build (`.github/workflows/`).

*Done when:* everything is committed, CI is green, and `play` passes 10 times in a row.

### Step 3. Test with real people

- [ ] Play worlds 1 to 3 with two people on real phones, then adjust difficulty and length.
- [ ] Check that each danger is understood without reading a tutorial.
- [ ] Measure frames per second at low quality in every world, not only the jungle.
- [ ] Continue with worlds 4 to 10.

### Step 4. Prepare the launch

- [ ] Set `PROGRESS_SECRET` on the published server. Without it, a new one is created at every restart and **players lose their saved progress**.
- [x] Load each world's assets only when it is played.
- [ ] Show the right message when the game fails to load. A network failure also says the browser cannot show 3D ([PlayLogic.ts](client/src/pages/game/Play/PlayLogic.ts)).
- [ ] Basic metrics: active rooms, disconnections, server tick time.

### Step 5. Accounts (optional)

- [ ] Progress on any device, statistics and leaderboards. They depend on the decisions in the [backend proposal](docs/backend-integration.md).

## 4. Things to watch

- **Difficulty is only proven with bots.** They win every time, which shows that no level is impossible, not that it is fun or fair.
- **50 levels can feel repetitive.** All worlds share the same five-level shape. If players notice, change the shape of some levels before adding more.
- **A room closes after 120 minutes.** Nobody will finish the campaign in one sitting, so recovering saved progress must work well.

## 5. Ideas for later

From the earlier 10-level plan, not included in the 10 worlds:

- A moving train, with jumps between wagons. It needs holes in the ground, which the game does not have.
- Rescuing hostages.
- Enemies with a shield, where one player distracts and the other flanks.
- Switches and doors that need both players.
- A level with two bosses at once.

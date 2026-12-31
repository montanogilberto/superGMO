# Mundos y niveles

La campaña tiene 10 mundos con 5 niveles cada uno. Las **reglas** de un mundo están en `shared/` y su **aspecto y sonido** en `client/`.
El motor, el servidor y las pantallas no conocen ningún mundo en particular.

| Pieza | Archivo | Qué hace |
|---|---|---|
| Mundo (reglas) | `shared/src/worlds/<mundo>.ts` | Enemigos, jefe, peligros, zonas de cada nivel, premio |
| Mundo (aspecto) | `client/src/worlds/<mundo>.ts` | Terreno, escenario, luz, clima, música, modelos de enemigos |
| `LevelManager` | `shared/src/LevelManager.ts` | Qué nivel se juega y a cuál se puede pasar. Lo usa el servidor |
| `WorldManager` | `client/src/game/WorldManager.ts` | Descarga un mundo solo cuando se juega y lo pone en escena |
| Progreso | `shared/src/progress.ts` | Qué está abierto, premios, experiencia |
| Comportamientos | `server/src/sim/brains.ts`, `boss.ts` | Movimientos reutilizables de enemigos y ataques de jefe |
| Peligros | `shared/src/hazards.ts`, `client/src/game/hazardView.ts` | Charcos, pulsos, corrientes de aire o agua y proyectiles del cielo |

## Agregar un mundo

TypeScript marca como error cualquier paso que falte, salvo la imagen.

1. Agrega su nombre al tipo `WorldId`.
2. Crea `shared/src/worlds/<mundo>.ts` con `defineWorld` y ponlo en `WORLDS` (`shared/src/worlds/index.ts`), en el lugar que le toca en la campaña.
3. Crea `client/src/worlds/<mundo>.ts`, que exporta un `WorldModule`: un modelo por cada enemigo y un aspecto por cada peligro que usan las reglas.
4. Regístralo en `MODULES` (`client/src/game/WorldManager.ts`).
5. Agrega su isla en `client/src/game/dioramas.ts` y sus textos en `client/src/i18n/worlds.ts` (español e inglés).
6. Comprueba que se puede ganar: `npx vitest run server/test/campaign.test.ts` (dos bots juegan cada nivel).
7. Haz su imagen para el menú: `npm run build && npx tsx e2e/worlds.ts previews <mundo>`.

### Zonas

Cada zona es un texto: `'marine x2 crab | gull x3'` son dos oleadas. Si aparece el objetivo del mundo, la zona termina al destruirlo; si aparece el jefe, es la última.

### Bandera

Todos los niveles terminan igual, sin escribir nada en el mundo: al despejar la última zona se abre el camino a una escalera y un asta (`shared/src/finale.ts`, con la piedra de cada mundo: su estilo `ruin`). Entre más alto se toma, mejor premio: de 500 a 5,000 puntos, medalla y hasta 50 de experiencia (`FLAG` en `shared/src/config.ts`). En pareja, cada quien toma la suya; desde la primera, el otro tiene 20 s. El video de cierre se ve al caer el jefe; el final de cada mundo, después de la bandera. `DEBUG_START_ZONE=flag` empieza ahí.

### Jefes, recompensas y armas

Todos los números están en `shared/src/combat.ts`. El servidor tiene un sistema por responsabilidad, en `server/src/sim/combat/`:

| Sistema | Qué decide |
|---|---|
| `BossRewardSystem` | Qué suelta el jefe. Cuenta la vida que pierde, no los golpes: cada umbral paga una sola vez |
| `HealthPickupSystem` | Esfera de sanación (25 % de la salud) y botiquines de los niveles (40 puntos) |
| `WeaponUpgradeSystem` | Qué arma toca en cada tramo. Un arma peor nunca reemplaza a una mejor |
| `CombatBuffSystem` | Daño, energía, escudo, velocidad y ataque crítico, con su tiempo |
| `AdaptiveDifficultySystem` | Nota a quien batalla (salud, tiempo, daño recibido, intentos perdidos) y le acerca más sanación. Nunca cambia al jefe |

- **Umbrales** (vida que le queda al jefe): 85 % sanación, 70 % arma, 55 % escudo, 40 % sorpresa, 30 % crítico, 20 % arma exclusiva o sorpresa especial, 10 % sorpresa especial. En pareja, sanación, arma y escudo salen para cada quien. Además, cada 5 % puede traer algo más; en la fase crítica es más probable.
- **Fases**: defensiva (hasta 70 %), agresiva (hasta 45 %), vulnerable (hasta 20 %, con un punto débil que recibe 1.5 veces el daño y cambia de lugar cada 4 s) y crítica.
- **Armas** por nivel de la campaña, del 1 al 50: láser (1 a 5), plasma (6 a 10), cañón de riel (11 a 15) y tormenta (16 en adelante). Omega solo la sueltan los jefes desde el nivel 20, en su fase crítica. Se acaban con su munición.
- Los intentos perdidos se recuerdan mientras dure la sala; al salir al menú se olvidan.

## Progreso

- Ganar un nivel abre el siguiente. Ganar el quinto completa el mundo, abre el que sigue y da un premio permanente.
- En pareja, el anfitrión elige entre los niveles que **él** tiene abiertos. Cada jugador recibe su propia experiencia y su propio avance.
  Si el invitado aún no ha llegado a ese nivel, gana experiencia, pero su campaña no avanza.
- La partida empieza cuando los dos navegadores terminaron de cargar el nivel, o tras `LOAD_SECONDS`.
- El servidor firma el progreso y el navegador lo guarda. Nadie puede abrir mundos a mano, pero el progreso no pasa a otro dispositivo,
  y quien tenga una copia anterior puede volver a ella.
- **`PROGRESS_SECRET` debe ser fijo en cada ambiente.** Si cambia, los jugadores empiezan de nuevo.
  `npm run dev` crea uno en `node_modules/.progress-secret`.

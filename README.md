# superGMO

Videojuego 3D cooperativo para 2 jugadores en línea. Corre en el navegador, en computadora y en teléfono.
Es un producto independiente de GMO POS y de GMO Préstamos.

**Estado:** campaña de 10 mundos con 5 niveles cada uno, para uno o dos jugadores. Crear sala → elegir mundo → QR → el segundo jugador entra → ambos juegan el mismo nivel, vencen al jefe y siguen al siguiente mundo.
Hay dos cámaras para elegir: clásica (de lado) y tercera persona. **Entrenamiento** es un nivel corto, fuera de la campaña, con tres pruebas (correr, trepar, pelear), cronómetro y mejor tiempo del día.
Faltan las cuentas (ver [integración con el backend](docs/backend-integration.md)). Cómo funcionan y se agregan los mundos: [docs/worlds.md](docs/worlds.md).

Cada vez que se abre el juego se ve la cinemática inicial, que se puede omitir (**Omitir**) y volver a ver desde el menú (**Ver la historia**). El menú prepara la partida en tres pasos: personaje, arma y misión. Después de la primera partida abre directo en la misión; **Volver** permite cambiar personaje y arma. Quien entra con una invitación no la ve, para no gastar el tiempo del código.
En la campaña, quien juega solo elige después el mundo y el nivel; con compañero, los elige el anfitrión en la sala.

Cada nivel termina en la **bandera**: al despejar la última zona se abre el camino a una escalera y un asta. Entre más alto se toma, mejor premio (de 500 a 5,000 puntos, con medalla de bronce, plata u oro). En partidas de dos, cada quien toma la suya; desde la primera, el otro tiene 20 s. Escalera y asta en `shared/src/finale.ts`; premios en `FLAG` de `shared/src/config.ts`. `DEBUG_START_ZONE=flag` empieza ahí.

Los **jefes** tienen cuatro fases y sueltan ayudas en el suelo conforme pierden vida: sanación, armas, escudo, energía, velocidad y daño. Las armas mejoran a lo largo de la campaña, y a quien batalla le llega más sanación. Detalles: [docs/worlds.md](docs/worlds.md#jefes-recompensas-y-armas).

El **mapa de mundos** (una opción al elegir misión) une por ahora el entrenamiento y la Selva: islas de fieltro y cartón con puentes, por las que se camina hasta un botón para entrar. La Selva abre el siguiente nivel que le falta al anfitrión. En partidas de dos ambos caminan juntos, y solo se entra cuando los dos están en el mismo botón. Desde el resultado de cualquier nivel se puede ir al mapa, que muestra la mejor medalla de cada lugar (guardada en ese dispositivo). Los demás mundos se eligen en la campaña. Islas, puentes y botones: `shared/src/worldMap.ts`.

La historia se cuenta con escenas de diálogo; faltan sus 28 imágenes: [docs/story-prompts.md](docs/story-prompts.md). El nivel 5 de la Selva y el entrenamiento usan videos cortos en español (llegada, generador, emboscada, jefe y final).
La partida espera mientras tanto; en partidas de dos, ambos deben aceptar para omitir. Cada una sale una vez por sala. `STORY=off` en el servidor las apaga.

## Desarrollo

Requiere Node 22.12 o superior.

```bash
npm install
npm run dev
```

Abre `http://localhost:5174`. Para probar con un teléfono en la misma red, abre el juego **con la IP de la computadora**
(`http://192.168.x.x:5174`), no con `localhost`: el QR usa la dirección desde la que juega el anfitrión.

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Revisa tipos en `shared`, `server` y `client` |
| `npm test` | Reglas del juego, invitaciones, identidad y red con clientes reales de Colyseus (~80 s) |
| `npm run build` | Compila cliente y servidor |
| `npm start` | Sirve lo compilado en `:2567` |
| `npx tsx e2e/shoulder.ts` | Chrome juega el modo en tercera persona: apuntar, correr, recargar y partida de dos. Requiere `npm run build` |
| `npx tsx e2e/worlds.ts` | Abre los 10 mundos y sus jefes en Chrome y los fotografía. Con `previews` renueva las imágenes del menú |
| `npx tsx e2e/story.ts` | Recorre la historia en Chrome: prólogo, omitir entre los dos, radio y presentación del último jefe |
| `npx tsx e2e/ride.ts` | Doma al T-Rex con carne, lo monta, dispara sus cañones y lo ve morir, en Chrome: modo clásico, tercera persona y teléfono. Requiere `npm run build` |
| `npx tsx e2e/training.ts` | Chrome completa el entrenamiento militar: correr, trepar y pelear |
| `npx tsx e2e/opening.ts` | Cinemática inicial: empezar, omitir, volver a verla y no estorbar a los invitados |
| `npx tsx e2e/weapons.ts` | Elegir arma en el menú y en la sala, y jugar con ella. Requiere `npm run build` |
| `npx tsx e2e/videos.ts` | Videos de cada etapa en Chrome: se reproducen, se omiten entre los dos y continúan la partida. Requiere `npm run build` |
| `npm run make:videos` | Vuelve a grabar los videos de las etapas con el motor del juego. Diálogos y cámaras en `tools/stage-videos/scenes.ts`. Requiere Chrome y ffmpeg, en macOS |
| `npm run make:videos:sound` | Cambia solo el sonido de esos videos (voces, música y efectos), sin volver a grabar la imagen. Para usar voces propias: `tools/stage-videos/voices/README.md` |
| `npx tsx e2e/map.ts` | Mapa de mundos en Chrome: cruzar de un mundo a otro, entrar, volver con la medalla, y dos jugadores que se esperan. Requiere `npm run build` |
| `npx tsx e2e/characters.ts` | Elige a cada guerrero en el menú y juega con él en ambas cámaras: correr, agacharse, acostarse y trepar. Requiere `npm run build` |
| `blender -b --factory-startup --python art/cinematic_story.py -- <carpeta>`, lo mismo con `art/cinematic.py`, y luego `python3 art/cinematic_edit.py <carpeta> art/renders/cinematic.mp4` | Filma en Blender la cinemática inicial, *La última resistencia*, con los modelos del juego (~2 h) y la edita con títulos, voces, subtítulos y sonido. Las escenas editables son `art/cinematic_story.blend` y `art/cinematic.blend`; los diálogos, `tools/stage-videos/cinematic.ts`. Requiere Blender 4.5, ffmpeg y Pillow, en macOS |
| `npx tsx e2e/loot.ts` | Chrome vence a tres jefes en ambas cámaras: recompensas en el suelo, ventajas, armas mejoradas y las cuatro fases. Requiere `npm run build` |
| `npx tsx e2e/buttons.ts` | Pulsa los demás botones: opciones, cómo jugar, invitación, sala de dos, controles táctiles, salir, Inicio y jugar de nuevo. Requiere `npm run build` |
| `npx tsx e2e/voice.ts` | Dos ventanas de Chrome conectan el chat de voz con micrófonos simulados. Requiere `npm run build` |
| `npm run e2e -- play` | Dos ventanas de Chrome juegan de verdad. Escenarios: `play`, `network`, `boss`, `invites`, `campaign`. Requiere `npm run build` y Google Chrome |

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `shared/` | Ajustes del juego (`config.ts`), mundos y niveles (`worlds/`), progreso, física de movimiento, estado sincronizado y protocolo |
| `server/` | Colyseus: simulación autoritativa a 30 ticks/s, salas, invitaciones, identidad |
| `client/` | Ionic React (menús, sala, HUD) + three.js (juego). Cada mundo es un archivo de `src/worlds/` que se descarga al jugarlo |
| `art/` | Scripts de Blender que dan colores y esqueleto a los personajes: `rig_trex.py` crea `trex.glb` (el T-Rex que se monta; el 3MF original pesa 75 MB y no está en el repositorio), `rig_monster.py` crea `monster.glb` (el Coloso de Hierro) y `monster-small.glb` (los monstruos pequeños; el 3MF original pesa 78 MB y no está en el repositorio), `rig_soldier.py` crea el cuerpo de Gael (`soldier.blend`), `rig_gael_head.py` le pone su cabeza realista y el camuflaje, y crea `soldier.glb` (el modelo original de la cabeza pesa 43 MB y no está en el repositorio) y `rig_gilbertito_boy.py` crea `gilbertito-boy.glb` (Gilbertito; el modelo original pesa 190 MB y no está en el repositorio). Los `.blend` son los archivos editables. `rig_warriors.py` crea a los dos guerreros, `grom.glb` (orco) y `zul.glb` (chamán), con sus retratos, a partir de sus modelos 3MF de Tripo. `rig_gilbertito.py` es la versión anterior de Gilbertito, ya sin uso. Los retratos del menú son `gael-portrait.webp` y `gilbertito-portrait.webp` |
| `tools/` | `npm run build:gael`: versión anterior del personaje, sin Blender; su modelo ya no se usa en el juego, su retrato sí (sala) |
| `e2e/` | Pruebas con navegadores reales |

- El navegador solo envía **intenciones** (moverse, saltar, disparar, apuntar). Daño, vida, puntos, enemigos y jefe los decide el servidor.
- El movimiento propio se predice con la misma función que usa el servidor y se corrige con cada estado recibido. Lo demás se interpola 100 ms atrás.
- Si alguien se desconecta, la partida se pausa y su lugar se guarda `RECONNECT_SECONDS`. Funciona también al recargar la página.
- La cámara, la reaparición, las vidas, las armas y los enemigos se ajustan en `shared/src/config.ts`.

### Chat de voz

En partidas de dos, cada jugador activa la voz en la sala o durante el juego (tecla **V** para silenciar). El micrófono solo se abre cuando el jugador lo pide.

- El audio va **directo entre los dos navegadores** (WebRTC, cifrado). El servidor solo pasa los mensajes para conectarlos y no escucha ni guarda audio.
- Por ser conexión directa, cada navegador conoce la dirección de red del otro. Por eso no se intercambia nada hasta que **ambos** la activan.
- Los navegadores exigen **HTTPS** para el micrófono; `http://localhost` sirve, `http://192.168.x.x` no.
- `VOICE_STUN_URLS` usa por omisión un servidor público de Google. En algunas redes (datos móviles, oficinas) no hay ruta directa y hace falta un servidor **TURN** propio: `VOICE_TURN_URLS` y `VOICE_TURN_SECRET`.

### Invitaciones

El QR abre `/join/TOKEN`: 256 bits aleatorios, un solo uso, con vencimiento y cancelable por el anfitrión. El servidor guarda solo su hash.
El código de 6 caracteres apunta a la misma invitación. Las rutas públicas de Colyseus para crear o entrar a salas están cerradas:
la única entrada es canjear una invitación, y el servidor nunca admite un tercer jugador.
Abrir el enlace no gasta la invitación; se canjea al tocar **Unirme**, para que la vista previa de WhatsApp no la consuma.

## Publicar

```bash
docker build -t supergmo .
```

```bash
docker run -p 2567:2567 -e PUBLIC_URL=https://tu-dominio -e TRUST_PROXY=1 -e PROGRESS_SECRET supergmo
```

Un solo contenedor sirve página y juego. Condiciones:

- **`PROGRESS_SECRET`** definido en el ambiente, secreto y siempre el mismo. Sin él, cada reinicio borra el avance de los jugadores.
- **HTTPS y WebSockets** habilitados en el proxy o plataforma.
- **Una sola instancia.** Salas e invitaciones viven en memoria; con dos réplicas, el invitado podría caer en la que no tiene la sala. Escalar requiere Redis (`@colyseus/redis-presence` y driver) y mover ahí las invitaciones.
- **Reiniciar o desplegar termina las partidas en curso.**
- `TRUST_PROXY` debe ser el número real de proxies: con 0 detrás de un proxy, todos comparten el mismo límite de intentos.

### Botón "Inicio"

El menú principal, el fin de partida y la confirmación para salir de una partida tienen un botón **Inicio** que regresa, en la
misma pestaña, al menú de juegos manuGames. Durante una partida la cierra igual que **Sí, salir**. La dirección es `VITE_HOME_URL` y se fija **al compilar el
cliente**, no al arrancar el servidor:

| `VITE_HOME_URL` | Destino |
|---|---|
| Sin definir, `npm run dev` | `http://localhost:5194` |
| Sin definir, `npm run build` | `https://manugames.azurewebsites.net` |
| Definida | Esa dirección |

En desarrollo también puede ir en `client/.env.local`. Con Docker: `docker build --build-arg VITE_HOME_URL=https://otra-direccion -t supergmo .`

Variables disponibles: [.env.example](.env.example).

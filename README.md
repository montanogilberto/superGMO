# superGMO

Videojuego 3D cooperativo para 2 jugadores en línea. Corre en el navegador, en computadora y en teléfono.
Es un producto independiente de GMO POS y de GMO Préstamos.

**Estado: primer hito.** Crear sala → QR → el segundo jugador entra → ambos juegan el nivel de selva → vencen juntos al jefe.
También hay modo de un jugador y dos cámaras para elegir: clásica (de lado) y tercera persona. **Entrenamiento** es un nivel corto con tres pruebas (correr, trepar, pelear), cronómetro y mejor tiempo del día, para uno o dos jugadores. Falta el resto de la campaña y las cuentas (ver [integración con el backend](docs/backend-integration.md)).

Cada vez que se abre el juego se ve la cinemática inicial, que se puede omitir (**Omitir**) y volver a ver desde el menú (**Ver la historia**). El menú prepara la partida en tres pasos: personaje, arma y misión. Después de la primera partida abre directo en la misión; **Volver** permite cambiar personaje y arma. Quien entra con una invitación no la ve, para no gastar el tiempo del código.

Cada nivel termina en la **bandera**: al despejar la última zona se abre el camino a una escalera y un asta. Entre más alto se toma, mejor premio (de 500 a 5,000 puntos, con medalla de bronce, plata u oro). En partidas de dos, cada quien toma la suya; desde la primera, el otro tiene 20 s. Posición en `shared/src/level.ts` (`flagX`) y premios en `FLAG` de `shared/src/config.ts`. `DEBUG_START_ZONE=4` empieza ahí.

El **mapa de mundos** (la primera opción al elegir misión) une los niveles: islas de fieltro y cartón con puentes, por las que se camina hasta el botón de un mundo para entrar. En partidas de dos ambos caminan juntos, y solo se entra cuando los dos están en el mismo botón. Desde el resultado de cualquier nivel se puede volver al mapa, que muestra la mejor medalla de cada mundo (guardada en ese dispositivo). También se puede ir directo a un nivel. Islas, puentes y botones están en `shared/src/worldMap.ts`; para agregar un mundo: su nivel en `level.ts`, su isla y un puente.

Antes de cada etapa de la selva (llegada, generador, emboscada y jefe), al vencer al Coloso y al empezar el entrenamiento se ve un video corto en español.
La partida espera mientras tanto; en partidas de dos, ambos deben aceptar para omitirlo. Cada video sale una vez por sala. `STORY=off` en el servidor los apaga.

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
| `npx tsx e2e/ride.ts` | Doma al T-Rex con carne, lo monta, dispara sus cañones y lo ve morir, en Chrome: modo clásico, tercera persona y teléfono. Requiere `npm run build` |
| `npx tsx e2e/map.ts` | Mapa de mundos en Chrome: cruzar de un mundo a otro, entrar, volver con la medalla, y dos jugadores que se esperan. Requiere `npm run build` |
| `npx tsx e2e/training.ts` | Chrome completa el entrenamiento militar: correr, trepar y pelear |
| `npx tsx e2e/opening.ts` | Cinemática inicial: empezar, omitir, volver a verla y no estorbar a los invitados |
| `npx tsx e2e/weapons.ts` | Elegir arma en el menú y en la sala, y jugar con ella. Requiere `npm run build` |
| `npx tsx e2e/characters.ts` | Elige a cada guerrero en el menú y juega con él en ambas cámaras: correr, agacharse, acostarse y trepar. Requiere `npm run build` |
| `npx tsx e2e/story.ts` | Videos de cada etapa en Chrome: se reproducen, se omiten entre los dos y continúan la partida. Requiere `npm run build` |
| `npm run make:videos` | Vuelve a grabar los videos de las etapas con el motor del juego. Diálogos y cámaras en `tools/stage-videos/scenes.ts`. Requiere Chrome y ffmpeg, en macOS |
| `npm run make:videos:sound` | Cambia solo el sonido de esos videos (voces, música y efectos), sin volver a grabar la imagen. Para usar voces propias: `tools/stage-videos/voices/README.md` |
| `blender -b --factory-startup --python art/cinematic_story.py -- <carpeta>`, lo mismo con `art/cinematic.py`, y luego `python3 art/cinematic_edit.py <carpeta> art/renders/cinematic.mp4` | Filma en Blender la cinemática inicial, *La última resistencia*, con los modelos del juego (~2 h) y la edita con títulos, voces, subtítulos y sonido. Las escenas editables son `art/cinematic_story.blend` y `art/cinematic.blend`; los diálogos, `tools/stage-videos/cinematic.ts`. Requiere Blender 4.5, ffmpeg y Pillow, en macOS |
| `npx tsx e2e/buttons.ts` | Pulsa los demás botones: opciones, cómo jugar, invitación, sala de dos, controles táctiles, salir y jugar de nuevo. Requiere `npm run build` |
| `npx tsx e2e/voice.ts` | Dos ventanas de Chrome conectan el chat de voz con micrófonos simulados. Requiere `npm run build` |
| `npm run e2e -- play` | Dos ventanas de Chrome juegan de verdad. Escenarios: `play`, `network`, `boss`, `invites`. Requiere `npm run build` y Google Chrome |

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `shared/` | Ajustes del juego (`config.ts`), nivel, física de movimiento, estado sincronizado y protocolo |
| `server/` | Colyseus: simulación autoritativa a 30 ticks/s, salas, invitaciones, identidad |
| `client/` | Ionic React (menús, sala, HUD) + three.js (juego) |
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
docker run -p 2567:2567 -e PUBLIC_URL=https://tu-dominio -e TRUST_PROXY=1 supergmo
```

Un solo contenedor sirve página y juego. Condiciones:

- **HTTPS y WebSockets** habilitados en el proxy o plataforma.
- **Una sola instancia.** Salas e invitaciones viven en memoria; con dos réplicas, el invitado podría caer en la que no tiene la sala. Escalar requiere Redis (`@colyseus/redis-presence` y driver) y mover ahí las invitaciones.
- **Reiniciar o desplegar termina las partidas en curso.**
- `TRUST_PROXY` debe ser el número real de proxies: con 0 detrás de un proxy, todos comparten el mismo límite de intentos.

Variables disponibles: [.env.example](.env.example).

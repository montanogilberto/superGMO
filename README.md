# superGMO

Videojuego 3D cooperativo para 2 jugadores en línea. Corre en el navegador, en computadora y en teléfono.
Es un producto independiente de GMO POS y de GMO Préstamos.

**Estado:** campaña de 10 mundos con 5 niveles cada uno, para uno o dos jugadores. Crear sala → elegir mundo → QR → el segundo jugador entra → ambos juegan el mismo nivel, vencen al jefe y siguen al siguiente mundo.
Faltan las cuentas (ver [integración con el backend](docs/backend-integration.md)). Cómo funcionan y se agregan los mundos: [docs/worlds.md](docs/worlds.md).
La historia ya se cuenta en el juego; faltan sus 28 imágenes: [docs/story-prompts.md](docs/story-prompts.md).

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
| `npx tsx e2e/shoulder.ts` | Lo mismo para el modo en tercera persona (prueba) |
| `npx tsx e2e/worlds.ts` | Abre los 10 mundos y sus jefes en Chrome y los fotografía. Con `previews` renueva las imágenes del menú |
| `npx tsx e2e/story.ts` | Recorre la historia: prólogo, saltar escenas, radio y presentación del jefe |
| `npm run e2e -- play` | Dos ventanas de Chrome juegan de verdad. Escenarios: `play`, `network`, `boss`, `invites`, `campaign`. Requiere `npm run build` y Google Chrome |

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `shared/` | Ajustes del juego (`config.ts`), mundos y niveles (`worlds/`), progreso, física de movimiento, estado sincronizado y protocolo |
| `server/` | Colyseus: simulación autoritativa a 30 ticks/s, salas, invitaciones, identidad |
| `client/` | Ionic React (menús, sala, HUD) + three.js (juego). Cada mundo es un archivo de `src/worlds/` que se descarga al jugarlo |
| `art/` | Scripts de Blender que dan colores y esqueleto a los personajes: `rig_soldier.py` crea `soldier.glb` (Gael) y `rig_gilbertito_boy.py` crea `gilbertito-boy.glb` (Gilbertito; el modelo original pesa 190 MB y no está en el repositorio). Los `.blend` son los archivos editables. `rig_gilbertito.py` es la versión anterior de Gilbertito, ya sin uso. Los retratos del menú son `gael-portrait.webp` y `gilbertito-portrait.webp` |
| `tools/` | `npm run build:gael`: versión anterior del personaje, sin Blender; su modelo ya no se usa en el juego, su retrato sí (sala) |
| `e2e/` | Pruebas con navegadores reales |

- El navegador solo envía **intenciones** (moverse, saltar, disparar, apuntar). Daño, vida, puntos, enemigos y jefe los decide el servidor.
- El movimiento propio se predice con la misma función que usa el servidor y se corrige con cada estado recibido. Lo demás se interpola 100 ms atrás.
- Si alguien se desconecta, la partida se pausa y su lugar se guarda `RECONNECT_SECONDS`. Funciona también al recargar la página.
- La cámara, la reaparición, las vidas, las armas y los enemigos se ajustan en `shared/src/config.ts`.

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

Variables disponibles: [.env.example](.env.example).

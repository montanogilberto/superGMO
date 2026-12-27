# superGMO

Videojuego 3D cooperativo para 2 jugadores en línea. Corre en el navegador, en computadora y en teléfono.
Es un producto independiente de GMO POS y de GMO Préstamos.

**Estado: primer hito.** Crear sala → QR → el segundo jugador entra → ambos juegan el nivel de selva → vencen juntos al jefe.
También hay modo de un jugador. Falta el resto de la campaña y las cuentas (ver [integración con el backend](docs/backend-integration.md)).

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
| `npm run e2e -- play` | Dos ventanas de Chrome juegan de verdad. Escenarios: `play`, `network`, `boss`, `invites`. Requiere `npm run build` y Google Chrome |

## Cómo está hecho

| Carpeta | Contenido |
|---|---|
| `shared/` | Ajustes del juego (`config.ts`), nivel, física de movimiento, estado sincronizado y protocolo |
| `server/` | Colyseus: simulación autoritativa a 30 ticks/s, salas, invitaciones, identidad |
| `client/` | Ionic React (menús, sala, HUD) + three.js (juego) |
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
docker run -p 2567:2567 -e PUBLIC_URL=https://tu-dominio -e TRUST_PROXY=1 supergmo
```

Un solo contenedor sirve página y juego. Condiciones:

- **HTTPS y WebSockets** habilitados en el proxy o plataforma.
- **Una sola instancia.** Salas e invitaciones viven en memoria; con dos réplicas, el invitado podría caer en la que no tiene la sala. Escalar requiere Redis (`@colyseus/redis-presence` y driver) y mover ahí las invitaciones.
- **Reiniciar o desplegar termina las partidas en curso.**
- `TRUST_PROXY` debe ser el número real de proxies: con 0 detrás de un proxy, todos comparten el mismo límite de intentos.

Variables disponibles: [.env.example](.env.example).

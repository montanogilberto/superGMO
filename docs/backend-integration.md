# Integración superGMO ↔ smartloans_backend

> **Qué existe hoy:** el juego funciona completo con invitados y no llama a `smartloans_backend`.
> El servidor de juego ya sabe verificar el boleto de la sección 3. **Todo lo marcado PROPUESTO no existe**: nombres de rutas
> y campos son una propuesta por aprobar, y no se modificó nada en `smartloans_backend`.

## 1. Quién hace qué

| | smartloans_backend (REST) | Servidor de juego (Colyseus) |
|---|---|---|
| Registro, inicio de sesión, perfil | ✔ | |
| Historial, estadísticas, logros, clasificación | ✔ (propuesto) | |
| Salas, invitaciones, quién puede entrar | | ✔ |
| Movimiento, daño, puntos, enemigos, jefe | | ✔ |

```
Navegador ──HTTPS──▶ smartloans_backend      sesión, perfil, boleto de juego
    │                        ▲
    │ HTTPS + WSS            │ HTTPS, servidor a servidor: resultado de la partida (propuesto)
    ▼                        │
Servidor de juego ───────────┘
```

## 2. Endpoints existentes que se reutilizan

Verificados leyendo el código del backend; no se probaron contra un ambiente en vivo.

| Endpoint | Uso en el juego | Notas |
|---|---|---|
| `POST /login` | Iniciar sesión | Cuerpo `{"logins":[{"username","password"}]}`. Devuelve `result[0]` con `userId` y `session {accessToken, refreshToken, expiresIn}` |
| `POST /auth/refresh` | Renovar sesión | `{refreshToken}` → tokens nuevos. 401: iniciar sesión otra vez. 503: reintentar |
| `POST /check_username`, `POST /check_contact` | Validar el registro | |
| `POST /send_verification_code`, `POST /verify_code` | Verificar contacto | |
| `POST /users` (acción `1`) | Crear cuenta | Reglas en `security/user_writes.py` |
| `POST /users` (acción `2`) | Editar el propio perfil | Con el Bearer del usuario |
| `POST /one_users` | Leer perfil | Responde sin sesión, por lo que **no sirve como prueba de identidad** |

El access token dura 30 minutos y el refresh 30 días. Se firma con HS256.

**No existen** endpoints ni tablas de estadísticas, progreso, logros o clasificación. El módulo `arcade*` son apuestas con fichas
ligadas a clientes de Préstamos; no se reutiliza porque mezclaría los dos productos.

## 3. Autenticación — PROPUESTO

El servidor de juego necesita una prueba de identidad emitida por el backend, pero **no debe recibir `SESSION_JWT_SECRET`**:
al ser HS256, quien verifica también puede fabricar sesiones de cualquier usuario, incluidos administradores.
Tampoco `WORKER_KEY`, que permite escribir cualquier usuario.

Por eso el backend emite un **boleto de juego** corto, firmado con llave privada Ed25519. El servidor de juego solo tiene la pública:
puede comprobar boletos, no crearlos.

1. El navegador inicia sesión con `POST /login`.
2. Antes de crear o entrar a una sala, pide un boleto con su access token.
3. Lo envía al servidor de juego en `Authorization: Bearer <boleto>` (nunca en la URL).
4. El servidor de juego verifica firma, emisor, audiencia, tipo y vencimiento, y toma de ahí `userId` y nombre. Cualquier id que mande el navegador se ignora.
5. Aparte, y también para usuarios con sesión, exige la invitación válida. **Tener cuenta no da acceso a una sala.**

El paso 4 ya está hecho y probado (`server/src/identity.ts`). Faltan el emisor (2) y las pantallas de cuenta (1, 3).

### `POST /game/ticket` — PROPUESTO

Requiere `Authorization: Bearer <accessToken>`. Sin cuerpo.

```json
{ "ticket": "<JWT>", "expiresIn": 300 }
```

| Error | Cuándo |
|---|---|
| 401 | Sesión ausente, inválida o vencida |
| 503 | Llave de firma sin configurar |

Contenido del JWT, `alg: EdDSA`:

| Claim | Valor |
|---|---|
| `iss` / `aud` / `typ` | `smartloans` / `superGMO` / `game_ticket` |
| `sub` | `userId`, como texto |
| `name` | Nombre para mostrar. Sin correo, teléfono ni roles |
| `iat`, `exp` | Vida máxima aceptada: 10 minutos |

`requirements.txt` trae PyJWT, pero EdDSA necesita además `cryptography`.

## 4. Resultados y progreso — PROPUESTO

### `POST /game/match-results` (servidor a servidor)

Cabecera `X-Game-Server-Key`, una llave **exclusiva** de esta ruta. El navegador nunca reporta resultados.

```json
{
  "game_match_results": [{
    "matchId": "uuid",
    "level": "jungle",
    "outcome": "victory",
    "durationSeconds": 412,
    "score": 10050,
    "players": [{ "userId": 123, "slot": 0, "kills": 26 }]
  }]
}
```

- Idempotente por `matchId`: repetirlo no duplica nada.
- Los invitados se omiten de `players`. Si no hay ninguna cuenta, no se envía.
- Si el backend falla, el juego no se detiene: se reintenta en segundo plano.

### Lecturas

| Propuesta | Acceso | Devuelve |
|---|---|---|
| `POST /game/my-stats` | Bearer; el usuario sale del token | Partidas, victorias, mejor puntaje, bajas, nivel alcanzado |
| `POST /game/my-achievements` | Bearer | Logros y fecha |
| `POST /game/leaderboard` | Público | Posición, nombre visible y puntaje. Sin `userId` ni contacto |

Las tablas y procedimientos no se definen aquí a propósito: salen del flujo PRD de **posgmo-factory**
(`@pjsonfile`, módulos con un `json_file: dict`), que también fija los nombres finales.

## 5. API del servidor de juego (existe)

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/rooms` | `{name, solo, mode?, character?, progress?, mission?}`; `mission` es `{world, level}` | 201 con reserva de lugar |
| `POST /api/invites/redeem` | `{invite, name, character?, progress?}`; token o código | 200 con reserva de lugar |
| `GET /health` | | `{status: "ok"}` |

Errores `{error}`: `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_USED`, `INVITE_CANCELLED`, `ROOM_FULL`, `ROOM_GONE`, `RATE_LIMITED`,
`AUTH_REQUIRED`, `AUTH_INVALID`, `SERVER_BUSY`, `TOO_MANY_ROOMS`, `BAD_REQUEST`, `SERVER_ERROR`,
`LEVEL_LOCKED`, `PROGRESS_INVALID`. `progress` es el avance firmado que el servidor entregó antes (ver [worlds.md](worlds.md)). La reserva abre el WebSocket y vence en 15 s.

## 6. Variables de entorno

| Dónde | Variable | Secreta | Estado |
|---|---|---|---|
| Servidor de juego | Ver [.env.example](../.env.example) | No | Existe |
| Servidor de juego | `PROGRESS_SECRET` | **Sí** | Existe |
| Servidor de juego | `GAME_TICKET_PUBLIC_KEY` | No, es pública | Existe |
| Servidor de juego | `BACKEND_API_URL`, `GAME_SERVER_KEY` | La segunda, sí | Propuesta |
| Backend | `GAME_TICKET_PRIVATE_KEY`, `GAME_SERVER_KEY` | **Sí** | Propuesta |
| Backend | `CORS_EXTRA_ORIGINS` | No | Existe; agregar el dominio del juego |
| Cliente (al compilar) | `VITE_API_BASE_URL` | No | Propuesta |

`smartloans_backend` es un repositorio público: las llaves van solo en la configuración de cada ambiente, con un par distinto para DEV, QA y PROD.

## 7. Despliegue

```
          HTTPS / WSS
Jugadores ───────────▶ Contenedor superGMO (1 instancia): página + API de salas + Colyseus
     │                          │ HTTPS (propuesto)
     └────────HTTPS────────────▶ smartloans_backend ──▶ Azure SQL
```

- Contenedor propio: no comparte proceso, dominio ni despliegue con GMO POS o GMO Préstamos.
- El servidor de juego no se conecta a la base de datos.
- Si el backend se cae, los invitados siguen jugando.

## 8. Decisiones por aprobar

1. El boleto Ed25519 y `POST /game/ticket`.
2. Si se comparte la cuenta de usuario con los demás productos o el juego tiene registro propio. Con `/users`, es la misma.
3. El reporte de resultados y las tres lecturas.
4. Si se permite jugar como invitado de forma permanente (`ALLOW_GUESTS`).

Antes de abrir el registro desde un juego público conviene atender dos cosas ya presentes en el backend: `/login` no limita intentos,
y las contraseñas se comparan en texto plano.

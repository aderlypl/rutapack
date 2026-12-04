# RutaPack — Sistema de gestión de encomiendas con rastreo

Proyecto Final del curso **IS-388 Construcción y Evolución de Software** (UNSCH, 2026-II).

Registro de envíos entre agencias, movimientos logísticos con fecha y hora,
recojo/entrega validando identidad y clave, y rastreo público por código.

## Sistema en línea

| | |
|---|---|
| 🌐 **Rastreo público** | https://rutapack.onrender.com |
| 🧑‍💼 **Panel del personal** | https://rutapack.onrender.com/panel |
| 📘 **API (Swagger)** | https://rutapack.onrender.com/docs |
| ❤️ **Estado** | https://rutapack.onrender.com/health |

Usuarios de demostración: `counter.aya`, `almacen.aya`, `counter.lim`, `almacen.lim` y `admin`,
con la contraseña `rutapack123`. Para probarlo: en el **panel**, ingrese como `counter.aya` → **Llenar con
datos de ejemplo** → **Registrar envío** → **Ver como cliente**. Lo mismo puede hacerse desde Swagger.

> Plan gratuito de Render: tras 15 minutos sin tráfico el servicio se suspende y la primera visita
> tarda cerca de un minuto. Detalles en [Despliegue en la nube](#despliegue-en-la-nube-render).

## Requisitos

- Node.js 22 o superior

## Comandos

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias |
| `npm test` | Corre las pruebas unitarias y de API (Vitest) |
| `npm run test:integracion` | Pruebas de integración con PostgreSQL y RabbitMQ reales (Testcontainers; requiere Docker) |
| `npm run carga:entorno` | Levanta todo con Docker, con el límite del rastreo desactivado para medir rendimiento |
| `npm run carga` | Prueba de carga con k6 sobre el rastreo público (requiere el entorno anterior) |
| `npm run test:watch` | Pruebas en modo observador (para el ciclo TDD) |
| `npm run test:coverage` | Todas las pruebas, incluida integración, con reporte de cobertura (`coverage/index.html`) |
| `npm run typecheck` | Verifica tipos con TypeScript |
| `npm run demo` | Ejecuta por consola el flujo completo: registro → movimientos → recojo → rastreo |
| `npm run demo:api` | Recorre el ciclo completo de un envío contra la API en ejecución, con cada rol (`PAUSA=1` espera Enter entre pasos). Guion de la sustentación en [docs/DEMO.md](docs/DEMO.md) |
| `npm run dev` | Levanta la API en `http://localhost:3000` con recarga automática |
| `npm run dev:notificaciones` | Levanta el proceso de notificaciones (requiere `RABBITMQ_URL`) |
| `npm start` | Levanta la API sin recarga automática |
| `npm run build` | Empaqueta la API para producción en `dist/server.js` (esbuild) |
| `npm run start:prod` | Ejecuta el paquete de producción (requiere `JWT_SECRET` si `NODE_ENV=production`) |

## Página pública de rastreo

En **http://localhost:3000/** cualquier persona ingresa su código y ve el estado del envío, una barra
de avance y el historial con fecha, hora y agencia. También acepta enlaces directos, por ejemplo
`http://localhost:3000/?codigo=AYA-2026-000001` (útil para incluir en el SMS).

- HTML, CSS y JavaScript propios en `public/`, sin frameworks ni recursos externos: funciona sin internet.
- Se sirve con la misma CSP estricta de helmet (sin scripts en línea) y consume `GET /api/rastreo/{codigo}`.
- Todo dato de la API se inserta como texto (`textContent`), nunca como HTML, para evitar XSS.
- Muestra solo lo que ya es público: iniciales del destinatario, estados, agencias y fechas. Las
  observaciones de los operadores son notas internas y no se publican.
- Si la respuesta tarda más de 3 segundos (el servidor gratuito de la nube está despertando), avisa
  que la primera consulta puede tardar hasta un minuto, en lugar de parecer colgada.

## Panel del personal

En **http://localhost:3000/panel** el personal de las agencias opera el sistema sin usar Swagger:

| Rol | Operaciones en el panel |
|---|---|
| Counter (`counter.aya`, `counter.lim`) | **Registrar envío** (el nombre se completa con la consulta de DNI; si el servicio falla, se escribe a mano) y **Entregar envío** validando DNI y clave |
| Almacén (`almacen.aya`, `almacen.lim`) | **Registrar movimiento**: consulta el estado actual y ofrece solo los pasos siguientes válidos |
| Administrador (`admin`) | Las tres operaciones |

- Usa la misma API REST que Swagger (`/api/auth/login`, `/api/personas`, `/api/envios/...`). No agrega
  lógica de negocio: los errores de la API (400, 403, 409, 422) se muestran tal cual, con el campo marcado.
- El panel solo oculta lo que no corresponde al rol; los permisos los valida el servidor (JWT y roles).
- El token se guarda en `sessionStorage`: se borra al cerrar la pestaña. Misma CSP estricta y uso de
  `textContent` que la página de rastreo (`public/panel.html`, `panel.js`, `panel.css` y `comun.js`).

## API REST

Con la API levantada, la documentación interactiva (Swagger) está en **http://localhost:3000/docs**.

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/health` | Público | Estado del servicio y de los circuitos de servicios externos |
| POST | `/api/auth/login` | Público | Inicia sesión y devuelve un token JWT (8 h) |
| GET | `/api/personas/{dni}` | COUNTER | Autocompleta el nombre por DNI (con resiliencia) |
| POST | `/api/envios` | COUNTER | Registra un envío; la agencia de origen es la del usuario |
| POST | `/api/envios/{codigo}/movimientos` | ALMACEN | Registra un movimiento en la agencia del usuario |
| POST | `/api/envios/{codigo}/entrega` | COUNTER | Entrega validando DNI y clave de recojo |
| GET | `/api/rastreo/{codigo}` | Público (30 consultas/min por IP) | Historial de rastreo sin datos personales ni observaciones internas |

ADMIN tiene acceso a todas las operaciones.

**Usuarios de demostración** (contraseña `rutapack123`): `counter.aya`, `almacen.aya`, `counter.lim`, `almacen.lim`, `admin`.

**Variables de entorno**

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP |
| `JWT_SECRET` | Secreto de desarrollo | **Obligatorio en producción** (mín. 32 caracteres) |
| `DATABASE_URL` | (vacío) | PostgreSQL, p. ej. `postgres://usuario:clave@localhost:5432/rutapack`. Vacío: datos en memoria |
| `RABBITMQ_URL` | (vacío) | RabbitMQ, p. ej. `amqp://usuario:clave@localhost:5672`. Vacío: la API envía los SMS ella misma |
| `SMS_REINTENTOS` | `3` | Reintentos del proceso de notificaciones antes de mandar el evento a fallidos |
| `RASTREO_LIMITE_POR_MINUTO` | `30` | Límite de consultas públicas por IP |
| `FALLA_DNI_PORCENTAJE` | `0` | Simula fallas del servicio de DNI (0–100) |
| `FALLA_SMS_PORCENTAJE` | `0` | Simula fallas del proveedor de SMS (0–100) |
| `LATENCIA_DNI_MS` / `LATENCIA_SMS_MS` | `0` | Simula lentitud de cada servicio |
| `LOG_LEVEL` | `info` | Nivel mínimo de log (`error`, `warn`, `info`, `debug`…) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | (vacío) | Colector de trazas OTLP/HTTP, p. ej. `http://localhost:4318` |

## Resiliencia ante servicios externos

El sistema depende de dos servicios externos: **consulta de DNI** (autocompletar nombres) y
**proveedor de SMS** (avisos al destinatario). Cada uno se envuelve en un **decorador resiliente**
(`src/infrastructure/resiliencia/`) con la librería [cockatiel](https://github.com/connor4312/cockatiel):

```
Retry (2 reintentos, backoff exponencial)
  └─ Circuit Breaker (se abre tras 5 fallas seguidas, 30 s abierto)
       └─ Timeout (3 s por intento)
            └─ llamada real al servicio
```

| Política | Qué evita |
|---|---|
| **Timeout** | Que una llamada lenta deje colgada la petición del counter |
| **Retry** | Que una falla momentánea (red, 503) se convierta en error |
| **Circuit Breaker** | Seguir golpeando un servicio caído; falla rápido y evita caídas en cascada |
| **Fallback DNI** | Responde "ingrese el nombre manualmente" en vez de un error |
| **Fallback SMS** | Sin RabbitMQ, el SMS queda pendiente; con RabbitMQ, el evento espera en la cola. El envío se registra igual |

El estado de cada circuito se ve en `GET /health` (`estado: "degradado"` si alguno está abierto).

**Demostración en vivo** (Git Bash):

```bash
FALLA_DNI_PORCENTAJE=100 npm run dev
```

1. En Swagger, inicie sesión como `counter.aya` y consulte `GET /api/personas/71234567` dos o tres veces:
   responde `servicioDisponible: false` y en consola aparecen las advertencias.
2. Abra `http://localhost:3000/health`: `servicioDni` pasa a `ABIERTO` y el estado a `degradado`.
3. Las siguientes consultas responden al instante (el circuito ya no llama al servicio caído).
4. Registrar envíos sigue funcionando normalmente.

**Seguridad aplicada (OWASP API Top 10)**

- JWT HS256 con algoritmo fijado (rechaza `alg: none`), emisor y expiración.
- Contraseñas con scrypt y sal aleatoria; comparación en tiempo constante.
- Autorización por rol en cada ruta; la agencia y el responsable salen del token, nunca del cuerpo.
- Validación estricta con Zod: campos extra se rechazan (evita *mass assignment*).
- Mismo mensaje para usuario inexistente y contraseña incorrecta (no revela usuarios).
- Rate limit en el rastreo público, cabeceras de seguridad con helmet, límite de 50 kB por petición.
- Manejo centralizado de errores: códigos HTTP consistentes y sin filtrar detalles internos (500 genérico).

| Error | HTTP |
|---|---|
| Datos inválidos / JSON mal formado / código con formato inválido | 400 |
| Sin token, token inválido o expirado, credenciales incorrectas | 401 |
| Rol sin permiso | 403 |
| Envío o ruta inexistente | 404 |
| Transición de estado no permitida | 409 |
| Regla de negocio incumplida (clave, persona, pago) | 422 |
| Demasiadas consultas | 429 |

## Persistencia en PostgreSQL

Con `DATABASE_URL` los envíos se guardan en PostgreSQL (`src/infrastructure/postgres/`); sin ella,
en memoria (útil para desarrollo y pruebas rápidas). **El dominio y los casos de uso no cambian**:
solo se agregó otro adaptador del puerto `EnvioRepository`, elegido en la raíz de composición.

| Pieza | Decisión |
|---|---|
| **Esquema** | `envios` (datos del envío y la entrega) + `eventos_rastreo` (historial, solo se agregan filas) + `correlativos` |
| **Migraciones** | Versionadas en `migraciones.ts`, registradas en la tabla `migraciones`; se aplican al arrancar, cada una en su transacción y con un candado para que dos instancias no migren a la vez |
| **Mapeo** | El agregado expone una **instantánea** de datos planos (patrón Memento). Al leer se reconstruye validando de nuevo los value objects y las transiciones: un registro corrupto no produce un envío inválido |
| **Concurrencia optimista** | Si dos almaceneros mueven el mismo envío a la vez, la clave `(codigo, orden)` rechaza al segundo con **409** `CONFLICTO_CONCURRENCIA` en lugar de perder un movimiento |
| **Códigos de rastreo** | Correlativo por agencia y año con un `UPSERT` atómico: no se repiten tras reiniciar ni con peticiones simultáneas |
| **Dinero** | En céntimos (`integer`), nunca en coma flotante |
| **Salud** | `GET /health` incluye `baseDatos`; si la base cae responde **503** y Docker marca el contenedor como no saludable |

**Pruebas de integración** (`tests/integracion/`): [Testcontainers](https://testcontainers.com) levanta un
PostgreSQL 17 real y desechable en Docker. Verifican migraciones, guardado y lectura completos,
concurrencia, correlativos simultáneos y que un envío **sigue existiendo tras reiniciar la API**.

## Mensajería asíncrona con RabbitMQ

Registrar, mover o entregar un envío **publica un evento**; un proceso aparte (`src/worker/notificaciones.ts`)
lo consume y envía el SMS. La API ya no espera al proveedor de SMS, y si este o el proceso de
notificaciones caen, los eventos esperan en la cola sin perderse.

```
API ──publica──▶ exchange rutapack.eventos (topic) ──▶ cola rutapack.notificaciones ──▶ proceso de notificaciones ──▶ SMS
                                                                │ falló tras los reintentos
                                                                ▼
                                                  cola rutapack.notificaciones.fallidas (revisión manual)
```

| Evento | Cuándo | SMS a |
|---|---|---|
| `EnvioRegistrado` | Se registra en el counter | Destinatario: código para rastrear |
| `EnvioDisponible` | Queda disponible para recojo | Destinatario: llevar DNI y clave |
| `EnvioEnReparto` | Sale a reparto a domicilio | Destinatario |
| `EnvioEntregado` | Se entrega | Remitente: confirmación |

| Garantía | Cómo |
|---|---|
| **Durabilidad** | Exchange, colas y mensajes persistentes: sobreviven a un reinicio de RabbitMQ |
| **Al menos una vez** | El consumidor confirma (`ack`) solo después de enviar el SMS; si se cae a mitad, RabbitMQ lo reentrega |
| **Idempotencia** | Cada evento tiene un `id` único; un evento repetido no envía dos SMS |
| **Reintentos y cola de fallidos** | Reintentos con espera exponencial; si se agotan, el mensaje va a `rutapack.notificaciones.fallidas` (dead-letter). Un mensaje mal formado va directo ahí |
| **Control de carga** | `prefetch` de 10 mensajes sin confirmar por consumidor |
| **Reconexión** | `amqp-connection-manager` reconecta solo; mientras RabbitMQ está caído la API guarda los eventos en memoria y `/health` indica `mensajeria: DESCONECTADA` (estado degradado) |
| **Privacidad** | Los eventos no llevan clave de recojo ni DNI, solo el celular que necesita el SMS |
| **Trazas** | La cabecera `traceparent` viaja en el mensaje: en Jaeger se ve una sola traza de la API al proceso de notificaciones |

Sin `RABBITMQ_URL` (desarrollo y pruebas) los eventos se entregan dentro de la misma API (`PublicadorEnProceso`).
*Mejora futura:* patrón **Outbox** para no perder eventos si la API se reinicia justo mientras RabbitMQ está caído.

**Demostración** (con Docker): abra `http://localhost:15672` (usuario `rutapack`, clave `rutapack-demo`) → *Queues*.

1. `docker compose stop notificaciones` y registre un envío en Swagger: la cola `rutapack.notificaciones` muestra **1** mensaje.
2. `docker compose start notificaciones`: la cola baja a **0** y `docker compose logs notificaciones` muestra el SMS.
3. Con `FALLA_SMS_PORCENTAJE=100` el evento termina en `rutapack.notificaciones.fallidas`.

## Observabilidad

Tres señales para diagnosticar una falla sin entrar al servidor (`src/infrastructure/observabilidad/`):

| Señal | Herramienta | Qué aporta |
|---|---|---|
| **Logs estructurados** | [pino](https://getpino.io) | Una línea JSON por evento con `nivel`, `mensaje`, `time` y contexto; lista para Loki/ELK |
| **ID de correlación** | `AsyncLocalStorage` | Cada petición recibe un `X-Correlation-Id` (o reutiliza el del cliente) que aparece en la respuesta y en **todos** sus logs |
| **Trazas distribuidas** | [OpenTelemetry](https://opentelemetry.io) + Jaeger | Un span por petición y spans hijos para el servicio de DNI y el SMS; continúa la cabecera W3C `traceparent` |

Cada log también lleva `traceId` y `spanId`: desde un log de error se salta a la traza completa en Jaeger.

```json
{"nivel":"warn","time":"2026-12-02T18:51:21.222Z","servicio":"rutapack","correlationId":"39e50e21-58cb-4ce6-a491-02099f375daa","traceId":"ba673a8a5f8c2de04a692d5f6d9962f0","spanId":"ea81eac115b51297","metodo":"GET","ruta":"/api/rastreo/:codigo","estado":404,"duracionMs":15,"mensaje":"petición atendida"}
```

**Protección de datos en logs y trazas**

- Se registra la **plantilla** de la ruta (`/api/personas/:dni`), nunca la URL real: no quedan DNI ni códigos.
- `password`, `token`, `clave`, `claveRecojo` y `authorization` se reemplazan por `[OCULTO]` (redacción de pino).
- Los celulares de los SMS se enmascaran (`******321`); no se registran cuerpos de petición.
- Un `X-Correlation-Id` con caracteres fuera de `[A-Za-z0-9-]` se descarta (evita inyección en logs).
- Los errores 500 guardan el detalle solo en el log; el cliente recibe un mensaje genérico y su ID de correlación.

`GET /health` no genera trazas y su log exitoso es `debug`: Docker lo consulta cada 15 s y, si no,
taparía las peticiones reales en Jaeger y en los logs.

Niveles: `info` para peticiones exitosas y eventos de negocio (envío registrado, movimiento, entrega),
`warn` para errores del cliente (4xx) y servicios externos caídos, `error` para fallas del servidor (5xx).

**Ver las trazas** (con Docker): `docker compose up --build` levanta todo, incluido Jaeger. Haga unas
peticiones en Swagger y abra `http://localhost:16686` → servicio `rutapack-api` → *Find Traces*.
Un `POST /api/envios` muestra sus spans en la API (PostgreSQL, publicar en RabbitMQ) y en
`rutapack-notificaciones` (procesar el evento y enviar el SMS).

## Docker

Requiere [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up --build      # API (3000), notificaciones, PostgreSQL, RabbitMQ (15672) y Jaeger (16686)
docker compose down            # detiene los contenedores; los datos quedan en los volúmenes
docker compose down -v         # además borra la base de datos y las colas
```

El `Dockerfile` es **multi-stage**:

| Etapa | Qué hace |
|---|---|
| `dependencias` | Instala todas las dependencias (con caché de capas) |
| `compilacion` | Ejecuta typecheck y pruebas; si fallan, **la imagen no se construye**. Empaqueta con esbuild |
| `dependencias-produccion` | Instala solo dependencias de producción |
| `produccion` | Imagen final mínima (`node:22-alpine`): solo `dist/` y dependencias de producción, usuario sin privilegios, `HEALTHCHECK` |

La misma imagen trae dos programas: `dist/server.js` (API) y `dist/notificaciones.js` (consumidor de RabbitMQ).

Configuración por variables de entorno: copie `.env.example` como `.env`.

## Despliegue en la nube (Render)

El sistema está publicado en [Render](https://render.com) con la configuración de
[`render.yaml`](render.yaml) (Blueprint):

| Pieza | En Render |
|---|---|
| API + página de rastreo + Swagger | Servicio web con el mismo `Dockerfile` (el typecheck y las pruebas corren en la construcción) |
| Base de datos | PostgreSQL 17 administrado, sin acceso desde internet; la API se conecta por la red interna |
| Secretos | `JWT_SECRET` lo genera Render; no está en el repositorio |

**Despliegue continuo:** cada merge a `main` se despliega automáticamente, pero solo cuando los
checks de GitHub Actions terminan en verde (`autoDeployTrigger: checksPass`). Render verifica `/health`
antes de dirigir el tráfico a la nueva versión; si falla, sigue atendiendo la anterior.

Diferencias con Docker Compose, gracias a la arquitectura hexagonal (solo cambian los adaptadores):

- **Sin RabbitMQ:** sin `RABBITMQ_URL` la API usa el publicador en proceso y envía los SMS ella misma.
- **Sin Jaeger:** sin `OTEL_EXPORTER_OTLP_ENDPOINT` las trazas no se exportan; los logs JSON se ven en
  la pestaña *Logs* de Render.
- **`TRUST_PROXY=3`:** la petición pasa por tres proxies (Cloudflare, su nodo de salida y el balanceador de
  Render); así el límite del rastreo cuenta la IP real de cada cliente. Se midió en producción con la cabecera
  `RateLimit`: con `1` y `2` las peticiones del mismo cliente caían en contadores distintos; con `3` bajan un
  solo contador, y falsificar `X-Forwarded-For` no da un contador nuevo.

El plan gratuito suspende el servicio tras 15 minutos sin tráfico: la primera visita después tarda
cerca de un minuto en responder.

## Pruebas de carga con k6

El script `pruebas-carga/rastreo.js` simula personas consultando el **rastreo público** (el endpoint
sin login, el más expuesto). Antes de empezar registra 20 envíos reales en PostgreSQL, la mitad
con movimientos, y luego consulta códigos al azar. k6 corre en Docker: no hay que instalarlo.

```bash
npm run carga:entorno                 # levanta todo (límite anti-scraping desactivado)
npm run carga                         # perfil completo: hasta 100 usuarios simultáneos, ~3 min
PERFIL=estres npm run carga           # sube de 50 a 1500 peticiones/s para encontrar el límite
PERFIL=tasa TASA=800 npm run carga    # mantiene 800 peticiones/s durante 30 s
```

En PowerShell: `$env:PERFIL="estres"; npm run carga`.

**Umbrales (criterios de aceptación):** p95 < 500 ms, p99 < 1 s, errores < 1 % y checks > 99 %.
Si no se cumplen, k6 termina con error y el pipeline de CI falla. Los checks verifican además
que la respuesta corresponda al envío consultado y que **no exponga el DNI**.

**Por qué se desactiva el límite de peticiones:** k6 envía todo desde una sola IP; con el límite
normal (30 consultas por minuto por IP, contra el scraping) casi todas recibirían 429 y se mediría
el rate limiter, no el sistema. El ajuste vive en `pruebas-carga/docker-compose.carga.yml` y no
afecta el despliegue normal.

### Resultados (2 de diciembre de 2026)

Entorno: laptop de desarrollo con Docker Desktop (WSL 2); API, PostgreSQL 17, RabbitMQ, Jaeger y
k6 en la misma máquina. Una sola instancia de la API (un proceso de Node.js).

| Prueba | Carga | Peticiones | p95 | p99 | Errores | Resultado |
|---|---|---|---|---|---|---|
| Perfil completo | 50 → 100 usuarios con pausas de ~1 s | 11 283 (62/s) | **4.1 ms** | 5.5 ms | 0 % | ✅ |
| Tasa fija | 400 peticiones/s, 30 s | ~12 000 | 4.8 ms | | 0 % | ✅ |
| Tasa fija | 600 peticiones/s, 30 s | ~18 000 | 6.8 ms | | 0 % | ✅ |
| Tasa fija | 800 peticiones/s, 30 s | 24 043 | **36.8 ms** | | 0 % | ✅ |
| Tasa fija | 1000 peticiones/s, 30 s | 27 470 (889/s reales) | 1.35 s | | 0 % | ❌ saturado |
| Estrés | 50 → 1500 peticiones/s | 71 714 | 1.19 s | 1.39 s | 0 % | ❌ saturado |

**Conclusiones**

- El rastreo público cumple los umbrales con holgura: **p95 de 4 ms con 100 usuarios simultáneos**,
  más de 100 veces por debajo del límite de 500 ms.
- **Capacidad de una instancia: ~800 consultas por segundo** con p95 < 50 ms. El techo está en
  ~890 peticiones/s: desde ahí las peticiones esperan en cola y la latencia sube a más de 1 s.
- **No hubo ni un error** en ninguna prueba, ni siquiera saturado: el sistema se vuelve lento, pero
  no falla.
- El cuello de botella es la CPU del proceso de Node.js (un solo hilo); PostgreSQL apenas se usa.
  Para escalar: varias instancias de la API detrás de un balanceador (con PostgreSQL y RabbitMQ
  los envíos y eventos ya no viven en memoria) o caché de respuestas del rastreo.
- Como referencia, 800 consultas/s equivalen a unos **69 millones de consultas al día**.

## Integración continua (GitHub Actions)

| Workflow | Cuándo | Qué hace |
|---|---|---|
| `ci.yml` → **Typecheck y pruebas** | Cada push y PR a `main`/`develop` | `npm ci`, typecheck, pruebas con cobertura mínima del 80 % y reporte como artefacto |
| `ci.yml` → **Auditoría de dependencias** | Cada push y PR | `npm audit` de dependencias de producción (falla con severidad alta o crítica) |
| `ci.yml` → **Imagen Docker** | Si pasan las pruebas | Construye la imagen multi-stage, la levanta y verifica `/health` (prueba de humo). En `main` la publica en GitHub Container Registry |
| `ci.yml` → **Prueba de carga (k6)** | Si pasan las pruebas | Levanta el sistema completo con Docker Compose y corre k6 (perfil corto); falla si p95 ≥ 500 ms o errores ≥ 1 % |
| `codeql.yml` → **SAST** | Cada push y PR, y semanalmente | Análisis estático de seguridad con CodeQL (`security-extended`) |

Los resultados se ven en la pestaña **Actions** del repositorio y los hallazgos de CodeQL en
**Security → Code scanning**.

## Métricas DORA

Se calculan con los datos que ya registra GitHub:

| Métrica | Cómo se mide en este proyecto |
|---|---|
| **Frecuencia de despliegue** | Despliegues en Render (pestaña *Events* del servicio), releases en `main` e imágenes en GHCR |
| **Tiempo de entrega de cambios** | Desde el primer commit de una rama `feature/` hasta el merge del PR en `main` |
| **Tasa de fallos en cambios** | PRs de `fix/` o reverts respecto al total de PRs integrados |
| **Tiempo de recuperación** | Desde que el CI de `develop`/`main` falla hasta que vuelve a estar en verde (pestaña *Actions*) |

## Arquitectura (Clean / Hexagonal)

```
src/
  domain/                 Reglas de negocio puras (sin frameworks ni BD)
    envio/                Envio (agregado raíz), EstadoEnvio (máquina de estados), EventoRastreo
    tarifa/               Estrategias de tarifa (Strategy + Decorator + Factory)
    value-objects/        Dinero, Dni, Contacto, Paquete, CodigoRastreo, ClaveRecojo
    errors/               DomainError
  application/            Casos de uso y puertos (interfaces)
    ports.ts              EnvioRepository, PublicadorEventos, Notificador, generadores, Reloj...
    eventos.ts            Eventos de envío (EnvioRegistrado, EnvioDisponible, EnvioEnReparto, EnvioEntregado)
    use-cases/            RegistrarEnvio, RegistrarMovimiento, EntregarEnvio, ConsultarRastreo, NotificarPorSms
  infrastructure/         Adaptadores: memoria, PostgreSQL, RabbitMQ, servicios externos
    auth/                 JWT y hash de contraseñas (scrypt)
    resiliencia/          Decoradores con Retry, Circuit Breaker, Timeout y Fallback
    externos/             Servicios de DNI y SMS simulados
    observabilidad/       Logger JSON (pino), contexto de correlación y trazas (OpenTelemetry)
    postgres/             Repositorio de envíos, correlativos y migraciones (PostgreSQL)
    mensajeria/           Publicador y consumidor de RabbitMQ, topología, publicador en proceso
  api/                    Capa de presentación (Express)
    app.ts                Middleware, rutas, Swagger y manejo de errores
    rutas.ts              Controladores delgados (validan y delegan en casos de uso)
    esquemas.ts           Validación de entrada con Zod
    middleware/           Correlación y trazas, autenticación, autorización por rol y errores
    dependencias.ts       Raíz de composición (único lugar con implementaciones concretas)
    server.ts             Punto de entrada de la API
  worker/notificaciones.ts  Punto de entrada del proceso de notificaciones
  demo.ts                 Armado de dependencias para la demo por consola
tests/
  unit/domain/            Pruebas del dominio
  unit/application/       Pruebas de casos de uso con dobles de prueba
  unit/infrastructure/    Pruebas de JWT, contraseñas, resiliencia y observabilidad
  api/                    Pruebas HTTP de extremo a extremo con Supertest
  integracion/            PostgreSQL y RabbitMQ reales con Testcontainers
  helpers/                Fábricas de datos y RelojFalso
```

La dependencia va siempre hacia adentro: `infrastructure → application → domain`.
El dominio no importa nada de las capas externas.

## Flujo de estados

```
REGISTRADO → EN_ALMACEN_ORIGEN → EN_TRANSITO → EN_ALMACEN_DESTINO ─┬→ DISPONIBLE_PARA_RECOJO → ENTREGADO
                                                                   │                          ↘ DEVUELTO (30 días)
                                                                   └→ EN_REPARTO → ENTREGADO
                                                                         ↘ EN_ALMACEN_DESTINO (no encontrado)
```

## Reglas de negocio implementadas

| Regla | Dónde |
|---|---|
| Tarifa = base de ruta + precio/kg × peso facturable | `TarifaEstandar` |
| Peso facturable = máx(real, volumétrico = L×A×H/5000), redondeado al kg superior | `Paquete` |
| Express: +50% y la mitad de días (mín. 1) | `TarifaExpress` |
| Peso máximo por tipo (sobre 0.5 kg, paquete 30 kg, carga 500 kg) | `Paquete` |
| Código de rastreo `AGENCIA-AÑO-SECUENCIA` | `CodigoRastreo` |
| No se saltan estados; los eventos no pueden ir hacia atrás en el tiempo | `Envio.agregarEvento` |
| Recojo solo por destinatario o autorizado, con DNI y clave de 4 dígitos | `Envio.entregar` |
| Contra entrega: no se entrega sin cobrar flete + almacenaje | `Envio.montoPorCobrar` |
| 7 días gratis en agencia; luego S/ 2 por día | `Envio.calcularAlmacenaje` |
| Devolución al remitente tras 30 días sin recoger | `Envio.devolver` |
| Rastreo público sin datos personales (solo iniciales) ni observaciones internas | `ConsultarRastreo` |

## Patrones de diseño usados

- **Strategy**: `EstrategiaTarifa` con `TarifaEstandar` / `TarifaExpress`
- **Decorator**: `TarifaExpress` envuelve otra estrategia y le agrega el recargo
- **Factory**: `crearEstrategiaTarifa(servicio)`
- **Decorator (resiliencia)**: `ConsultaDniResiliente` y `NotificadorResiliente` envuelven a los adaptadores reales
- **Repository + Ports & Adapters**: `EnvioRepository` con dos adaptadores, `EnvioRepositoryEnMemoria` y `EnvioRepositoryPostgres`
- **Publicador/Suscriptor (eventos)**: los casos de uso publican `EventoEnvio`; `NotificarPorSms` reacciona, en RabbitMQ o en proceso
- **Memento**: `Envio.instantanea()` / `Envio.desdeInstantanea()` para persistir el agregado sin acoplar el dominio a la base de datos
- **Máquina de estados** con tabla de transiciones en `EstadoEnvio`

## Versiones

Ver [CHANGELOG.md](CHANGELOG.md). Cada sprint cierra con una versión en **Releases**:
`v0.2.0` (Sprint 2), `v1.0.0` (Sprint 3), `v1.1.0` (página pública), `v1.2.0` (despliegue en Render) y
`v1.3.0` (panel del personal).

## Backlog del Sprint 1

| # | Historia | Estado |
|---|---|---|
| 1 | Configurar repositorio, ramas, plantilla de PR y DoD | ✅ `CONTRIBUTING.md`, `.github/` |
| 2 | Registrar envío y obtener código + clave | ✅ `RegistrarEnvio` |
| 3 | Calcular tarifa por peso real/volumétrico (Strategy) | ✅ `EstrategiaTarifa` |
| 4 | Registrar salida/llegada entre agencias con fecha, hora y agencia | ✅ `RegistrarMovimiento` |
| 5 | Entregar validando DNI y clave, registrando fecha y hora | ✅ `EntregarEnvio` |
| 6 | Consultar historial de rastreo por código | ✅ `ConsultarRastreo` |
| 7 | Impedir cambios de estado fuera de orden | ✅ `EstadoEnvio` + `Envio` |

## Backlog del Sprint 2

| # | Historia | Estado |
|---|---|---|
| 8 | API REST segura: JWT, roles, validación, errores centralizados, Swagger, rate limit | ✅ `src/api/` |
| 9 | Resiliencia (Retry / Circuit Breaker / Timeout / Fallback) para la API de DNI y el proveedor de SMS | ✅ `src/infrastructure/resiliencia/` |

## Backlog del Sprint 3 (cierre: 8 de diciembre)

| # | Historia | Estado |
|---|---|---|
| 10 | CI/CD y contenedores: Dockerfile multi-stage, Docker Compose, GitHub Actions, SAST, DORA | ✅ `Dockerfile`, `.github/workflows/` |
| 11 | Observabilidad: logs estructurados, ID de correlación y trazas con OpenTelemetry | ✅ `src/infrastructure/observabilidad/` |
| 12 | Persistencia en PostgreSQL y pruebas de integración con Testcontainers | ✅ `src/infrastructure/postgres/` |
| 13 | Mensajería asíncrona con RabbitMQ para eventos de envío y notificaciones | ✅ `src/infrastructure/mensajeria/` |
| 14 | Pruebas de carga con k6 sobre el rastreo público | ✅ `pruebas-carga/` (p95 = 4 ms con 100 usuarios) |
| 15 | Página pública de rastreo para el cliente | ✅ `public/` |
| 16 | Panel web del personal (counter y almacén) sobre la API | ✅ `public/panel.html` |

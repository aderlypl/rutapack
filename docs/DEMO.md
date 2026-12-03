# Guion de la demostración — sustentación final

Duración objetivo: **15 minutos** de demo, más preguntas. Cada bloque indica qué mostrar,
qué comando ejecutar y qué decir. Los comandos se ejecutan en PowerShell dentro de la carpeta
`rutapack`.

## Preparación

### El día anterior (ensayo)

- [ ] `git checkout main && git pull` y `docker compose up -d --build --wait`.
- [ ] Recorrer este guion completo una vez, cronometrando.
- [ ] Revisar que en GitHub el último pipeline de `main` esté en verde y que la release más reciente sea la de la sustentación.

### 30 minutos antes

- [ ] Abrir Docker Desktop y encender el proyecto: `docker compose up -d --wait` (los 5 contenedores en verde).
- [ ] Verificar `http://localhost:3000/health` → `"estado":"ok"`.
- [ ] Ejecutar `npm run demo:api` una vez (calienta la API y deja trazas en Jaeger).
- [ ] Dejar abiertas estas pestañas, en este orden:
  1. Repositorio en GitHub (pestaña **Code**, con el README)
  2. `http://localhost:3000/` (página de rastreo) y `http://localhost:3000/docs` (Swagger)
  3. `http://localhost:15672` (RabbitMQ, usuario `rutapack`, clave `rutapack-demo`) → **Queues and Streams**
  4. `http://localhost:16686` (Jaeger)
  5. GitHub → **Actions**
- [ ] Terminal con letra grande (Ctrl + rueda del mouse) y Docker Desktop minimizado.
- [ ] Desactivar notificaciones de Windows (modo *No molestar*).

## Guion

### 1. Problema y arquitectura (2 min) — GitHub, README

- **Qué decir:** "RutaPack gestiona encomiendas entre agencias: registro con tarifa, movimientos con fecha
  y hora, entrega validando DNI y clave, y rastreo público sin datos personales."
- Mostrar la sección **Arquitectura** del README: el dominio no depende de nada; PostgreSQL y RabbitMQ
  son adaptadores que se agregaron en el Sprint 3 **sin tocar el dominio**.
- Mostrar el tablero **RutaPack - Sprints** y la lista de PRs cerrados (#10 a #24): una rama y un PR por historia.

### 2. Flujo completo en un comando (3 min) — terminal

```powershell
$env:PAUSA="1"; npm run demo:api
```

- Avanzar con **Enter** paso a paso explicando cada rol: `counter.aya` registra, `almacen.aya` y
  `almacen.lim` mueven, `counter.lim` entrega.
- Detenerse en el paso de **clave incorrecta**: la regla de negocio la rechaza con **422**.
- En el rastreo final: "el público ve el historial, pero solo las **iniciales** del destinatario".
- Al terminar: `Remove-Item Env:PAUSA`.
- Abrir el enlace **Página** que imprime al final (`http://localhost:3000/?codigo=...`): así lo ve el cliente,
  con la barra de avance y el historial. Probar también un código inexistente (`AYA-2026-999999`).

### 3. Swagger y seguridad (2 min) — `/docs`

- `POST /api/auth/login` → **Try it out** → **Execute** (el ejemplo ya trae `counter.aya`).
- Sin token, `POST /api/envios` → **401**. Con el token de `almacen.aya` (rol sin permiso) → **403**.
- Con el token de `counter.aya` → **Execute** con el ejemplo → **201** con código y clave.
- **Qué decir:** "JWT con roles; la agencia sale del token, no del cuerpo; Zod rechaza campos extra
  (mass assignment); el rastreo público tiene límite de 30 consultas por minuto".

### 4. Mensajería y tolerancia a fallos (3 min) — terminal + RabbitMQ

```powershell
docker compose stop notificaciones
npm run demo:api
```

- En RabbitMQ, la cola `rutapack.notificaciones` muestra **3 mensajes en Ready** y **0 consumidores**.
- **Qué decir:** "el servicio de SMS está caído, pero los envíos se registraron igual: los avisos esperan en la cola".

```powershell
docker compose start notificaciones
docker compose logs notificaciones --tail 5
```

- La cola baja a **0**: los SMS se enviaron al volver el servicio (**consistencia eventual**, sin perder mensajes).

### 5. Persistencia y salud (1.5 min) — terminal + navegador

```powershell
docker compose restart api
```

- Consultar en Swagger `GET /api/rastreo/{codigo}` con el código del paso 3: **el envío sigue ahí** (PostgreSQL).

```powershell
docker compose stop postgres
```

- `http://localhost:3000/health` → **503** `"estado":"caido"`, `"baseDatos":"NO_DISPONIBLE"`.
- `docker compose start postgres` → a los pocos segundos vuelve a `ok`.

### 6. Observabilidad (2 min) — Jaeger

- Servicio **`rutapack-api`** → Span Name **`POST /api/envios`** → **Find Traces** → abrir una traza.
- **Qué decir:** "una sola traza cruza dos procesos: la API guarda en PostgreSQL, publica en RabbitMQ
  y el worker de notificaciones continúa la misma traza". Señalar la columna de servicios.
- Opcional: `docker compose logs api --tail 3` → cada línea JSON lleva `correlationId` y `traceId`;
  pegar el `traceId` en **Lookup by Trace ID**.

### 7. Calidad y entrega continua (1.5 min) — GitHub Actions

- Abrir la última ejecución de **CI** en `main`: typecheck y pruebas (cobertura mínima de 80 %),
  auditoría, imagen Docker con prueba de humo, prueba de carga con k6 y CodeQL.
- **Qué decir:** "174 pruebas: unitarias, de API y de integración con PostgreSQL y RabbitMQ reales
  (Testcontainers); 93.6 % de cobertura".

### 8. Rendimiento (opcional, 1 min) — terminal

```powershell
npm run carga:entorno
$env:PERFIL="ci"; npm run carga
```

- ~35 s. **Qué decir:** "p95 de 4 ms con 100 usuarios simultáneos y ~800 consultas por segundo sin errores".
- Después, restaurar el límite normal: `docker compose up -d`.

## Plan B

| Si pasa esto | Hacer esto |
|---|---|
| La API no responde | `docker compose up -d --wait` y esperar los 5 contenedores en verde |
| Docker Desktop no arranca | Mostrar la evidencia ya generada: Actions en verde, tablas de k6 del README, capturas |
| `npm run demo:api` falla en un paso | Leer el mensaje rojo (indica el paso y el código HTTP); seguir el flujo a mano en Swagger |
| Jaeger no muestra la traza | Cambiar *Lookback* a *Last 2 hours*, o ejecutar `npm run demo:api` y volver a buscar |
| Sin internet | Todo corre local; solo GitHub requiere conexión (usar capturas) |

## Preguntas probables

- **¿Por qué arquitectura hexagonal?** Permitió cambiar memoria por PostgreSQL y SMS directo por eventos sin modificar el dominio ni sus pruebas.
- **¿Qué pasa si RabbitMQ se cae?** La API sigue registrando; `/health` muestra `mensajeria: DESCONECTADA` (degradado) y la conexión se recupera sola. Limitación conocida: si además se reinicia la API en ese momento, esos eventos se pierden; la solución es el patrón Outbox.
- **¿Cómo evitan dos SMS por el mismo evento?** Cada evento tiene un `id` único y el consumidor es idempotente.
- **¿Qué pasa si dos almaceneros mueven el mismo envío a la vez?** Concurrencia optimista: el segundo recibe **409** `CONFLICTO_CONCURRENCIA`.
- **¿Cómo miden DORA?** Con datos de GitHub: releases, tiempo de commit a merge, PRs de corrección y tiempo en volver a verde (ver README).

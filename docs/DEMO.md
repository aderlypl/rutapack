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
  2. `http://localhost:3000/panel` (panel del personal), `http://localhost:3000/` (rastreo) y `http://localhost:3000/docs` (Swagger)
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

### 2. Ciclo completo en el panel del personal (4 min) — `/panel`

Abrir `http://localhost:3000/panel` (o `https://rutapack.onrender.com/panel`). En **Usuarios de
demostración** se toca el usuario y se escribe la contraseña `rutapack123`.

1. **`counter.aya`** → **Llenar con datos de ejemplo**: al llenarse el DNI, el nombre se completa solo
   (consulta de DNI con resiliencia). **Registrar envío** → código, **clave de recojo**, tarifa y llegada.
   - **Qué decir:** "la clave se muestra una sola vez; el sistema solo guarda su huella".
   - Tocar **Ver como cliente ↗**: se abre el rastreo público en otra pestaña.
2. **Cerrar sesión** → **`almacen.aya`**: solo ve **Registrar movimiento**. El código ya está puesto →
   **Consultar** → el panel ofrece solo el siguiente estado válido. Registrar *En almacén de origen* y *En tránsito*.
   - **Qué decir:** "el panel oculta lo que no corresponde al rol, pero quien decide es el servidor".
3. **`almacen.lim`** → *En almacén de destino* → *Listo para recoger*.
4. **`counter.lim`** → **Entregar envío** → **Consultar** → DNI `71234567`, nombre `Luis Pérez Rojas`:
   - Primero con una **clave incorrecta** → **422 CLAVE_INCORRECTA** (regla de negocio).
   - Luego con la clave correcta → "Entregado a Luis Pérez Rojas (el destinatario)".
5. Volver a la pestaña del cliente y recargar: barra de avance completa e historial con fecha, hora y agencia.
   Probar también un código inexistente (`AYA-2026-999999`).

### 3. Seguridad de la API (2 min) — Swagger `/docs`

- **Qué decir:** "el panel usa esta misma API; aquí se ve sin interfaz".
- Sin token, `POST /api/envios` → **401**. Con el token de `almacen.aya` (rol sin permiso) → **403**.
- **Qué decir:** "JWT con roles; la agencia sale del token, no del cuerpo; Zod rechaza campos extra
  (mass assignment); el rastreo público tiene límite de 30 consultas por minuto".
- Alternativa rápida por consola: `$env:PAUSA="1"; npm run demo:api` recorre el mismo ciclo con cada rol
  (al terminar: `Remove-Item Env:PAUSA`).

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

- Recargar la pestaña del rastreo del paso 2: **el envío sigue ahí** (PostgreSQL).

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
- **Qué decir:** "184 pruebas: unitarias, de API y de integración con PostgreSQL y RabbitMQ reales
  (Testcontainers); 93.8 % de cobertura".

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
| `npm run demo:api` falla en un paso | Leer el mensaje rojo (indica el paso y el código HTTP); seguir el flujo a mano en el panel |
| El panel muestra "Despertando el servidor…" | Es el plan gratuito de Render: esperar (hasta 1 min) mientras se explica el diagrama de arquitectura |
| Jaeger no muestra la traza | Cambiar *Lookback* a *Last 2 hours*, o ejecutar `npm run demo:api` y volver a buscar |
| Sin internet | Todo corre local; solo GitHub requiere conexión (usar capturas) |

## Preguntas probables

- **¿Por qué arquitectura hexagonal?** Permitió cambiar memoria por PostgreSQL y SMS directo por eventos sin modificar el dominio ni sus pruebas.
- **¿Qué pasa si RabbitMQ se cae?** La API sigue registrando; `/health` muestra `mensajeria: DESCONECTADA` (degradado) y la conexión se recupera sola. Limitación conocida: si además se reinicia la API en ese momento, esos eventos se pierden; la solución es el patrón Outbox.
- **¿Cómo evitan dos SMS por el mismo evento?** Cada evento tiene un `id` único y el consumidor es idempotente.
- **¿Qué pasa si dos almaceneros mueven el mismo envío a la vez?** Concurrencia optimista: el segundo recibe **409** `CONFLICTO_CONCURRENCIA`.
- **¿Cómo miden DORA?** Con datos de GitHub: releases, tiempo de commit a merge, PRs de corrección y tiempo en volver a verde (ver README).

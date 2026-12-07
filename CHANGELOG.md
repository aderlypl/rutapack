# Historial de versiones

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versionado semántico](https://semver.org/lang/es/).

## [1.3.2] - 2026-12-07

### Corregido

- La documentación de Swagger (`/docs` y `/openapi.json`) mostraba la versión 1.2.3 aunque el sistema ya estaba
  en la 1.3.1. Ahora muestra la versión real y una prueba verifica que coincida con `package.json`.

## [1.3.1] - 2026-12-04

### Corregido

- Panel del personal: al registrar un envío nuevo (o al cambiar el código a mano), las pestañas de movimiento y
  entrega seguían mostrando el estado del envío consultado antes, junto al código nuevo. Ahora se borra lo
  consultado al cambiar el código, para no mezclar datos de dos envíos.

## [1.3.0] - 2026-12-04

### Agregado

- **Panel del personal** en `/panel`: inicio de sesión y, según el rol, registrar envío (con autocompletado
  del nombre por DNI), registrar movimiento (solo ofrece los pasos válidos desde el estado actual) y entregar
  validando DNI y clave. Usa la API existente; los permisos los sigue validando el servidor.
- La página de rastreo enlaza al panel y avisa cuando el servidor de la nube está despertando (respuesta de
  más de 3 segundos), en lugar de quedarse en "Buscando…" sin explicación.

### Cambiado

- Los mensajes de validación de la API están todos en español (también los genéricos de Zod, como
  "Demasiado pequeño" o "Llave desconocida").

## [1.2.3] - 2026-12-03

### Seguridad

- Completa la corrección de la inyección en registros: la versión 1.2.2 saneaba solo el mensaje, pero el
  celular también viene del evento y sus últimos dígitos quedan visibles al enmascararlo. Ahora se sanea la
  línea completa, y los saltos de línea se eliminan con la forma que reconoce CodeQL (`/\n|\r/g`).

## [1.2.2] - 2026-12-03

### Seguridad

- **Inyección en registros (CodeQL, CWE-117):** el SMS simulado reemplaza los saltos de línea y demás
  caracteres de control del mensaje. Un evento falsificado en la cola ya no puede inventar líneas falsas
  en el registro.

## [1.2.1] - 2026-12-03

### Corregido

- Render pone tres proxies delante de la API (Cloudflare, su nodo de salida y el balanceador): `TRUST_PROXY`
  pasa a `3` en `render.yaml` para que el límite del rastreo cuente la IP real del cliente. Verificado en
  producción con la cabecera `RateLimit` (con `1` y `2` se contaba la IP de un nodo intermedio).

## [1.2.0] - 2026-12-03

### Agregado

- **Despliegue en Render** con `render.yaml` (Blueprint): la API con el mismo `Dockerfile` y PostgreSQL
  administrado sin acceso desde internet. Se despliega solo cuando los checks del CI pasan en `main`.
- Variable `TRUST_PROXY`: detrás del balanceador de la nube el límite del rastreo cuenta la IP real de
  cada cliente. Con `0` (por defecto) se ignora `X-Forwarded-For`, para que nadie pueda falsear su IP.

## [1.1.0] - 2026-12-03

### Agregado

- **Página pública de rastreo** en `/`: el cliente ingresa su código y ve el estado, una barra de
  avance y el historial. Acepta enlaces directos (`/?codigo=...`). HTML, CSS y JS propios, servidos con
  la CSP estricta de helmet y sin recursos externos.

### Corregido

- **Privacidad:** el rastreo público ya no devuelve las observaciones de los eventos. La de la entrega
  incluía el nombre completo de quien recibió ("Entregado a ..."), y las de los operadores son texto libre.

## [1.0.1] - 2026-12-03

Preparación de la sustentación.

### Agregado

- `npm run demo:api`: recorre el ciclo completo de un envío contra la API en ejecución, con cada rol,
  un intento de entrega con clave incorrecta y el rastreo final.
- Guion de la demostración en `docs/DEMO.md`, con plan B y preguntas probables.

### Corregido

- Swagger: cada operación trae un ejemplo completo que la API acepta. Antes, el ejemplo generado de
  `POST /api/envios` incluía `autorizado.dni: "string"` y respondía 400. Una prueba verifica que los
  ejemplos pasen la misma validación que la API.
- `GET /health` ya no genera trazas ni logs `info`: el healthcheck de Docker tapaba las peticiones reales en Jaeger.

## [1.0.0] - 2026-12-02

Cierre del Sprint 3: el sistema queda listo para operar con base de datos, mensajería,
observabilidad y entrega continua.

### Agregado

- **CI/CD y contenedores (HU-10):** Dockerfile multi-stage con usuario sin privilegios y
  `HEALTHCHECK`; Docker Compose; GitHub Actions con typecheck, pruebas con cobertura mínima
  del 80 %, auditoría de dependencias, construcción y prueba de humo de la imagen, publicación
  en GHCR desde `main` y análisis de seguridad con CodeQL.
- **Observabilidad (HU-11):** logs JSON con pino, ID de correlación (`X-Correlation-Id`) en
  respuestas y logs, trazas distribuidas con OpenTelemetry y Jaeger; datos sensibles ocultos.
- **Persistencia en PostgreSQL (HU-12):** repositorio de envíos, migraciones versionadas,
  concurrencia optimista (409 `CONFLICTO_CONCURRENCIA`), correlativos atómicos y pruebas de
  integración con Testcontainers. `/health` responde 503 si la base de datos cae.
- **Mensajería con RabbitMQ (HU-13):** eventos `EnvioRegistrado`, `EnvioDisponible`,
  `EnvioEnReparto` y `EnvioEntregado`; proceso de notificaciones separado con reintentos,
  cola de fallidos, idempotencia y trazas que cruzan procesos. Nuevo SMS al remitente cuando
  su envío se entrega.
- **Pruebas de carga con k6 (HU-14):** rastreo público con p95 de 4 ms para 100 usuarios
  simultáneos y capacidad de ~800 consultas por segundo por instancia; se ejecutan en el CI.

### Cambiado

- Los casos de uso publican eventos en lugar de enviar SMS directamente.
- El build genera dos programas: `dist/server.js` (API) y `dist/notificaciones.js`.

## [0.2.0] - 2026-12-02

Cierre del Sprint 2.

### Agregado

- **API REST segura (HU-08):** Express 5, JWT, roles (COUNTER, ALMACEN, ADMIN), validación
  con Zod, helmet, rate limit en el rastreo público, manejo centralizado de errores y Swagger.
- **Resiliencia (HU-09):** consulta de DNI y envío de SMS con Retry, Circuit Breaker, Timeout
  y Fallback (cockatiel); simulación de fallas por variables de entorno.

## [0.1.0] - Sprint 1

### Agregado

- Dominio del envío: registro con tarifa (estándar y express), peso volumétrico, código de
  rastreo, clave de recojo, máquina de estados, movimientos entre agencias, entrega con
  validación de identidad, contra entrega, almacenaje y devolución.
- Rastreo público sin datos personales y demo por consola.

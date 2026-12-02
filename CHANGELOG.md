# Historial de versiones

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versionado semántico](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-08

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

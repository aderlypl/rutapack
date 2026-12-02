# RutaPack — Sistema de gestión de encomiendas con rastreo

Proyecto Final del curso **IS-388 Construcción y Evolución de Software** (UNSCH, 2026-II).

Registro de envíos entre agencias, movimientos logísticos con fecha y hora,
recojo/entrega validando identidad y clave, y rastreo público por código.

## Requisitos

- Node.js 22 o superior

## Comandos

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias |
| `npm test` | Corre las pruebas unitarias (Vitest) |
| `npm run test:watch` | Pruebas en modo observador (para el ciclo TDD) |
| `npm run test:coverage` | Pruebas con reporte de cobertura (`coverage/index.html`) |
| `npm run typecheck` | Verifica tipos con TypeScript |
| `npm run demo` | Ejecuta por consola el flujo completo: registro → movimientos → recojo → rastreo |

## Arquitectura (Clean / Hexagonal)

```
src/
  domain/                 Reglas de negocio puras (sin frameworks ni BD)
    envio/                Envio (agregado raíz), EstadoEnvio (máquina de estados), EventoRastreo
    tarifa/               Estrategias de tarifa (Strategy + Decorator + Factory)
    value-objects/        Dinero, Dni, Contacto, Paquete, CodigoRastreo, ClaveRecojo
    errors/               DomainError
  application/            Casos de uso y puertos (interfaces)
    ports.ts              EnvioRepository, TarifarioRepository, generadores, Reloj
    use-cases/            RegistrarEnvio, RegistrarMovimiento, EntregarEnvio, ConsultarRastreo
  infrastructure/         Adaptadores (hoy en memoria; luego PostgreSQL, RabbitMQ, SMS)
  demo.ts                 Armado de dependencias para la demo por consola
tests/
  unit/domain/            Pruebas del dominio
  unit/application/       Pruebas de casos de uso con dobles de prueba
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
| Rastreo público sin datos personales (solo iniciales) | `ConsultarRastreo` |

## Patrones de diseño usados

- **Strategy**: `EstrategiaTarifa` con `TarifaEstandar` / `TarifaExpress`
- **Decorator**: `TarifaExpress` envuelve otra estrategia y le agrega el recargo
- **Factory**: `crearEstrategiaTarifa(servicio)`
- **Repository + Ports & Adapters**: `EnvioRepository` / `EnvioRepositoryEnMemoria`
- **Máquina de estados** con tabla de transiciones en `EstadoEnvio`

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

## Próximos sprints

- **Sprint 2 (sem. 9–10)**: API REST con Express, JWT y roles (counter, almacén, admin), validación con Zod,
  middleware global de errores, Swagger, rate limit en el rastreo público, resiliencia (Retry / Circuit Breaker)
  para la API de DNI y el proveedor de SMS.
- **Sprint 3 (sem. 11–12)**: PostgreSQL, RabbitMQ (eventos `EnvioRegistrado`, `EnvioDisponible`, `EnvioEntregado`
  → notificaciones), logs estructurados, OpenTelemetry, `/health`, Docker Compose.
- **Sprint 4 (sem. 13–14)**: Testcontainers, pruebas de carga con k6 sobre el rastreo, GitHub Actions con SAST.

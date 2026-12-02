import { isSpanContextValid, trace } from '@opentelemetry/api';
import { pino, stdTimeFunctions, type DestinationStream, type LevelWithSilent, type Logger } from 'pino';
import { contextoActual } from './contexto';

export type { Logger };

/** Campos que nunca deben llegar a los logs, en la raíz o un nivel anidados. */
const CAMPOS_SENSIBLES = ['password', 'token', 'clave', 'claveRecojo', 'authorization', 'jwtSecreto'];
const RUTAS_OCULTAS = CAMPOS_SENSIBLES.flatMap((campo) => [campo, `*.${campo}`]);

export interface OpcionesLogger {
  nivel?: LevelWithSilent;
  servicio?: string;
}

/**
 * Logs estructurados en JSON (una línea por evento), listos para Loki, ELK o CloudWatch.
 * Cada línea incluye el ID de correlación y el traceId/spanId de OpenTelemetry,
 * lo que permite saltar de un log a la traza completa de su petición.
 */
export function crearLogger(opciones: OpcionesLogger = {}, destino?: DestinationStream): Logger {
  const configuracion = {
    level: opciones.nivel ?? 'info',
    base: { servicio: opciones.servicio ?? 'rutapack' },
    messageKey: 'mensaje',
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (etiqueta: string) => ({ nivel: etiqueta }) },
    redact: { paths: RUTAS_OCULTAS, censor: '[OCULTO]' },
    mixin: datosDeCorrelacion,
  };
  return destino ? pino(configuracion, destino) : pino(configuracion);
}

function datosDeCorrelacion(): Record<string, string> {
  const datos: Record<string, string> = {};
  const contexto = contextoActual();
  if (contexto) datos['correlationId'] = contexto.correlationId;

  const span = trace.getActiveSpan()?.spanContext();
  if (span && isSpanContextValid(span)) {
    datos['traceId'] = span.traceId;
    datos['spanId'] = span.spanId;
  }
  return datos;
}

/** El celular es dato personal: en logs solo se muestran los últimos 3 dígitos. */
export function enmascararCelular(celular: string): string {
  return celular.length > 3 ? `${'*'.repeat(celular.length - 3)}${celular.slice(-3)}` : '***';
}

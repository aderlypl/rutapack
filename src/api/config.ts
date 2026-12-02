import type { LevelWithSilent } from 'pino';
import type { OpcionesServicioSimulado } from './dependencias';

export interface Config {
  puerto: number;
  jwtSecreto: string;
  /** Consultas de rastreo público permitidas por IP y por minuto. */
  rastreoLimitePorMinuto: number;
  /** Simulación de fallas de servicios externos, para demostrar la resiliencia. */
  servicioDni: OpcionesServicioSimulado;
  servicioSms: OpcionesServicioSimulado;
  /** Nivel mínimo de log: fatal, error, warn, info, debug, trace o silent. */
  nivelLog: LevelWithSilent;
  /** Colector OTLP/HTTP para las trazas (p. ej. http://jaeger:4318). Vacío: no se exportan. */
  otlpEndpoint: string | undefined;
  /** Cadena de conexión a PostgreSQL. Vacía: los envíos se guardan en memoria. */
  databaseUrl: string | undefined;
}

const NIVELES_LOG: readonly LevelWithSilent[] = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

function nivelLog(valor: string | undefined): LevelWithSilent {
  const nivel = NIVELES_LOG.find((n) => n === (valor ?? 'info'));
  if (!nivel) throw new Error(`LOG_LEVEL inválido: "${valor}" (use ${NIVELES_LOG.join(', ')})`);
  return nivel;
}

const SECRETO_DESARROLLO = 'secreto-solo-para-desarrollo-no-usar-en-produccion';

function porcentaje(valor: string | undefined): number {
  const numero = Number(valor ?? 0);
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
    throw new Error(`Porcentaje inválido: "${valor}" (debe estar entre 0 y 100)`);
  }
  return numero / 100;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const produccion = env['NODE_ENV'] === 'production';
  const jwtSecreto = env['JWT_SECRET'] ?? (produccion ? '' : SECRETO_DESARROLLO);

  if (jwtSecreto.length < 32) {
    throw new Error('JWT_SECRET es obligatorio y debe tener al menos 32 caracteres');
  }

  return {
    puerto: Number(env['PORT'] ?? 3000),
    jwtSecreto,
    rastreoLimitePorMinuto: Number(env['RASTREO_LIMITE_POR_MINUTO'] ?? 30),
    servicioDni: {
      probabilidadFalla: porcentaje(env['FALLA_DNI_PORCENTAJE']),
      latenciaMs: Number(env['LATENCIA_DNI_MS'] ?? 0),
    },
    servicioSms: {
      probabilidadFalla: porcentaje(env['FALLA_SMS_PORCENTAJE']),
      latenciaMs: Number(env['LATENCIA_SMS_MS'] ?? 0),
    },
    nivelLog: nivelLog(env['LOG_LEVEL']),
    otlpEndpoint: env['OTEL_EXPORTER_OTLP_ENDPOINT'] || undefined,
    databaseUrl: env['DATABASE_URL'] || undefined,
  };
}

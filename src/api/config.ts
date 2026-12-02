import type { OpcionesServicioSimulado } from './dependencias';

export interface Config {
  puerto: number;
  jwtSecreto: string;
  /** Consultas de rastreo público permitidas por IP y por minuto. */
  rastreoLimitePorMinuto: number;
  /** Simulación de fallas de servicios externos, para demostrar la resiliencia. */
  servicioDni: OpcionesServicioSimulado;
  servicioSms: OpcionesServicioSimulado;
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
  };
}

export interface Config {
  puerto: number;
  jwtSecreto: string;
  /** Consultas de rastreo público permitidas por IP y por minuto. */
  rastreoLimitePorMinuto: number;
}

const SECRETO_DESARROLLO = 'secreto-solo-para-desarrollo-no-usar-en-produccion';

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
  };
}

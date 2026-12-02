import {
  BrokenCircuitError,
  circuitBreaker,
  CircuitState,
  ConsecutiveBreaker,
  ExponentialBackoff,
  handleAll,
  handleWhen,
  retry,
  timeout,
  TimeoutStrategy,
  wrap,
  type CircuitBreakerPolicy,
  type IPolicy,
} from 'cockatiel';

export interface OpcionesResiliencia {
  /** Reintentos después del primer intento fallido. */
  reintentos: number;
  /** Espera antes del primer reintento; se duplica en cada uno (backoff exponencial). */
  esperaInicialMs: number;
  /** Tiempo máximo de cada intento. */
  timeoutMs: number;
  /** Fallas consecutivas (contando cada intento) que abren el circuito. */
  fallasParaAbrir: number;
  /** Tiempo que el circuito permanece abierto antes de probar de nuevo (semiabierto). */
  abiertoDuranteMs: number;
}

export const RESILIENCIA_POR_DEFECTO: OpcionesResiliencia = {
  reintentos: 2,
  esperaInicialMs: 200,
  timeoutMs: 3000,
  fallasParaAbrir: 5,
  abiertoDuranteMs: 30_000,
};

export type EstadoCircuito = 'CERRADO' | 'ABIERTO' | 'SEMIABIERTO' | 'AISLADO';

const NOMBRE_ESTADO: Record<CircuitState, EstadoCircuito> = {
  [CircuitState.Closed]: 'CERRADO',
  [CircuitState.Open]: 'ABIERTO',
  [CircuitState.HalfOpen]: 'SEMIABIERTO',
  [CircuitState.Isolated]: 'AISLADO',
};

export interface PoliticaResiliente {
  politica: IPolicy;
  estado(): EstadoCircuito;
}

/**
 * Combina las políticas en este orden (de afuera hacia adentro):
 *   Retry → Circuit Breaker → Timeout → llamada real
 * - Timeout: corta un intento que tarda demasiado.
 * - Circuit Breaker: tras varias fallas seguidas deja de llamar al servicio por un tiempo
 *   (falla rápido en vez de esperar timeouts) y evita caídas en cascada.
 * - Retry: reintenta fallas transitorias, pero no cuando el circuito está abierto.
 */
export function crearPoliticaResiliente(opciones: OpcionesResiliencia): PoliticaResiliente {
  const reintento = retry(
    handleWhen((error) => !(error instanceof BrokenCircuitError)),
    {
      maxAttempts: opciones.reintentos,
      backoff: new ExponentialBackoff({ initialDelay: opciones.esperaInicialMs, maxDelay: opciones.timeoutMs }),
    },
  );
  const interruptor: CircuitBreakerPolicy = circuitBreaker(handleAll, {
    halfOpenAfter: opciones.abiertoDuranteMs,
    breaker: new ConsecutiveBreaker(opciones.fallasParaAbrir),
  });
  const limiteTiempo = timeout(opciones.timeoutMs, TimeoutStrategy.Aggressive);

  return {
    politica: wrap(reintento, interruptor, limiteTiempo),
    estado: () => NOMBRE_ESTADO[interruptor.state],
  };
}

import type { ConsultaDni, ResultadoConsultaDni } from '../../application/ports';
import {
  crearPoliticaResiliente,
  type EstadoCircuito,
  type OpcionesResiliencia,
  type PoliticaResiliente,
} from './Resiliencia';

export type RegistroAdvertencia = (mensaje: string) => void;

/**
 * Patrón Decorator: envuelve cualquier ConsultaDni y le agrega Retry, Circuit Breaker,
 * Timeout y Fallback, sin que el caso de uso ni el adaptador real lo sepan.
 */
export class ConsultaDniResiliente implements ConsultaDni {
  private readonly resiliencia: PoliticaResiliente;

  constructor(
    private readonly interno: ConsultaDni,
    opciones: OpcionesResiliencia,
    private readonly advertir: RegistroAdvertencia = (m) => console.warn(m),
  ) {
    this.resiliencia = crearPoliticaResiliente(opciones);
  }

  async consultar(dni: string): Promise<ResultadoConsultaDni> {
    try {
      return await this.resiliencia.politica.execute(() => this.interno.consultar(dni));
    } catch (error) {
      // Fallback: el sistema sigue operando; el counter ingresa el nombre a mano.
      this.advertir(`[DNI] Servicio no disponible (circuito ${this.estadoCircuito()}): ${describir(error)}`);
      return { estado: 'NO_DISPONIBLE' };
    }
  }

  estadoCircuito(): EstadoCircuito {
    return this.resiliencia.estado();
  }
}

export function describir(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

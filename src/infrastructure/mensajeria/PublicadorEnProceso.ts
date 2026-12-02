import type { EventoEnvio } from '../../application/eventos';
import type { ManejadorEvento, PublicadorEventos } from '../../application/ports';

/**
 * Publicador sin broker: entrega el evento directamente a los manejadores del mismo
 * proceso. Se usa en desarrollo y pruebas, o si no se configura RABBITMQ_URL.
 * Una falla en un manejador no afecta a los demás ni a quien publica.
 */
export class PublicadorEnProceso implements PublicadorEventos {
  constructor(
    private readonly manejadores: readonly ManejadorEvento[],
    private readonly alFallar: (error: unknown, evento: EventoEnvio) => void = () => {},
  ) {}

  async publicar(evento: EventoEnvio): Promise<void> {
    const resultados = await Promise.allSettled(this.manejadores.map((m) => m.manejar(evento)));
    for (const resultado of resultados) {
      if (resultado.status === 'rejected') this.alFallar(resultado.reason, evento);
    }
  }
}

import { context, propagation, SpanKind, trace } from '@opentelemetry/api';
import amqp, { type AmqpConnectionManager, type ChannelWrapper } from 'amqp-connection-manager';
import type { EventoEnvio } from '../../application/eventos';
import type { PublicadorEventos } from '../../application/ports';
import { trazador } from '../observabilidad/trazas';
import { declararTopologia, TOPOLOGIA } from './topologia';

export type EstadoMensajeria = 'CONECTADA' | 'DESCONECTADA';

export interface OpcionesPublicador {
  /** Se llama si un evento no se pudo publicar (para registrarlo en el log). */
  alFallar?: (error: unknown, evento: EventoEnvio) => void;
}

/**
 * Publica los eventos en el exchange `rutapack.eventos`, con la clave de ruteo igual
 * al tipo de evento. Usa amqp-connection-manager: reconecta solo y, mientras RabbitMQ
 * está caído, guarda los mensajes en memoria y los envía al volver.
 *
 * Mejora futura: patrón Outbox (guardar el evento en PostgreSQL en la misma transacción)
 * para no perderlo si la API se reinicia mientras RabbitMQ está caído.
 */
export class PublicadorRabbitMQ implements PublicadorEventos {
  private readonly conexion: AmqpConnectionManager;
  private readonly canal: ChannelWrapper;

  constructor(
    url: string,
    private readonly opciones: OpcionesPublicador = {},
  ) {
    this.conexion = amqp.connect([url]);
    this.canal = this.conexion.createChannel({ json: true, setup: declararTopologia });
  }

  publicar(evento: EventoEnvio): Promise<void> {
    const span = trazador().startSpan(`rabbitmq.publicar ${evento.tipo}`, {
      kind: SpanKind.PRODUCER,
      attributes: { 'messaging.system': 'rabbitmq', 'messaging.destination.name': TOPOLOGIA.exchange },
    });
    // La cabecera traceparent permite que el consumidor continúe la misma traza.
    const cabeceras: Record<string, string> = {};
    propagation.inject(trace.setSpan(context.active(), span), cabeceras);

    return this.canal
      .publish(TOPOLOGIA.exchange, evento.tipo, evento, {
        persistent: true,
        messageId: evento.id,
        contentType: 'application/json',
        type: evento.tipo,
        headers: cabeceras,
      })
      .then(
        () => undefined,
        (error: unknown) => {
          this.opciones.alFallar?.(error, evento);
          throw error;
        },
      )
      .finally(() => span.end());
  }

  estado(): EstadoMensajeria {
    return this.conexion.isConnected() ? 'CONECTADA' : 'DESCONECTADA';
  }

  /** Espera a que la conexión y la topología estén listas. */
  esperarConexion(): Promise<void> {
    return this.canal.waitForConnect();
  }

  async cerrar(): Promise<void> {
    await this.canal.close();
    await this.conexion.close();
  }
}

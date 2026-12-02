import { propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode } from '@opentelemetry/api';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import amqp, { type AmqpConnectionManager, type ChannelWrapper } from 'amqp-connection-manager';
import { ExponentialBackoff, handleAll, retry, type RetryPolicy } from 'cockatiel';
import { esEventoEnvio, type EventoEnvio } from '../../application/eventos';
import type { ManejadorEvento } from '../../application/ports';
import { trazador } from '../observabilidad/trazas';
import { declararTopologia, TOPOLOGIA } from './topologia';

export interface OpcionesConsumidor {
  /** Reintentos del manejador antes de mandar el mensaje a la cola de fallidos. */
  reintentos?: number;
  esperaInicialMs?: number;
  /** Mensajes que RabbitMQ entrega sin confirmar a la vez (control de carga). */
  prefetch?: number;
  alProcesar?: (evento: EventoEnvio) => void;
  alFallar?: (error: unknown, evento: EventoEnvio | undefined) => void;
}

/** Recuerda los últimos ids procesados para descartar entregas duplicadas. */
class IdsRecientes {
  private readonly ids = new Set<string>();

  constructor(private readonly capacidad: number) {}

  has(id: string): boolean {
    return this.ids.has(id);
  }

  add(id: string): void {
    this.ids.add(id);
    if (this.ids.size > this.capacidad) {
      const masAntiguo = this.ids.values().next().value;
      if (masAntiguo !== undefined) this.ids.delete(masAntiguo);
    }
  }
}

/**
 * Consume la cola `rutapack.notificaciones` y pasa cada evento al manejador.
 *
 * - Confirmación manual (ack) solo cuando el manejador terminó bien: si el proceso
 *   cae a mitad, RabbitMQ vuelve a entregar el mensaje (entrega "al menos una vez").
 * - Reintentos con espera exponencial; si se agotan, nack sin reencolar → cola de fallidos.
 * - Mensajes mal formados van directo a fallidos (no tiene sentido reintentarlos).
 * - Idempotencia: un mismo id no se procesa dos veces.
 * - Continúa la traza de la API leyendo la cabecera traceparent del mensaje.
 */
export class ConsumidorRabbitMQ {
  private conexion: AmqpConnectionManager | undefined;
  private canal: ChannelWrapper | undefined;
  private readonly politica: RetryPolicy;
  private readonly procesados = new IdsRecientes(10_000);

  constructor(
    private readonly url: string,
    private readonly manejador: ManejadorEvento,
    private readonly opciones: OpcionesConsumidor = {},
  ) {
    this.politica = retry(handleAll, {
      maxAttempts: opciones.reintentos ?? 3,
      backoff: new ExponentialBackoff({ initialDelay: opciones.esperaInicialMs ?? 500 }),
    });
  }

  async iniciar(): Promise<void> {
    this.conexion = amqp.connect([this.url]);
    this.canal = this.conexion.createChannel({
      setup: async (canal: ConfirmChannel) => {
        await declararTopologia(canal);
        await canal.prefetch(this.opciones.prefetch ?? 10);
        await canal.consume(TOPOLOGIA.cola, (mensaje) => {
          if (mensaje) void this.procesar(canal, mensaje);
        });
      },
    });
    await this.canal.waitForConnect();
  }

  estaConectado(): boolean {
    return this.conexion?.isConnected() ?? false;
  }

  async cerrar(): Promise<void> {
    await this.canal?.close();
    await this.conexion?.close();
  }

  private async procesar(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    const evento = leerEvento(mensaje);
    if (!evento) {
      this.opciones.alFallar?.(new Error('Mensaje con formato inválido'), undefined);
      canal.nack(mensaje, false, false);
      return;
    }
    if (this.procesados.has(evento.id)) {
      canal.ack(mensaje);
      return;
    }

    const padre = propagation.extract(ROOT_CONTEXT, mensaje.properties.headers ?? {});
    await trazador().startActiveSpan(
      `rabbitmq.procesar ${evento.tipo}`,
      {
        kind: SpanKind.CONSUMER,
        attributes: { 'messaging.system': 'rabbitmq', 'messaging.destination.name': TOPOLOGIA.cola },
      },
      padre,
      async (span) => {
        try {
          await this.politica.execute(() => this.manejador.manejar(evento));
          this.procesados.add(evento.id);
          canal.ack(mensaje);
          this.opciones.alProcesar?.(evento);
        } catch (error) {
          span.recordException(error instanceof Error ? error : String(error));
          span.setStatus({ code: SpanStatusCode.ERROR });
          canal.nack(mensaje, false, false);
          this.opciones.alFallar?.(error, evento);
        } finally {
          span.end();
        }
      },
    );
  }
}

function leerEvento(mensaje: ConsumeMessage): EventoEnvio | undefined {
  try {
    const contenido: unknown = JSON.parse(mensaje.content.toString('utf8'));
    return esEventoEnvio(contenido) ? contenido : undefined;
  } catch {
    return undefined;
  }
}

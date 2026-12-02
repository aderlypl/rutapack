import type { ConfirmChannel } from 'amqplib';
import { TIPOS_EVENTO } from '../../application/eventos';

/**
 * Topología de RabbitMQ:
 *
 *   API ──publica──▶ [rutapack.eventos] (topic) ──EnvioRegistrado, EnvioDisponible...──▶ (rutapack.notificaciones) ──▶ proceso de notificaciones
 *                                                                                              │ rechazado tras reintentos
 *                                                                                              ▼
 *                                              [rutapack.eventos.fallidos] ──▶ (rutapack.notificaciones.fallidas)  ← revisión manual
 *
 * Todo es durable: los mensajes sobreviven a un reinicio de RabbitMQ.
 */
export const TOPOLOGIA = {
  exchange: 'rutapack.eventos',
  cola: 'rutapack.notificaciones',
  exchangeFallidos: 'rutapack.eventos.fallidos',
  colaFallidos: 'rutapack.notificaciones.fallidas',
} as const;

/** Idempotente: declarar algo que ya existe con la misma configuración no hace nada. */
export async function declararTopologia(canal: ConfirmChannel): Promise<void> {
  await canal.assertExchange(TOPOLOGIA.exchange, 'topic', { durable: true });
  await canal.assertExchange(TOPOLOGIA.exchangeFallidos, 'fanout', { durable: true });

  await canal.assertQueue(TOPOLOGIA.colaFallidos, { durable: true });
  await canal.bindQueue(TOPOLOGIA.colaFallidos, TOPOLOGIA.exchangeFallidos, '');

  await canal.assertQueue(TOPOLOGIA.cola, {
    durable: true,
    deadLetterExchange: TOPOLOGIA.exchangeFallidos, // un nack sin reencolar termina en fallidos
  });
  for (const tipo of TIPOS_EVENTO) {
    await canal.bindQueue(TOPOLOGIA.cola, TOPOLOGIA.exchange, tipo);
  }
}

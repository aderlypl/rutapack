/**
 * Proceso de notificaciones: consume los eventos de envío desde RabbitMQ y envía
 * los SMS. Corre separado de la API (docker compose: servicio "notificaciones"),
 * así una caída del proveedor de SMS nunca demora el registro de envíos.
 */
import { NotificarPorSms } from '../application/use-cases/NotificarPorSms';
import { cargarConfigNotificaciones } from '../api/config';
import { NotificadorSimulado } from '../infrastructure/externos/ServiciosSimulados';
import { ConsumidorRabbitMQ } from '../infrastructure/mensajeria/ConsumidorRabbitMQ';
import { crearLogger } from '../infrastructure/observabilidad/logger';
import { iniciarTrazas } from '../infrastructure/observabilidad/trazas';

const config = cargarConfigNotificaciones();
const logger = crearLogger({ nivel: config.nivelLog, servicio: 'rutapack-notificaciones' });
const trazas = iniciarTrazas({ servicio: 'rutapack-notificaciones', endpointOtlp: config.otlpEndpoint });

const sms = new NotificadorSimulado(config.servicioSms, (texto) => logger.info(texto));
const consumidor = new ConsumidorRabbitMQ(config.rabbitmqUrl, new NotificarPorSms(sms), {
  reintentos: config.reintentos,
  alProcesar: (evento) => logger.info({ tipo: evento.tipo, codigo: evento.codigo }, 'evento procesado'),
  alFallar: (error, evento) =>
    logger.error(
      { err: error, tipo: evento?.tipo, codigo: evento?.codigo },
      'evento enviado a la cola de fallidos',
    ),
});

await consumidor.iniciar();
logger.info(
  { fallaSms: `${config.servicioSms.probabilidadFalla * 100}%`, reintentos: config.reintentos },
  'proceso de notificaciones escuchando la cola rutapack.notificaciones',
);

function apagar(senal: string): void {
  logger.info({ senal }, 'apagando proceso de notificaciones');
  void Promise.allSettled([consumidor.cerrar(), trazas.shutdown()]).finally(() => process.exit(0));
}
process.once('SIGTERM', apagar);
process.once('SIGINT', apagar);

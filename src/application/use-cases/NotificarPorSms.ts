import type { EventoEnvio } from '../eventos';
import type { ManejadorEvento, Notificador } from '../ports';

/**
 * Reacciona a los eventos de envío mandando un SMS. Corre en el proceso de
 * notificaciones (consumidor de RabbitMQ) o, sin RabbitMQ, dentro de la API.
 *
 * Si el proveedor falla, la excepción se propaga: el consumidor decide si reintenta
 * o manda el mensaje a la cola de fallidos.
 */
export class NotificarPorSms implements ManejadorEvento {
  constructor(private readonly notificador: Notificador) {}

  async manejar(evento: EventoEnvio): Promise<void> {
    const { celular, mensaje } = sms(evento);
    await this.notificador.enviarSms(celular, mensaje);
  }
}

function sms(evento: EventoEnvio): { celular: string; mensaje: string } {
  switch (evento.tipo) {
    case 'EnvioRegistrado':
      return {
        celular: evento.celularDestinatario,
        mensaje: `RutaPack: tiene un envío ${evento.codigo} desde ${evento.agenciaOrigen}. Rastréelo con ese código.`,
      };
    case 'EnvioDisponible':
      return {
        celular: evento.celularDestinatario,
        mensaje: `RutaPack: su envío ${evento.codigo} ya está disponible en la agencia ${evento.agencia}. Recuerde llevar su DNI y la clave.`,
      };
    case 'EnvioEnReparto':
      return {
        celular: evento.celularDestinatario,
        mensaje: `RutaPack: su envío ${evento.codigo} salió a reparto y llegará hoy a su domicilio.`,
      };
    case 'EnvioEntregado':
      return {
        celular: evento.celularRemitente,
        mensaje: `RutaPack: su envío ${evento.codigo} fue entregado en ${evento.agencia}. Gracias por confiar en nosotros.`,
      };
  }
}

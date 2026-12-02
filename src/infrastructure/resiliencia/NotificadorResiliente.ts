import type { Notificador } from '../../application/ports';
import { enSpan } from '../observabilidad/trazas';
import { describir, type RegistroAdvertencia } from './ConsultaDniResiliente';
import {
  crearPoliticaResiliente,
  type EstadoCircuito,
  type OpcionesResiliencia,
  type PoliticaResiliente,
} from './Resiliencia';

export interface SmsPendiente {
  celular: string;
  mensaje: string;
}

/**
 * Decorator para el envío de SMS. Nunca lanza error: si el proveedor falla tras los
 * reintentos, el SMS queda en una lista de pendientes (fallback) y el registro del
 * envío no se pierde. En el Sprint 3 esta lista se reemplaza por una cola en RabbitMQ.
 */
export class NotificadorResiliente implements Notificador {
  private readonly resiliencia: PoliticaResiliente;
  private readonly _pendientes: SmsPendiente[] = [];

  constructor(
    private readonly interno: Notificador,
    opciones: OpcionesResiliencia,
    private readonly advertir: RegistroAdvertencia = (m) => console.warn(m),
  ) {
    this.resiliencia = crearPoliticaResiliente(opciones);
  }

  enviarSms(celular: string, mensaje: string): Promise<void> {
    return enSpan('servicio-sms.enviar', async (span) => {
      try {
        await this.resiliencia.politica.execute(() => this.interno.enviarSms(celular, mensaje));
        span.setAttribute('rutapack.sms.resultado', 'ENVIADO');
      } catch (error) {
        this._pendientes.push({ celular, mensaje });
        this.advertir(`[SMS] No enviado, queda pendiente (circuito ${this.estadoCircuito()}): ${describir(error)}`);
        span.setAttributes({ 'rutapack.sms.resultado': 'PENDIENTE', 'rutapack.circuito': this.estadoCircuito() });
      }
    });
  }

  get pendientes(): readonly SmsPendiente[] {
    return [...this._pendientes];
  }

  estadoCircuito(): EstadoCircuito {
    return this.resiliencia.estado();
  }
}

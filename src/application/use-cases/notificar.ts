import type { Notificador } from '../ports';

/**
 * Envía la notificación sin esperarla: el SMS es secundario y no debe demorar ni
 * hacer fallar la operación principal (registrar, mover). Los reintentos y el
 * manejo de fallas viven en el adaptador resiliente de infraestructura.
 */
export function notificarSinBloquear(notificador: Notificador, celular: string, mensaje: string): void {
  notificador.enviarSms(celular, mensaje).catch(() => {
    // Intencionalmente vacío: una falla de SMS nunca revierte la operación de negocio.
  });
}

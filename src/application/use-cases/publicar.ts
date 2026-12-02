import { randomUUID } from 'node:crypto';
import type { EventoEnvio } from '../eventos';
import type { PublicadorEventos } from '../ports';

/** Datos comunes de todo evento: id único (idempotencia) y momento del hecho. */
export function datosDeEvento(codigo: string, fechaHora: Date): { id: string; ocurridoEn: string; codigo: string } {
  return { id: randomUUID(), ocurridoEn: fechaHora.toISOString(), codigo };
}

/**
 * Publica sin esperar: la notificación es secundaria y no debe demorar ni hacer
 * fallar la operación principal, que ya quedó guardada. El adaptador registra
 * en el log cualquier falla de publicación.
 */
export function publicarSinBloquear(publicador: PublicadorEventos, evento: EventoEnvio): void {
  publicador.publicar(evento).catch(() => {
    // Intencionalmente vacío: una falla de mensajería nunca revierte la operación de negocio.
  });
}

/**
 * Eventos de integración: avisan a otros procesos (por ejemplo, el de notificaciones)
 * que algo pasó con un envío. Son datos planos serializables a JSON.
 *
 * Solo llevan lo necesario para reaccionar: nunca la clave de recojo ni DNI.
 * El celular viaja porque el consumidor de SMS lo necesita; la cola es interna.
 */
interface EventoBase {
  /** Identificador único: permite descartar entregas duplicadas (idempotencia). */
  id: string;
  /** Fecha y hora del hecho, en ISO 8601 (UTC). */
  ocurridoEn: string;
  codigo: string;
}

export interface EnvioRegistrado extends EventoBase {
  tipo: 'EnvioRegistrado';
  agenciaOrigen: string;
  agenciaDestino: string;
  celularDestinatario: string;
}

export interface EnvioDisponible extends EventoBase {
  tipo: 'EnvioDisponible';
  agencia: string;
  celularDestinatario: string;
}

export interface EnvioEnReparto extends EventoBase {
  tipo: 'EnvioEnReparto';
  celularDestinatario: string;
}

export interface EnvioEntregado extends EventoBase {
  tipo: 'EnvioEntregado';
  agencia: string;
  celularRemitente: string;
}

export type EventoEnvio = EnvioRegistrado | EnvioDisponible | EnvioEnReparto | EnvioEntregado;

export type TipoEvento = EventoEnvio['tipo'];

export const TIPOS_EVENTO: readonly TipoEvento[] = ['EnvioRegistrado', 'EnvioDisponible', 'EnvioEnReparto', 'EnvioEntregado'];

/** Valida un mensaje recibido de la cola: lo que llega de afuera no se asume correcto. */
export function esEventoEnvio(valor: unknown): valor is EventoEnvio {
  if (typeof valor !== 'object' || valor === null) return false;
  const e = valor as Record<string, unknown>;
  return (
    typeof e['tipo'] === 'string' &&
    (TIPOS_EVENTO as readonly string[]).includes(e['tipo']) &&
    typeof e['id'] === 'string' &&
    typeof e['codigo'] === 'string' &&
    typeof e['ocurridoEn'] === 'string'
  );
}

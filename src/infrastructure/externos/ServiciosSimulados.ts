/**
 * Adaptadores simulados de servicios externos. Permiten demostrar la resiliencia
 * provocando fallas y lentitud a voluntad (variables FALLA_DNI_PORCENTAJE, etc.).
 * Para producción se reemplazan por clientes HTTP reales (p. ej. una API de consulta
 * de DNI y un proveedor de SMS) que implementen los mismos puertos.
 */
import type { ConsultaDni, Notificador, ResultadoConsultaDni } from '../../application/ports';
import { enmascararCelular } from '../observabilidad/logger';

export interface OpcionesSimulacion {
  /** Probabilidad de falla entre 0 y 1. */
  probabilidadFalla: number;
  /** Demora artificial de cada llamada. */
  latenciaMs: number;
  /** Generador aleatorio inyectable para pruebas deterministas. */
  aleatorio?: () => number;
}

export class ServicioExternoError extends Error {
  constructor(servicio: string) {
    super(`${servicio} respondió con error 503`);
    this.name = 'ServicioExternoError';
  }
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

abstract class ServicioSimulado {
  constructor(protected readonly opciones: OpcionesSimulacion) {}

  protected async simularLlamada(servicio: string): Promise<void> {
    if (this.opciones.latenciaMs > 0) await esperar(this.opciones.latenciaMs);
    const aleatorio = this.opciones.aleatorio ?? Math.random;
    if (aleatorio() < this.opciones.probabilidadFalla) throw new ServicioExternoError(servicio);
  }
}

/** Padrón de ejemplo con las personas usadas en la demo y las pruebas. */
const PADRON: Readonly<Record<string, string>> = {
  '45678912': 'Ana Quispe Huamán',
  '71234567': 'Luis Pérez Rojas',
  '40404040': 'Rosa Pérez Rojas',
};

export class ConsultaDniSimulada extends ServicioSimulado implements ConsultaDni {
  async consultar(dni: string): Promise<ResultadoConsultaDni> {
    await this.simularLlamada('Servicio de DNI');
    const nombre = PADRON[dni];
    return nombre ? { estado: 'ENCONTRADO', nombre } : { estado: 'NO_ENCONTRADO' };
  }
}

export class NotificadorSimulado extends ServicioSimulado implements Notificador {
  constructor(
    opciones: OpcionesSimulacion,
    private readonly mostrar: (texto: string) => void = (texto) => console.log(texto),
  ) {
    super(opciones);
  }

  async enviarSms(celular: string, mensaje: string): Promise<void> {
    await this.simularLlamada('Proveedor de SMS');
    // Se sanea la línea completa: el celular y el mensaje vienen del evento.
    this.mostrar(sinCaracteresDeControl(`[SMS → ${enmascararCelular(celular)}] ${mensaje}`));
  }
}

/**
 * El celular y el mensaje vienen de un evento que puede llegar por la cola de mensajes:
 * se reemplazan los saltos de línea y demás caracteres de control para que nadie pueda
 * inyectar líneas falsas en el registro (CWE-117).
 */
function sinCaracteresDeControl(texto: string): string {
  // Primero se eliminan los saltos de línea con la forma que reconoce CodeQL;
  // luego, cualquier otro carácter de control (tabulaciones, secuencias de color...).
  return texto.replace(/\n|\r/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ');
}

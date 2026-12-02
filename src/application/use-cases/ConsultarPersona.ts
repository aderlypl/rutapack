import { Dni } from '../../domain/value-objects/Dni';
import type { ConsultaDni } from '../ports';

export type ConsultarPersonaResultado =
  | { dni: string; encontrado: true; nombre: string }
  | { dni: string; encontrado: false; servicioDisponible: boolean; mensaje: string };

/** Autocompleta el nombre del remitente/destinatario a partir del DNI. */
export class ConsultarPersona {
  constructor(private readonly consultaDni: ConsultaDni) {}

  async ejecutar(dniTexto: string): Promise<ConsultarPersonaResultado> {
    const dni = Dni.crear(dniTexto).valor;
    const resultado = await this.consultaDni.consultar(dni);

    switch (resultado.estado) {
      case 'ENCONTRADO':
        return { dni, encontrado: true, nombre: resultado.nombre };
      case 'NO_ENCONTRADO':
        return { dni, encontrado: false, servicioDisponible: true, mensaje: 'El DNI no figura en el padrón' };
      case 'NO_DISPONIBLE':
        return {
          dni,
          encontrado: false,
          servicioDisponible: false,
          mensaje: 'Servicio de identidad no disponible: ingrese el nombre manualmente',
        };
    }
  }
}

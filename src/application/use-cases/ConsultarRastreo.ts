import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import { NotFoundError } from '../errors';
import type { EnvioRepository } from '../ports';

export interface RastreoPublico {
  codigo: string;
  estado: string;
  origen: string;
  destino: string;
  /** Solo iniciales: la consulta es pública y no debe exponer datos personales. */
  destinatario: string;
  fechaEstimadaLlegada: string;
  eventos: { estado: string; agencia: string; fechaHora: string; observacion?: string }[];
}

/** Consulta pública (sin login): no expone DNI, celular, clave ni responsables. */
export class ConsultarRastreo {
  constructor(private readonly envios: EnvioRepository) {}

  async ejecutar(codigo: string): Promise<RastreoPublico> {
    const envio = await this.envios.buscarPorCodigo(CodigoRastreo.desde(codigo));
    if (!envio) throw new NotFoundError('ENVIO_NO_ENCONTRADO', `No existe el envío ${codigo}`);

    return {
      codigo: envio.codigo.valor,
      estado: envio.estado,
      origen: envio.agenciaOrigen,
      destino: envio.agenciaDestino,
      destinatario: iniciales(envio.destinatario.nombre),
      fechaEstimadaLlegada: envio.fechaEstimadaLlegada.toISOString(),
      eventos: envio.historial.map((e) => ({
        estado: e.estado,
        agencia: e.agencia,
        fechaHora: e.fechaHora.toISOString(),
        observacion: e.observacion,
      })),
    };
  }
}

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .map((parte) => `${parte[0]!.toUpperCase()}.`)
    .join(' ');
}

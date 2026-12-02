import type { Envio } from '../../domain/envio/Envio';
import { EstadoEnvio } from '../../domain/envio/EstadoEnvio';
import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import { NotFoundError } from '../errors';
import type { EventoEnvio } from '../eventos';
import type { EnvioRepository, PublicadorEventos, Reloj } from '../ports';
import { datosDeEvento, publicarSinBloquear } from './publicar';

export interface RegistrarMovimientoComando {
  codigo: string;
  estado: EstadoEnvio;
  agencia: string;
  responsable: string;
  observacion?: string;
}

/** Escaneo del operador: salida de almacén, en tránsito, llegada, disponible, en reparto. */
export class RegistrarMovimiento {
  constructor(
    private readonly envios: EnvioRepository,
    private readonly reloj: Reloj,
    private readonly eventos: PublicadorEventos,
  ) {}

  async ejecutar(cmd: RegistrarMovimientoComando): Promise<{ codigo: string; estado: string; fechaHora: string }> {
    const envio = await this.envios.buscarPorCodigo(CodigoRastreo.desde(cmd.codigo));
    if (!envio) throw new NotFoundError('ENVIO_NO_ENCONTRADO', `No existe el envío ${cmd.codigo}`);

    const fechaHora = this.reloj.ahora();
    envio.registrarMovimiento({
      estado: cmd.estado,
      agencia: cmd.agencia,
      fechaHora,
      responsable: cmd.responsable,
      observacion: cmd.observacion,
    });
    await this.envios.guardar(envio);

    const evento = eventoParaDestinatario(envio, cmd.agencia, fechaHora);
    if (evento) publicarSinBloquear(this.eventos, evento);

    return { codigo: envio.codigo.valor, estado: envio.estado, fechaHora: fechaHora.toISOString() };
  }
}

/** Solo se publican los momentos en que el destinatario debe actuar. */
function eventoParaDestinatario(envio: Envio, agencia: string, fechaHora: Date): EventoEnvio | null {
  const base = { ...datosDeEvento(envio.codigo.valor, fechaHora), celularDestinatario: envio.destinatario.celular };
  switch (envio.estado) {
    case EstadoEnvio.DISPONIBLE_PARA_RECOJO:
      return { tipo: 'EnvioDisponible', ...base, agencia };
    case EstadoEnvio.EN_REPARTO:
      return { tipo: 'EnvioEnReparto', ...base };
    default:
      return null;
  }
}

import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import { Dinero } from '../../domain/value-objects/Dinero';
import { NotFoundError } from '../errors';
import type { EnvioRepository, PublicadorEventos, Reloj } from '../ports';
import { datosDeEvento, publicarSinBloquear } from './publicar';

export interface EntregarEnvioComando {
  codigo: string;
  dni: string;
  nombre: string;
  clave: string;
  agente: string;
  montoCobradoSoles?: number;
}

export interface EntregarEnvioResultado {
  codigo: string;
  recibidoPor: string;
  esDestinatario: boolean;
  fechaHoraEntrega: string;
  montoCobrado: number;
}

export class EntregarEnvio {
  constructor(
    private readonly envios: EnvioRepository,
    private readonly reloj: Reloj,
    private readonly eventos: PublicadorEventos,
  ) {}

  async ejecutar(cmd: EntregarEnvioComando): Promise<EntregarEnvioResultado> {
    const envio = await this.envios.buscarPorCodigo(CodigoRastreo.desde(cmd.codigo));
    if (!envio) throw new NotFoundError('ENVIO_NO_ENCONTRADO', `No existe el envío ${cmd.codigo}`);

    envio.entregar({
      dni: cmd.dni,
      nombre: cmd.nombre,
      clave: cmd.clave,
      agente: cmd.agente,
      fechaHora: this.reloj.ahora(),
      montoCobrado: Dinero.deSoles(cmd.montoCobradoSoles ?? 0),
    });
    await this.envios.guardar(envio);

    const entrega = envio.entrega!;
    publicarSinBloquear(this.eventos, {
      tipo: 'EnvioEntregado',
      ...datosDeEvento(envio.codigo.valor, entrega.fechaHora),
      agencia: envio.agenciaDestino,
      celularRemitente: envio.remitente.celular,
    });
    return {
      codigo: envio.codigo.valor,
      recibidoPor: entrega.recibidoPorNombre,
      esDestinatario: entrega.esDestinatario,
      fechaHoraEntrega: entrega.fechaHora.toISOString(),
      montoCobrado: entrega.montoCobrado.soles,
    };
  }
}

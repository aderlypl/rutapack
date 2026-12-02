import { EstadoEnvio } from '../../domain/envio/EstadoEnvio';
import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import { NotFoundError } from '../errors';
import type { EnvioRepository, Notificador, Reloj } from '../ports';
import { notificarSinBloquear } from './notificar';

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
    private readonly notificador: Notificador,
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

    const aviso = mensajeParaDestinatario(cmd.estado, envio.codigo.valor, cmd.agencia);
    if (aviso) notificarSinBloquear(this.notificador, envio.destinatario.celular, aviso);

    return { codigo: envio.codigo.valor, estado: envio.estado, fechaHora: fechaHora.toISOString() };
  }
}

/** Solo se avisa en los momentos en que el destinatario debe actuar. */
function mensajeParaDestinatario(estado: EstadoEnvio, codigo: string, agencia: string): string | null {
  switch (estado) {
    case EstadoEnvio.DISPONIBLE_PARA_RECOJO:
      return `RutaPack: su envío ${codigo} ya está disponible en la agencia ${agencia}. Recuerde llevar su DNI y la clave.`;
    case EstadoEnvio.EN_REPARTO:
      return `RutaPack: su envío ${codigo} salió a reparto y llegará hoy a su domicilio.`;
    default:
      return null;
  }
}

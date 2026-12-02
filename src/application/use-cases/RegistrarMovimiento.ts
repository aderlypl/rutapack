import type { EstadoEnvio } from '../../domain/envio/EstadoEnvio';
import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import { NotFoundError } from '../errors';
import type { EnvioRepository, Reloj } from '../ports';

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

    return { codigo: envio.codigo.valor, estado: envio.estado, fechaHora: fechaHora.toISOString() };
  }
}

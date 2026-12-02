import { Envio, type FormaPago, type Modalidad } from '../../domain/envio/Envio';
import { crearEstrategiaTarifa, type TipoServicio } from '../../domain/tarifa/EstrategiaTarifa';
import { Contacto, type ContactoProps } from '../../domain/value-objects/Contacto';
import { Dni } from '../../domain/value-objects/Dni';
import { Paquete, type PaqueteProps } from '../../domain/value-objects/Paquete';
import { NotFoundError } from '../errors';
import type {
  EnvioRepository,
  GeneradorClaveRecojo,
  GeneradorCodigoRastreo,
  PublicadorEventos,
  Reloj,
  TarifarioRepository,
} from '../ports';
import { datosDeEvento, publicarSinBloquear } from './publicar';

export interface RegistrarEnvioComando {
  remitente: ContactoProps;
  destinatario: ContactoProps;
  autorizado?: { dni: string; nombre: string };
  agenciaOrigen: string;
  agenciaDestino: string;
  paquete: PaqueteProps;
  servicio: TipoServicio;
  modalidad: Modalidad;
  direccionEntrega?: string;
  formaPago: FormaPago;
  responsable: string;
}

export interface RegistrarEnvioResultado {
  codigo: string;
  /** Se muestra una sola vez al remitente para que la comparta con quien recoge. */
  claveRecojo: string;
  tarifa: number;
  pesoFacturableKg: number;
  estado: string;
  fechaHoraRegistro: string;
  fechaEstimadaLlegada: string;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export class RegistrarEnvio {
  constructor(
    private readonly envios: EnvioRepository,
    private readonly tarifario: TarifarioRepository,
    private readonly codigos: GeneradorCodigoRastreo,
    private readonly claves: GeneradorClaveRecojo,
    private readonly reloj: Reloj,
    private readonly eventos: PublicadorEventos,
  ) {}

  async ejecutar(cmd: RegistrarEnvioComando): Promise<RegistrarEnvioResultado> {
    const ruta = await this.tarifario.buscarRuta(cmd.agenciaOrigen, cmd.agenciaDestino);
    if (!ruta) {
      throw new NotFoundError('RUTA_NO_DISPONIBLE', `No hay servicio de ${cmd.agenciaOrigen} a ${cmd.agenciaDestino}`);
    }

    const paquete = Paquete.crear(cmd.paquete);
    const estrategia = crearEstrategiaTarifa(cmd.servicio);
    const ahora = this.reloj.ahora();
    const fechaEstimadaLlegada = new Date(ahora.getTime() + estrategia.diasEstimados(ruta) * MS_POR_DIA);
    const clave = this.claves.generar();

    const envio = Envio.registrar({
      codigo: await this.codigos.generar(cmd.agenciaOrigen, ahora),
      clave,
      remitente: Contacto.crear(cmd.remitente),
      destinatario: Contacto.crear(cmd.destinatario),
      autorizado: cmd.autorizado
        ? { dni: Dni.crear(cmd.autorizado.dni), nombre: cmd.autorizado.nombre.trim() }
        : undefined,
      agenciaOrigen: cmd.agenciaOrigen,
      agenciaDestino: cmd.agenciaDestino,
      paquete,
      servicio: cmd.servicio,
      modalidad: cmd.modalidad,
      direccionEntrega: cmd.direccionEntrega,
      formaPago: cmd.formaPago,
      tarifa: estrategia.calcular(paquete, ruta),
      fechaHoraRegistro: ahora,
      fechaEstimadaLlegada,
      responsable: cmd.responsable,
    });

    await this.envios.guardar(envio);
    publicarSinBloquear(this.eventos, {
      tipo: 'EnvioRegistrado',
      ...datosDeEvento(envio.codigo.valor, ahora),
      agenciaOrigen: envio.agenciaOrigen,
      agenciaDestino: envio.agenciaDestino,
      celularDestinatario: envio.destinatario.celular,
    });

    return {
      codigo: envio.codigo.valor,
      claveRecojo: clave.revelar(),
      tarifa: envio.tarifa.soles,
      pesoFacturableKg: paquete.pesoFacturableKg,
      estado: envio.estado,
      fechaHoraRegistro: envio.fechaHoraRegistro.toISOString(),
      fechaEstimadaLlegada: envio.fechaEstimadaLlegada.toISOString(),
    };
  }
}

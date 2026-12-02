import { DomainError } from '../errors/DomainError';
import type { TipoServicio } from '../tarifa/EstrategiaTarifa';
import type { ClaveRecojo } from '../value-objects/ClaveRecojo';
import type { CodigoRastreo } from '../value-objects/CodigoRastreo';
import type { Contacto, PersonaAutorizada } from '../value-objects/Contacto';
import { Dinero } from '../value-objects/Dinero';
import { Dni } from '../value-objects/Dni';
import type { Paquete } from '../value-objects/Paquete';
import { EstadoEnvio, puedeTransicionar } from './EstadoEnvio';
import type { EventoRastreo } from './EventoRastreo';

export type Modalidad = 'RECOJO_EN_AGENCIA' | 'ENTREGA_A_DOMICILIO';
export type FormaPago = 'PAGADO' | 'CONTRA_ENTREGA';

export interface RegistrarEnvioProps {
  codigo: CodigoRastreo;
  clave: ClaveRecojo;
  remitente: Contacto;
  destinatario: Contacto;
  autorizado?: PersonaAutorizada;
  agenciaOrigen: string;
  agenciaDestino: string;
  paquete: Paquete;
  servicio: TipoServicio;
  modalidad: Modalidad;
  direccionEntrega?: string;
  formaPago: FormaPago;
  tarifa: Dinero;
  fechaHoraRegistro: Date;
  fechaEstimadaLlegada: Date;
  responsable: string;
}

export interface MovimientoProps {
  estado: EstadoEnvio;
  agencia: string;
  fechaHora: Date;
  responsable: string;
  observacion?: string;
}

export interface EntregaProps {
  dni: string;
  nombre: string;
  clave: string;
  fechaHora: Date;
  agente: string;
  montoCobrado?: Dinero;
}

export interface RegistroEntrega {
  readonly recibidoPorDni: string;
  readonly recibidoPorNombre: string;
  readonly esDestinatario: boolean;
  readonly fechaHora: Date;
  readonly agente: string;
  readonly montoCobrado: Dinero;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const CODIGO_AGENCIA = /^[A-Z]{3}$/;

/** Agregado raíz: toda modificación del envío y su rastreo pasa por aquí. */
export class Envio {
  static readonly DIAS_GRATIS_ALMACEN = 7;
  static readonly DIAS_PARA_DEVOLUCION = 30;
  static readonly COSTO_ALMACEN_POR_DIA = Dinero.deSoles(2);

  private _estado: EstadoEnvio;
  private readonly _historial: EventoRastreo[] = [];
  private _entrega: RegistroEntrega | undefined;

  private constructor(private readonly props: RegistrarEnvioProps) {
    this._estado = EstadoEnvio.REGISTRADO;
    this._historial.push(
      Object.freeze({
        estado: EstadoEnvio.REGISTRADO,
        agencia: props.agenciaOrigen,
        fechaHora: props.fechaHoraRegistro,
        responsable: props.responsable,
        observacion: 'Envío registrado en counter',
      }),
    );
  }

  static registrar(props: RegistrarEnvioProps): Envio {
    for (const agencia of [props.agenciaOrigen, props.agenciaDestino]) {
      if (!CODIGO_AGENCIA.test(agencia)) {
        throw new DomainError('AGENCIA_INVALIDA', `Código de agencia inválido: "${agencia}"`);
      }
    }
    if (props.agenciaOrigen === props.agenciaDestino) {
      throw new DomainError('RUTA_INVALIDA', 'La agencia de origen y destino no pueden ser la misma');
    }
    if (props.remitente.dni.equals(props.destinatario.dni)) {
      throw new DomainError('MISMA_PERSONA', 'El remitente y el destinatario no pueden ser la misma persona');
    }
    if (props.modalidad === 'ENTREGA_A_DOMICILIO' && !props.direccionEntrega?.trim()) {
      throw new DomainError('DIRECCION_REQUERIDA', 'La entrega a domicilio requiere una dirección');
    }
    if (props.fechaEstimadaLlegada < props.fechaHoraRegistro) {
      throw new DomainError('FECHA_ESTIMADA_INVALIDA', 'La fecha estimada no puede ser anterior al registro');
    }
    return new Envio(props);
  }

  // ---------- Lectura ----------

  get codigo(): CodigoRastreo { return this.props.codigo; }
  get estado(): EstadoEnvio { return this._estado; }
  get remitente(): Contacto { return this.props.remitente; }
  get destinatario(): Contacto { return this.props.destinatario; }
  get agenciaOrigen(): string { return this.props.agenciaOrigen; }
  get agenciaDestino(): string { return this.props.agenciaDestino; }
  get paquete(): Paquete { return this.props.paquete; }
  get servicio(): TipoServicio { return this.props.servicio; }
  get modalidad(): Modalidad { return this.props.modalidad; }
  get formaPago(): FormaPago { return this.props.formaPago; }
  get tarifa(): Dinero { return this.props.tarifa; }
  get fechaHoraRegistro(): Date { return this.props.fechaHoraRegistro; }
  get fechaEstimadaLlegada(): Date { return this.props.fechaEstimadaLlegada; }
  get entrega(): RegistroEntrega | undefined { return this._entrega; }
  get historial(): readonly EventoRastreo[] { return [...this._historial]; }

  // ---------- Comportamiento ----------

  /** Movimientos logísticos: almacén, tránsito, llegada, disponible, en reparto. */
  registrarMovimiento(mov: MovimientoProps): void {
    if (mov.estado === EstadoEnvio.ENTREGADO || mov.estado === EstadoEnvio.DEVUELTO) {
      throw new DomainError(
        'OPERACION_NO_PERMITIDA',
        `Para pasar a ${mov.estado} use la operación de entrega o devolución`,
      );
    }
    if (mov.estado === EstadoEnvio.DISPONIBLE_PARA_RECOJO && this.modalidad !== 'RECOJO_EN_AGENCIA') {
      throw new DomainError('MODALIDAD_INCORRECTA', 'Este envío es para entrega a domicilio');
    }
    if (mov.estado === EstadoEnvio.EN_REPARTO && this.modalidad !== 'ENTREGA_A_DOMICILIO') {
      throw new DomainError('MODALIDAD_INCORRECTA', 'Este envío es para recojo en agencia');
    }
    this.agregarEvento(mov);
  }

  /** Recojo en agencia o entrega a domicilio. Valida identidad, clave y cobro. */
  entregar(datos: EntregaProps): void {
    const dni = Dni.crear(datos.dni);
    const esDestinatario = this.destinatario.dni.equals(dni);
    const esAutorizado = this.props.autorizado?.dni.equals(dni) ?? false;

    if (!puedeTransicionar(this._estado, EstadoEnvio.ENTREGADO)) {
      throw new DomainError('NO_DISPONIBLE', `El envío no se puede entregar en estado ${this._estado}`);
    }
    if (!esDestinatario && !esAutorizado) {
      throw new DomainError('PERSONA_NO_AUTORIZADA', 'Solo el destinatario o la persona autorizada pueden recoger');
    }
    if (!this.props.clave.coincide(datos.clave)) {
      throw new DomainError('CLAVE_INCORRECTA', 'La clave de recojo no coincide');
    }
    const montoCobrado = datos.montoCobrado ?? Dinero.cero();
    const requerido = this.montoPorCobrar(datos.fechaHora);
    if (montoCobrado.esMenorQue(requerido)) {
      throw new DomainError('PAGO_INCOMPLETO', `Debe cobrarse ${requerido.toString()} antes de entregar`);
    }

    this.agregarEvento({
      estado: EstadoEnvio.ENTREGADO,
      agencia: this.agenciaDestino,
      fechaHora: datos.fechaHora,
      responsable: datos.agente,
      observacion: `Entregado a ${datos.nombre.trim()}${esDestinatario ? '' : ' (persona autorizada)'}`,
    });
    this._entrega = Object.freeze({
      recibidoPorDni: dni.valor,
      recibidoPorNombre: datos.nombre.trim(),
      esDestinatario,
      fechaHora: datos.fechaHora,
      agente: datos.agente,
      montoCobrado,
    });
  }

  /** Devuelve el envío al remitente si nadie lo recogió dentro del plazo. */
  devolver(fechaHora: Date, responsable: string): void {
    const dias = this.diasDisponible(fechaHora);
    if (dias < Envio.DIAS_PARA_DEVOLUCION) {
      throw new DomainError(
        'PLAZO_NO_VENCIDO',
        `Solo se devuelve tras ${Envio.DIAS_PARA_DEVOLUCION} días disponible (lleva ${dias})`,
      );
    }
    this.agregarEvento({
      estado: EstadoEnvio.DEVUELTO,
      agencia: this.agenciaDestino,
      fechaHora,
      responsable,
      observacion: 'Plazo de recojo vencido: se devuelve al remitente',
    });
  }

  /** Lo que hay que cobrar al entregar: flete (si es contra entrega) + almacenaje. */
  montoPorCobrar(fechaHora: Date): Dinero {
    const flete = this.formaPago === 'CONTRA_ENTREGA' ? this.tarifa : Dinero.cero();
    return flete.sumar(this.calcularAlmacenaje(fechaHora));
  }

  /** S/ 2 por cada día pasado los 7 días gratis en agencia. */
  calcularAlmacenaje(fechaHora: Date): Dinero {
    const diasExtra = Math.max(0, this.diasDisponible(fechaHora) - Envio.DIAS_GRATIS_ALMACEN);
    return Envio.COSTO_ALMACEN_POR_DIA.multiplicar(diasExtra);
  }

  // ---------- Internos ----------

  private diasDisponible(fechaHora: Date): number {
    const disponible = this._historial.find((e) => e.estado === EstadoEnvio.DISPONIBLE_PARA_RECOJO);
    if (!disponible) return 0;
    return Math.floor((fechaHora.getTime() - disponible.fechaHora.getTime()) / MS_POR_DIA);
  }

  private agregarEvento(evento: MovimientoProps): void {
    if (!puedeTransicionar(this._estado, evento.estado)) {
      throw new DomainError('TRANSICION_INVALIDA', `No se puede pasar de ${this._estado} a ${evento.estado}`);
    }
    const ultimo = this._historial[this._historial.length - 1];
    if (ultimo && evento.fechaHora < ultimo.fechaHora) {
      throw new DomainError('FECHA_ANTERIOR', 'El evento no puede ser anterior al último registrado');
    }
    if (!CODIGO_AGENCIA.test(evento.agencia)) {
      throw new DomainError('AGENCIA_INVALIDA', `Código de agencia inválido: "${evento.agencia}"`);
    }
    this._historial.push(Object.freeze({ ...evento }));
    this._estado = evento.estado;
  }
}

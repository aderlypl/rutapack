import type { EventoEnvio } from '../../src/application/eventos';
import type { Notificador, PublicadorEventos, Reloj } from '../../src/application/ports';
import { Envio, type RegistrarEnvioProps } from '../../src/domain/envio/Envio';
import { EstadoEnvio } from '../../src/domain/envio/EstadoEnvio';
import { ClaveRecojo } from '../../src/domain/value-objects/ClaveRecojo';
import { CodigoRastreo } from '../../src/domain/value-objects/CodigoRastreo';
import { Contacto } from '../../src/domain/value-objects/Contacto';
import { Dinero } from '../../src/domain/value-objects/Dinero';
import { Dni } from '../../src/domain/value-objects/Dni';
import { Paquete } from '../../src/domain/value-objects/Paquete';

export const INICIO = new Date('2026-10-01T09:00:00-05:00');
export const CLAVE = '4821';
export const DNI_DESTINATARIO = '71234567';
export const DNI_AUTORIZADO = '40404040';

export function horasDespues(base: Date, horas: number): Date {
  return new Date(base.getTime() + horas * 60 * 60 * 1000);
}

export function diasDespues(base: Date, dias: number): Date {
  return horasDespues(base, dias * 24);
}

export function crearEnvio(overrides: Partial<RegistrarEnvioProps> = {}): Envio {
  return Envio.registrar({
    codigo: CodigoRastreo.desde('AYA-2026-000001'),
    clave: ClaveRecojo.crear(CLAVE),
    remitente: Contacto.crear({ dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' }),
    destinatario: Contacto.crear({ dni: DNI_DESTINATARIO, nombre: 'Luis Pérez Rojas', celular: '987654321' }),
    autorizado: { dni: Dni.crear(DNI_AUTORIZADO), nombre: 'Rosa Pérez' },
    agenciaOrigen: 'AYA',
    agenciaDestino: 'LIM',
    paquete: Paquete.crear({ tipo: 'PAQUETE', pesoKg: 2, dimensiones: { largo: 20, ancho: 20, alto: 10 }, descripcion: 'Ropa' }),
    servicio: 'ESTANDAR',
    modalidad: 'RECOJO_EN_AGENCIA',
    formaPago: 'PAGADO',
    tarifa: Dinero.deSoles(16),
    fechaHoraRegistro: INICIO,
    fechaEstimadaLlegada: diasDespues(INICIO, 2),
    responsable: 'counter.aya01',
    ...overrides,
  });
}

/** Lleva un envío de recojo en agencia hasta DISPONIBLE_PARA_RECOJO. Devuelve la fecha en que quedó disponible. */
export function llevarHastaDisponible(envio: Envio): Date {
  const pasos = [
    [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
    [EstadoEnvio.EN_TRANSITO, 'AYA'],
    [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
    [EstadoEnvio.DISPONIBLE_PARA_RECOJO, 'LIM'],
  ] as const;
  let fecha = INICIO;
  for (const [estado, agencia] of pasos) {
    fecha = horasDespues(fecha, 6);
    envio.registrarMovimiento({ estado, agencia, fechaHora: fecha, responsable: 'operador' });
  }
  return fecha;
}

/** Doble de prueba (spy): guarda los SMS en vez de enviarlos. */
export class NotificadorEspia implements Notificador {
  readonly enviados: { celular: string; mensaje: string }[] = [];

  async enviarSms(celular: string, mensaje: string): Promise<void> {
    this.enviados.push({ celular, mensaje });
  }
}

/** Doble de prueba (stub): el proveedor de SMS siempre falla. */
export class NotificadorCaido implements Notificador {
  async enviarSms(): Promise<void> {
    throw new Error('Proveedor de SMS caído');
  }
}

/** Doble de prueba (spy): guarda los eventos en vez de enviarlos a RabbitMQ. */
export class PublicadorEspia implements PublicadorEventos {
  readonly publicados: EventoEnvio[] = [];

  async publicar(evento: EventoEnvio): Promise<void> {
    this.publicados.push(evento);
  }
}

/** Doble de prueba (stub): la mensajería está caída. */
export class PublicadorCaido implements PublicadorEventos {
  async publicar(): Promise<void> {
    throw new Error('RabbitMQ no disponible');
  }
}

export class RelojFalso implements Reloj {
  constructor(private actual: Date = INICIO) {}

  ahora(): Date {
    return this.actual;
  }

  avanzarHoras(horas: number): void {
    this.actual = horasDespues(this.actual, horas);
  }
}

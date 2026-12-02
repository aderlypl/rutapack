import type { Pool, PoolClient } from 'pg';
import { ConflictoError } from '../../application/errors';
import type { EnvioRepository } from '../../application/ports';
import { Envio, type FormaPago, type InstantaneaEnvio, type Modalidad } from '../../domain/envio/Envio';
import type { EstadoEnvio } from '../../domain/envio/EstadoEnvio';
import type { EventoRastreo } from '../../domain/envio/EventoRastreo';
import type { TipoServicio } from '../../domain/tarifa/EstrategiaTarifa';
import type { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';
import type { TipoPaquete } from '../../domain/value-objects/Paquete';
import { enSpan } from '../observabilidad/trazas';

interface FilaEnvio {
  codigo: string;
  clave_recojo: string;
  remitente_dni: string;
  remitente_nombre: string;
  remitente_celular: string;
  destinatario_dni: string;
  destinatario_nombre: string;
  destinatario_celular: string;
  autorizado_dni: string | null;
  autorizado_nombre: string | null;
  agencia_origen: string;
  agencia_destino: string;
  paquete_tipo: TipoPaquete;
  peso_kg: string; // numeric llega como texto para no perder precisión
  largo_cm: string;
  ancho_cm: string;
  alto_cm: string;
  descripcion: string;
  servicio: TipoServicio;
  modalidad: Modalidad;
  direccion_entrega: string | null;
  forma_pago: FormaPago;
  tarifa_centimos: number;
  fecha_registro: Date;
  fecha_estimada: Date;
  responsable: string;
  entrega_dni: string | null;
  entrega_nombre: string | null;
  entrega_es_destinatario: boolean | null;
  entrega_fecha: Date | null;
  entrega_agente: string | null;
  entrega_monto_centimos: number | null;
}

interface FilaEvento {
  estado: EstadoEnvio;
  agencia: string;
  fecha_hora: Date;
  responsable: string;
  observacion: string | null;
}

/** Código de PostgreSQL para violación de clave única. */
const VIOLACION_UNICA = '23505';

/**
 * Repositorio de envíos en PostgreSQL (patrón Repository / adaptador de salida).
 *
 * Concurrencia optimista: recuerda cuántos eventos tenía cada envío al leerlo y solo
 * inserta los nuevos a partir de esa posición. Si otro usuario ya escribió esa posición,
 * la clave primaria (codigo, orden) lo rechaza y se responde 409 en lugar de perder datos.
 */
export class EnvioRepositoryPostgres implements EnvioRepository {
  private readonly eventosLeidos = new WeakMap<Envio, number>();

  constructor(private readonly pool: Pool) {}

  guardar(envio: Envio): Promise<void> {
    return enSpan('postgres.guardar-envio', async (span) => {
      span.setAttribute('db.system.name', 'postgresql');
      const datos = envio.instantanea();
      const yaGuardados = this.eventosLeidos.get(envio) ?? 0;

      await this.enTransaccion(async (cliente) => {
        if (yaGuardados === 0) {
          await insertarEnvio(cliente, datos);
        } else {
          await actualizarEnvio(cliente, datos);
        }
        for (let orden = yaGuardados; orden < datos.historial.length; orden++) {
          const evento = datos.historial[orden];
          if (evento) await insertarEvento(cliente, datos.codigo, orden, evento);
        }
      });
      this.eventosLeidos.set(envio, datos.historial.length);
    });
  }

  buscarPorCodigo(codigo: CodigoRastreo): Promise<Envio | null> {
    return enSpan('postgres.buscar-envio', async (span) => {
      span.setAttribute('db.system.name', 'postgresql');
      const { rows: envios } = await this.pool.query<FilaEnvio>('SELECT * FROM envios WHERE codigo = $1', [
        codigo.valor,
      ]);
      const fila = envios[0];
      if (!fila) return null;

      const { rows: eventos } = await this.pool.query<FilaEvento>(
        'SELECT estado, agencia, fecha_hora, responsable, observacion FROM eventos_rastreo WHERE codigo = $1 ORDER BY orden',
        [codigo.valor],
      );
      const envio = Envio.desdeInstantanea(aInstantanea(fila, eventos));
      this.eventosLeidos.set(envio, eventos.length);
      return envio;
    });
  }

  private async enTransaccion(operacion: (cliente: PoolClient) => Promise<void>): Promise<void> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('BEGIN');
      await operacion(cliente);
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      if (esViolacionUnica(error)) {
        throw new ConflictoError(
          'CONFLICTO_CONCURRENCIA',
          'El envío fue modificado por otra operación; vuelva a consultarlo e intente de nuevo',
        );
      }
      throw error;
    } finally {
      cliente.release();
    }
  }
}

function esViolacionUnica(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === VIOLACION_UNICA;
}

async function insertarEnvio(cliente: PoolClient, d: InstantaneaEnvio): Promise<void> {
  await cliente.query(
    `INSERT INTO envios (
       codigo, clave_recojo,
       remitente_dni, remitente_nombre, remitente_celular,
       destinatario_dni, destinatario_nombre, destinatario_celular,
       autorizado_dni, autorizado_nombre, agencia_origen, agencia_destino,
       paquete_tipo, peso_kg, largo_cm, ancho_cm, alto_cm, descripcion,
       servicio, modalidad, direccion_entrega, forma_pago, tarifa_centimos,
       fecha_registro, fecha_estimada, responsable, estado
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)`,
    [
      d.codigo,
      d.clave,
      d.remitente.dni,
      d.remitente.nombre,
      d.remitente.celular,
      d.destinatario.dni,
      d.destinatario.nombre,
      d.destinatario.celular,
      d.autorizado?.dni ?? null,
      d.autorizado?.nombre ?? null,
      d.agenciaOrigen,
      d.agenciaDestino,
      d.paquete.tipo,
      d.paquete.pesoKg,
      d.paquete.dimensiones.largo,
      d.paquete.dimensiones.ancho,
      d.paquete.dimensiones.alto,
      d.paquete.descripcion,
      d.servicio,
      d.modalidad,
      d.direccionEntrega ?? null,
      d.formaPago,
      d.tarifaCentimos,
      d.fechaHoraRegistro,
      d.fechaEstimadaLlegada,
      d.responsable,
      d.historial.at(-1)?.estado,
    ],
  );
}

/** Solo cambian el estado y la entrega: el resto del envío es inmutable una vez registrado. */
async function actualizarEnvio(cliente: PoolClient, d: InstantaneaEnvio): Promise<void> {
  const e = d.entrega;
  await cliente.query(
    `UPDATE envios SET estado = $2,
       entrega_dni = $3, entrega_nombre = $4, entrega_es_destinatario = $5,
       entrega_fecha = $6, entrega_agente = $7, entrega_monto_centimos = $8
     WHERE codigo = $1`,
    [
      d.codigo,
      d.historial.at(-1)?.estado,
      e?.recibidoPorDni ?? null,
      e?.recibidoPorNombre ?? null,
      e?.esDestinatario ?? null,
      e?.fechaHora ?? null,
      e?.agente ?? null,
      e?.montoCobradoCentimos ?? null,
    ],
  );
}

async function insertarEvento(cliente: PoolClient, codigo: string, orden: number, e: EventoRastreo): Promise<void> {
  await cliente.query(
    `INSERT INTO eventos_rastreo (codigo, orden, estado, agencia, fecha_hora, responsable, observacion)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [codigo, orden, e.estado, e.agencia, e.fechaHora, e.responsable, e.observacion ?? null],
  );
}

/** Traduce las filas (snake_case, NULL) a la instantánea del dominio (camelCase, opcionales). */
function aInstantanea(f: FilaEnvio, eventos: FilaEvento[]): InstantaneaEnvio {
  return {
    codigo: f.codigo,
    clave: f.clave_recojo,
    remitente: { dni: f.remitente_dni, nombre: f.remitente_nombre, celular: f.remitente_celular },
    destinatario: { dni: f.destinatario_dni, nombre: f.destinatario_nombre, celular: f.destinatario_celular },
    ...(f.autorizado_dni !== null && { autorizado: { dni: f.autorizado_dni, nombre: f.autorizado_nombre ?? '' } }),
    agenciaOrigen: f.agencia_origen,
    agenciaDestino: f.agencia_destino,
    paquete: {
      tipo: f.paquete_tipo,
      pesoKg: Number(f.peso_kg),
      dimensiones: { largo: Number(f.largo_cm), ancho: Number(f.ancho_cm), alto: Number(f.alto_cm) },
      descripcion: f.descripcion,
    },
    servicio: f.servicio,
    modalidad: f.modalidad,
    ...(f.direccion_entrega !== null && { direccionEntrega: f.direccion_entrega }),
    formaPago: f.forma_pago,
    tarifaCentimos: f.tarifa_centimos,
    fechaHoraRegistro: f.fecha_registro,
    fechaEstimadaLlegada: f.fecha_estimada,
    responsable: f.responsable,
    historial: eventos.map((e) => ({
      estado: e.estado,
      agencia: e.agencia,
      fechaHora: e.fecha_hora,
      responsable: e.responsable,
      ...(e.observacion !== null && { observacion: e.observacion }),
    })),
    ...(f.entrega_dni !== null && {
      entrega: {
        recibidoPorDni: f.entrega_dni,
        recibidoPorNombre: f.entrega_nombre ?? '',
        esDestinatario: f.entrega_es_destinatario ?? false,
        fechaHora: f.entrega_fecha ?? f.fecha_registro,
        agente: f.entrega_agente ?? '',
        montoCobradoCentimos: f.entrega_monto_centimos ?? 0,
      },
    }),
  };
}

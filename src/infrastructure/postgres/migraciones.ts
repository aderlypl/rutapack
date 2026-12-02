import type { Pool } from 'pg';

export interface Migracion {
  version: number;
  nombre: string;
  sql: string;
}

/**
 * Cambios del esquema, versionados y en orden. Nunca se edita una migración ya
 * aplicada: cada cambio nuevo es una migración nueva. Van en código (no en archivos
 * .sql) para que viajen dentro del bundle de producción.
 */
export const MIGRACIONES: readonly Migracion[] = [
  {
    version: 1,
    nombre: 'esquema-inicial',
    sql: `
      CREATE TABLE envios (
        codigo                  varchar(15)  PRIMARY KEY,
        clave_recojo            varchar(4)   NOT NULL,
        remitente_dni           varchar(8)   NOT NULL,
        remitente_nombre        text         NOT NULL,
        remitente_celular       varchar(9)   NOT NULL,
        destinatario_dni        varchar(8)   NOT NULL,
        destinatario_nombre     text         NOT NULL,
        destinatario_celular    varchar(9)   NOT NULL,
        autorizado_dni          varchar(8),
        autorizado_nombre       text,
        agencia_origen          varchar(3)   NOT NULL,
        agencia_destino         varchar(3)   NOT NULL,
        paquete_tipo            varchar(10)  NOT NULL CHECK (paquete_tipo IN ('SOBRE', 'PAQUETE', 'CARGA')),
        peso_kg                 numeric(8,3) NOT NULL CHECK (peso_kg > 0),
        largo_cm                numeric(8,2) NOT NULL,
        ancho_cm                numeric(8,2) NOT NULL,
        alto_cm                 numeric(8,2) NOT NULL,
        descripcion             text         NOT NULL,
        servicio                varchar(10)  NOT NULL,
        modalidad               varchar(25)  NOT NULL,
        direccion_entrega       text,
        forma_pago              varchar(15)  NOT NULL,
        tarifa_centimos         integer      NOT NULL CHECK (tarifa_centimos >= 0),
        fecha_registro          timestamptz  NOT NULL,
        fecha_estimada          timestamptz  NOT NULL,
        responsable             text         NOT NULL,
        estado                  varchar(30)  NOT NULL,
        entrega_dni             varchar(8),
        entrega_nombre          text,
        entrega_es_destinatario boolean,
        entrega_fecha           timestamptz,
        entrega_agente          text,
        entrega_monto_centimos  integer
      );

      -- Consultas típicas del almacén: envíos de una agencia en cierto estado.
      CREATE INDEX envios_agencia_destino_estado ON envios (agencia_destino, estado);

      -- Historial de rastreo: solo se agregan filas. La clave (codigo, orden) impide
      -- que dos operaciones simultáneas escriban el mismo paso (concurrencia optimista).
      CREATE TABLE eventos_rastreo (
        codigo       varchar(15) NOT NULL REFERENCES envios (codigo) ON DELETE CASCADE,
        orden        smallint    NOT NULL,
        estado       varchar(30) NOT NULL,
        agencia      varchar(3)  NOT NULL,
        fecha_hora   timestamptz NOT NULL,
        responsable  text        NOT NULL,
        observacion  text,
        PRIMARY KEY (codigo, orden)
      );

      -- Correlativo de códigos de rastreo por agencia y año.
      CREATE TABLE correlativos (
        agencia  varchar(3) NOT NULL,
        anio     smallint   NOT NULL,
        ultimo   integer    NOT NULL,
        PRIMARY KEY (agencia, anio)
      );
    `,
  },
];

/** Identificador del candado: evita que dos instancias migren a la vez. */
const CANDADO_MIGRACIONES = 388_2026;

/** Aplica las migraciones pendientes, cada una en su transacción. Devuelve las versiones aplicadas. */
export async function aplicarMigraciones(
  pool: Pool,
  migraciones: readonly Migracion[] = MIGRACIONES,
): Promise<number[]> {
  const cliente = await pool.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [CANDADO_MIGRACIONES]);
    await cliente.query(`
      CREATE TABLE IF NOT EXISTS migraciones (
        version     integer     PRIMARY KEY,
        nombre      text        NOT NULL,
        aplicada_en timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await cliente.query<{ version: number }>('SELECT version FROM migraciones');
    const yaAplicadas = new Set(rows.map((r) => r.version));

    const aplicadas: number[] = [];
    for (const migracion of migraciones) {
      if (yaAplicadas.has(migracion.version)) continue;
      await cliente.query('BEGIN');
      try {
        await cliente.query(migracion.sql);
        await cliente.query('INSERT INTO migraciones (version, nombre) VALUES ($1, $2)', [
          migracion.version,
          migracion.nombre,
        ]);
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
      }
      aplicadas.push(migracion.version);
    }
    return aplicadas;
  } finally {
    await cliente.query('SELECT pg_advisory_unlock($1)', [CANDADO_MIGRACIONES]);
    cliente.release();
  }
}

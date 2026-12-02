import type { Pool } from 'pg';
import type { GeneradorCodigoRastreo } from '../../application/ports';
import { CodigoRastreo } from '../../domain/value-objects/CodigoRastreo';

/**
 * Correlativo por agencia y año guardado en la base de datos: no se reinicia con el
 * servidor. El UPSERT es atómico, así que dos counters a la vez nunca reciben el mismo número.
 */
export class GeneradorCodigoPostgres implements GeneradorCodigoRastreo {
  constructor(private readonly pool: Pool) {}

  async generar(agenciaOrigen: string, fecha: Date): Promise<CodigoRastreo> {
    const anio = fecha.getFullYear();
    const { rows } = await this.pool.query<{ ultimo: number }>(
      `INSERT INTO correlativos (agencia, anio, ultimo) VALUES ($1, $2, 1)
       ON CONFLICT (agencia, anio) DO UPDATE SET ultimo = correlativos.ultimo + 1
       RETURNING ultimo`,
      [agenciaOrigen, anio],
    );
    const ultimo = rows[0]?.ultimo;
    if (ultimo === undefined) throw new Error('No se pudo obtener el correlativo');
    return CodigoRastreo.generar(agenciaOrigen, anio, ultimo);
  }
}

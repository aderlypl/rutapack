/**
 * Puertos (interfaces) que la aplicación necesita del exterior.
 * La infraestructura los implementa (adaptadores): hoy en memoria,
 * luego PostgreSQL, RabbitMQ, proveedor de SMS, etc. — sin tocar el dominio.
 */
import type { Envio } from '../domain/envio/Envio';
import type { TarifaRuta } from '../domain/tarifa/EstrategiaTarifa';
import type { ClaveRecojo } from '../domain/value-objects/ClaveRecojo';
import type { CodigoRastreo } from '../domain/value-objects/CodigoRastreo';

export interface EnvioRepository {
  guardar(envio: Envio): Promise<void>;
  buscarPorCodigo(codigo: CodigoRastreo): Promise<Envio | null>;
}

export interface TarifarioRepository {
  buscarRuta(origen: string, destino: string): Promise<TarifaRuta | null>;
}

export interface GeneradorCodigoRastreo {
  generar(agenciaOrigen: string, fecha: Date): Promise<CodigoRastreo>;
}

export interface GeneradorClaveRecojo {
  generar(): ClaveRecojo;
}

/** Abstraer el reloj permite probar plazos (7 y 30 días) sin esperar. */
export interface Reloj {
  ahora(): Date;
}

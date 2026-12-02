/**
 * Adaptadores en memoria para el Sprint 1 (sin base de datos).
 * En el Sprint 2-3 se reemplazan por PostgreSQL sin tocar dominio ni casos de uso.
 */
import { randomInt } from 'node:crypto';
import type {
  EnvioRepository,
  GeneradorClaveRecojo,
  GeneradorCodigoRastreo,
  Reloj,
  TarifarioRepository,
} from '../application/ports';
import type { Envio } from '../domain/envio/Envio';
import type { TarifaRuta } from '../domain/tarifa/EstrategiaTarifa';
import { ClaveRecojo } from '../domain/value-objects/ClaveRecojo';
import { CodigoRastreo } from '../domain/value-objects/CodigoRastreo';
import { Dinero } from '../domain/value-objects/Dinero';

export class EnvioRepositoryEnMemoria implements EnvioRepository {
  private readonly envios = new Map<string, Envio>();

  async guardar(envio: Envio): Promise<void> {
    this.envios.set(envio.codigo.valor, envio);
  }

  async buscarPorCodigo(codigo: CodigoRastreo): Promise<Envio | null> {
    return this.envios.get(codigo.valor) ?? null;
  }
}

/** Rutas de ejemplo desde Ayacucho. Los precios son referenciales. */
const RUTAS_POR_DEFECTO: TarifaRuta[] = [
  { origen: 'AYA', destino: 'LIM', precioBase: Dinero.deSoles(10), precioPorKg: Dinero.deSoles(3), diasEstimados: 2 },
  { origen: 'AYA', destino: 'HUA', precioBase: Dinero.deSoles(8), precioPorKg: Dinero.deSoles(2.5), diasEstimados: 2 },
  { origen: 'AYA', destino: 'CUS', precioBase: Dinero.deSoles(12), precioPorKg: Dinero.deSoles(3.5), diasEstimados: 3 },
  { origen: 'LIM', destino: 'AYA', precioBase: Dinero.deSoles(10), precioPorKg: Dinero.deSoles(3), diasEstimados: 2 },
];

export class TarifarioEnMemoria implements TarifarioRepository {
  constructor(private readonly rutas: TarifaRuta[] = RUTAS_POR_DEFECTO) {}

  async buscarRuta(origen: string, destino: string): Promise<TarifaRuta | null> {
    return this.rutas.find((r) => r.origen === origen && r.destino === destino) ?? null;
  }
}

/** Correlativo por agencia y año. En BD será una secuencia de PostgreSQL. */
export class GeneradorCodigoSecuencial implements GeneradorCodigoRastreo {
  private readonly contadores = new Map<string, number>();

  async generar(agenciaOrigen: string, fecha: Date): Promise<CodigoRastreo> {
    const anio = fecha.getFullYear();
    const clave = `${agenciaOrigen}-${anio}`;
    const siguiente = (this.contadores.get(clave) ?? 0) + 1;
    this.contadores.set(clave, siguiente);
    return CodigoRastreo.generar(agenciaOrigen, anio, siguiente);
  }
}

export class GeneradorClaveAleatoria implements GeneradorClaveRecojo {
  generar(): ClaveRecojo {
    return ClaveRecojo.crear(String(randomInt(0, 10_000)).padStart(4, '0'));
  }
}

export class RelojSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }
}

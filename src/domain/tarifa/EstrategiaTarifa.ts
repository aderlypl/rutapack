import { Dinero } from '../value-objects/Dinero';
import type { Paquete } from '../value-objects/Paquete';

export type TipoServicio = 'ESTANDAR' | 'EXPRESS';

export interface TarifaRuta {
  readonly origen: string;
  readonly destino: string;
  readonly precioBase: Dinero;
  readonly precioPorKg: Dinero;
  readonly diasEstimados: number;
}

/** Patrón Strategy: cada tipo de servicio calcula la tarifa a su manera. */
export interface EstrategiaTarifa {
  calcular(paquete: Paquete, ruta: TarifaRuta): Dinero;
  diasEstimados(ruta: TarifaRuta): number;
}

/** Tarifa = precio base de la ruta + precio por kg × peso facturable. */
export class TarifaEstandar implements EstrategiaTarifa {
  calcular(paquete: Paquete, ruta: TarifaRuta): Dinero {
    return ruta.precioBase.sumar(ruta.precioPorKg.multiplicar(paquete.pesoFacturableKg));
  }

  diasEstimados(ruta: TarifaRuta): number {
    return ruta.diasEstimados;
  }
}

/**
 * Express envuelve a otra estrategia (patrón Decorator): aplica un recargo
 * y reduce el tiempo de entrega a la mitad (mínimo 1 día).
 */
export class TarifaExpress implements EstrategiaTarifa {
  static readonly RECARGO = 1.5;

  constructor(private readonly base: EstrategiaTarifa = new TarifaEstandar()) {}

  calcular(paquete: Paquete, ruta: TarifaRuta): Dinero {
    return this.base.calcular(paquete, ruta).multiplicar(TarifaExpress.RECARGO);
  }

  diasEstimados(ruta: TarifaRuta): number {
    return Math.max(1, Math.ceil(this.base.diasEstimados(ruta) / 2));
  }
}

/** Patrón Factory: elige la estrategia según el servicio contratado. */
export function crearEstrategiaTarifa(servicio: TipoServicio): EstrategiaTarifa {
  switch (servicio) {
    case 'ESTANDAR':
      return new TarifaEstandar();
    case 'EXPRESS':
      return new TarifaExpress();
  }
}

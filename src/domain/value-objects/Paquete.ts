import { DomainError } from '../errors/DomainError';

export type TipoPaquete = 'SOBRE' | 'PAQUETE' | 'CARGA';

export interface DimensionesCm {
  largo: number;
  ancho: number;
  alto: number;
}

export interface PaqueteProps {
  tipo: TipoPaquete;
  pesoKg: number;
  dimensiones: DimensionesCm;
  descripcion: string;
}

export class Paquete {
  /** Divisor estándar de la industria para peso volumétrico (cm³ / 5000 = kg). */
  static readonly FACTOR_VOLUMETRICO = 5000;

  static readonly PESO_MAXIMO_KG: Readonly<Record<TipoPaquete, number>> = {
    SOBRE: 0.5,
    PAQUETE: 30,
    CARGA: 500,
  };

  private constructor(
    readonly tipo: TipoPaquete,
    readonly pesoKg: number,
    readonly dimensiones: Readonly<DimensionesCm>,
    readonly descripcion: string,
  ) {}

  static crear(props: PaqueteProps): Paquete {
    if (!(props.pesoKg > 0)) {
      throw new DomainError('PESO_INVALIDO', 'El peso debe ser mayor a 0');
    }
    const maximo = Paquete.PESO_MAXIMO_KG[props.tipo];
    if (props.pesoKg > maximo) {
      throw new DomainError('PESO_EXCEDIDO', `Un ${props.tipo} no puede pesar más de ${maximo} kg`);
    }
    const { largo, ancho, alto } = props.dimensiones;
    if (!(largo > 0 && ancho > 0 && alto > 0)) {
      throw new DomainError('DIMENSIONES_INVALIDAS', 'Las dimensiones deben ser mayores a 0');
    }
    return new Paquete(props.tipo, props.pesoKg, Object.freeze({ largo, ancho, alto }), props.descripcion.trim());
  }

  get pesoVolumetricoKg(): number {
    const { largo, ancho, alto } = this.dimensiones;
    return (largo * ancho * alto) / Paquete.FACTOR_VOLUMETRICO;
  }

  /** Se cobra el mayor entre peso real y volumétrico, redondeado al kg superior. */
  get pesoFacturableKg(): number {
    return Math.ceil(Math.max(this.pesoKg, this.pesoVolumetricoKg));
  }
}

import { DomainError } from '../errors/DomainError';

/**
 * Monto en soles guardado en céntimos (entero) para evitar errores de redondeo
 * de los números decimales (0.1 + 0.2 !== 0.3).
 */
export class Dinero {
  private constructor(readonly centimos: number) {}

  static deCentimos(centimos: number): Dinero {
    if (!Number.isInteger(centimos) || centimos < 0) {
      throw new DomainError('MONTO_INVALIDO', `Monto inválido: ${centimos} céntimos`);
    }
    return new Dinero(centimos);
  }

  static deSoles(soles: number): Dinero {
    return Dinero.deCentimos(Math.round(soles * 100));
  }

  static cero(): Dinero {
    return new Dinero(0);
  }

  get soles(): number {
    return this.centimos / 100;
  }

  sumar(otro: Dinero): Dinero {
    return new Dinero(this.centimos + otro.centimos);
  }

  multiplicar(factor: number): Dinero {
    return Dinero.deCentimos(Math.round(this.centimos * factor));
  }

  esMenorQue(otro: Dinero): boolean {
    return this.centimos < otro.centimos;
  }

  equals(otro: Dinero): boolean {
    return this.centimos === otro.centimos;
  }

  toString(): string {
    return `S/ ${this.soles.toFixed(2)}`;
  }
}

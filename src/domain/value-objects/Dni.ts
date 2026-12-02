import { DomainError } from '../errors/DomainError';

export class Dni {
  private constructor(readonly valor: string) {}

  static crear(valor: string): Dni {
    const limpio = valor.trim();
    if (!/^\d{8}$/.test(limpio)) {
      throw new DomainError('DNI_INVALIDO', `El DNI debe tener 8 dígitos: "${valor}"`);
    }
    return new Dni(limpio);
  }

  equals(otro: Dni): boolean {
    return this.valor === otro.valor;
  }
}

import { DomainError } from '../errors/DomainError';

/** Clave de 4 dígitos que el remitente comparte con quien recogerá el envío. */
export class ClaveRecojo {
  private constructor(private readonly valor: string) {}

  static crear(valor: string): ClaveRecojo {
    if (!/^\d{4}$/.test(valor)) {
      throw new DomainError('CLAVE_INVALIDA', 'La clave de recojo debe tener 4 dígitos');
    }
    return new ClaveRecojo(valor);
  }

  coincide(intento: string): boolean {
    return this.valor === intento.trim();
  }

  /** Solo para mostrarla una vez al remitente al registrar el envío. */
  revelar(): string {
    return this.valor;
  }
}

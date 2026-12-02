import { DomainError } from '../errors/DomainError';

const FORMATO = /^[A-Z]{3}-\d{4}-\d{6}$/;

/** Código público del envío. Formato: AGENCIA-AÑO-SECUENCIA, ej. AYA-2026-000123 */
export class CodigoRastreo {
  private constructor(readonly valor: string) {}

  static generar(agenciaOrigen: string, anio: number, secuencia: number): CodigoRastreo {
    if (!Number.isInteger(secuencia) || secuencia < 1 || secuencia > 999_999) {
      throw new DomainError('SECUENCIA_INVALIDA', `Secuencia fuera de rango: ${secuencia}`);
    }
    return CodigoRastreo.desde(`${agenciaOrigen}-${anio}-${String(secuencia).padStart(6, '0')}`);
  }

  static desde(valor: string): CodigoRastreo {
    const normalizado = valor.trim().toUpperCase();
    if (!FORMATO.test(normalizado)) {
      throw new DomainError('CODIGO_INVALIDO', `Código de rastreo inválido: "${valor}"`);
    }
    return new CodigoRastreo(normalizado);
  }

  equals(otro: CodigoRastreo): boolean {
    return this.valor === otro.valor;
  }

  toString(): string {
    return this.valor;
  }
}

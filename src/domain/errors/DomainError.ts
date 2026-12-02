/**
 * Error de regla de negocio. El `code` permite que la capa API lo traduzca
 * a un código HTTP sin que el dominio sepa nada de HTTP.
 */
export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

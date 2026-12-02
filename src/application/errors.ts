abstract class ErrorAplicacion extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

/** El recurso solicitado no existe (HTTP 404). */
export class NotFoundError extends ErrorAplicacion {}

/** Falta autenticación o es inválida (HTTP 401). */
export class NoAutorizadoError extends ErrorAplicacion {}

/** Autenticado, pero sin permiso para la operación (HTTP 403). */
export class AccesoDenegadoError extends ErrorAplicacion {}

/** La operación choca con un cambio hecho por otro usuario al mismo tiempo (HTTP 409). */
export class ConflictoError extends ErrorAplicacion {}

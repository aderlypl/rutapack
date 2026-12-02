import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AccesoDenegadoError, ConflictoError, NoAutorizadoError, NotFoundError } from '../../application/errors';
import { DomainError } from '../../domain/errors/DomainError';
import type { Logger } from '../../infrastructure/observabilidad/logger';

interface CuerpoError {
  error: { codigo: string; mensaje: string; detalles?: { campo: string; mensaje: string }[] };
}

/** Errores de dominio que indican conflicto con el estado actual del envío (409). */
const CODIGOS_CONFLICTO = new Set([
  'TRANSICION_INVALIDA',
  'NO_DISPONIBLE',
  'OPERACION_NO_PERMITIDA',
  'MODALIDAD_INCORRECTA',
  'PLAZO_NO_VENCIDO',
  'FECHA_ANTERIOR',
]);

/** Errores de formato en parámetros de la URL (400). */
const CODIGOS_FORMATO = new Set(['CODIGO_INVALIDO', 'DNI_INVALIDO']);

function responder(codigo: string, mensaje: string, detalles?: CuerpoError['error']['detalles']): CuerpoError {
  return { error: detalles ? { codigo, mensaje, detalles } : { codigo, mensaje } };
}

function esJsonMalformado(err: unknown): boolean {
  return err instanceof SyntaxError && 'type' in err && err.type === 'entity.parse.failed';
}

/**
 * Manejo centralizado de errores: traduce cada tipo de error a su código HTTP.
 * Los errores no previstos devuelven 500 sin filtrar detalles internos al cliente;
 * el detalle (con su ID de correlación) queda solo en el log.
 */
export function crearManejadorErrores(logger: Logger): ErrorRequestHandler {
  return (err: unknown, _req, res, _next) => {
    if (err instanceof ZodError) {
      const detalles = err.issues.map((i) => ({ campo: i.path.join('.') || '(cuerpo)', mensaje: i.message }));
      res.status(400).json(responder('VALIDACION', 'Datos de entrada inválidos', detalles));
      return;
    }
    if (esJsonMalformado(err)) {
      res.status(400).json(responder('JSON_INVALIDO', 'El cuerpo no es un JSON válido'));
      return;
    }
    if (err instanceof NoAutorizadoError) {
      res.status(401).json(responder(err.code, err.message));
      return;
    }
    if (err instanceof AccesoDenegadoError) {
      res.status(403).json(responder(err.code, err.message));
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json(responder(err.code, err.message));
      return;
    }
    if (err instanceof ConflictoError) {
      res.status(409).json(responder(err.code, err.message));
      return;
    }
    if (err instanceof DomainError) {
      const estado = CODIGOS_FORMATO.has(err.code) ? 400 : CODIGOS_CONFLICTO.has(err.code) ? 409 : 422;
      res.status(estado).json(responder(err.code, err.message));
      return;
    }

    logger.error({ err }, 'error no controlado');
    res.status(500).json(responder('ERROR_INTERNO', 'Ocurrió un error inesperado'));
  };
}

export const rutaNoEncontrada: RequestHandler = (req, res) => {
  res.status(404).json(responder('RUTA_NO_ENCONTRADA', `No existe ${req.method} ${req.path}`));
};

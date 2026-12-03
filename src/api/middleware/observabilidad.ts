import { randomUUID } from 'node:crypto';
import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { Request, RequestHandler } from 'express';
import { ejecutarConContexto } from '../../infrastructure/observabilidad/contexto';
import type { Logger } from '../../infrastructure/observabilidad/logger';
import { trazador } from '../../infrastructure/observabilidad/trazas';

export const CABECERA_CORRELACION = 'X-Correlation-Id';

/** Solo letras, dígitos y guiones: un ID externo no puede inyectar texto en los logs. */
const FORMATO_CORRELACION = /^[A-Za-z0-9-]{8,64}$/;

export function correlacionDe(valor: string | undefined): string {
  return valor !== undefined && FORMATO_CORRELACION.test(valor) ? valor : randomUUID();
}

/**
 * Plantilla de la ruta (/api/personas/:dni), nunca la URL real: así los logs y trazas
 * no guardan DNI ni códigos, y se pueden agrupar por endpoint.
 */
function rutaDe(req: Request, base: unknown, estado: number): string {
  const plantilla: unknown = req.route?.path;
  // Sin ruta de Express: archivos de la página pública o de Swagger (si respondió bien) o una URL inexistente.
  if (typeof plantilla !== 'string') return estado < 400 ? '(archivos estáticos)' : '(sin ruta)';
  return `${typeof base === 'string' ? base : req.baseUrl}${plantilla}`;
}

/**
 * Rutas que se consultan de forma automática y constante (el healthcheck de Docker cada 15 s):
 * no se trazan y su log exitoso baja a debug, para no tapar las peticiones reales en Jaeger y en los logs.
 */
const RUTAS_DE_SONDEO = new Set(['/health']);

/**
 * Primer middleware de la app: asigna el ID de correlación, abre el span de servidor
 * (continuando la traza del cliente si envía traceparent) y, al terminar la respuesta,
 * registra una línea de acceso con método, ruta, estado y duración.
 */
export function observarPeticiones(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const correlationId = correlacionDe(req.get(CABECERA_CORRELACION));
    res.setHeader(CABECERA_CORRELACION, correlationId);
    const inicio = performance.now();

    if (RUTAS_DE_SONDEO.has(req.path)) {
      res.on('finish', () => {
        const estado = res.statusCode;
        const nivel = estado >= 500 ? 'error' : estado >= 400 ? 'warn' : 'debug';
        const datos = { metodo: req.method, ruta: req.path, estado, duracionMs: Math.round(performance.now() - inicio) };
        ejecutarConContexto({ correlationId }, () => logger[nivel](datos, 'petición atendida'));
      });
      ejecutarConContexto({ correlationId }, next);
      return;
    }

    const padre = propagation.extract(context.active(), req.headers);
    const span = trazador().startSpan(
      req.method,
      { kind: SpanKind.SERVER, attributes: { 'http.request.method': req.method, 'correlation.id': correlationId } },
      padre,
    );
    const contextoSpan = trace.setSpan(padre, span);

    res.on('finish', () => {
      const estado = res.statusCode;
      const ruta = rutaDe(req, res.locals['baseRuta'], estado);
      span.updateName(`${req.method} ${ruta}`);
      span.setAttributes({ 'http.route': ruta, 'http.response.status_code': estado });
      if (estado >= 500) span.setStatus({ code: SpanStatusCode.ERROR });

      const nivel = estado >= 500 ? 'error' : estado >= 400 ? 'warn' : 'info';
      const datos = { metodo: req.method, ruta, estado, duracionMs: Math.round(performance.now() - inicio) };
      context.with(contextoSpan, () =>
        ejecutarConContexto({ correlationId }, () => logger[nivel](datos, 'petición atendida')),
      );
      span.end();
    });

    context.with(contextoSpan, () => ejecutarConContexto({ correlationId }, next));
  };
}

/**
 * Express restaura req.baseUrl al salir de un Router con error; este middleware,
 * montado dentro del Router, guarda el prefijo (/api) para el log de acceso.
 */
export const recordarBaseRuta: RequestHandler = (req, res, next) => {
  res.locals['baseRuta'] = req.baseUrl;
  next();
};

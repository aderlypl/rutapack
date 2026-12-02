import { SpanStatusCode, trace, type Span, type Tracer } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, NodeTracerProvider, type SpanProcessor } from '@opentelemetry/sdk-trace-node';

export const NOMBRE_TRAZADOR = 'rutapack';

export interface OpcionesTrazas {
  servicio: string;
  /** URL base de un colector OTLP/HTTP (Jaeger, Grafana Tempo...). Sin ella no se exporta. */
  endpointOtlp?: string;
  /** Procesadores adicionales (en pruebas, un exportador en memoria). */
  procesadores?: SpanProcessor[];
  /** Registrar como proveedor global (por defecto sí). */
  registrar?: boolean;
}

/**
 * Configura OpenTelemetry: identifica el servicio, exporta los spans por OTLP en lotes
 * y registra el contexto asíncrono y la propagación W3C (cabecera traceparent).
 */
export function iniciarTrazas(opciones: OpcionesTrazas): NodeTracerProvider {
  const procesadores = [...(opciones.procesadores ?? [])];
  if (opciones.endpointOtlp) {
    const url = `${opciones.endpointOtlp.replace(/\/+$/, '')}/v1/traces`;
    procesadores.push(new BatchSpanProcessor(new OTLPTraceExporter({ url })));
  }
  const proveedor = new NodeTracerProvider({
    resource: resourceFromAttributes({ 'service.name': opciones.servicio }),
    spanProcessors: procesadores,
  });
  if (opciones.registrar ?? true) proveedor.register();
  return proveedor;
}

export function trazador(): Tracer {
  return trace.getTracer(NOMBRE_TRAZADOR);
}

/** Ejecuta una operación dentro de un span hijo del span activo; si falla, lo marca con error. */
export function enSpan<T>(nombre: string, operacion: (span: Span) => Promise<T>): Promise<T> {
  return trazador().startActiveSpan(nombre, async (span) => {
    try {
      return await operacion(span);
    } catch (error) {
      span.recordException(error instanceof Error ? error : String(error));
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

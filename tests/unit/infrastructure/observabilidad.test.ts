import { Writable } from 'node:stream';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, type NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ejecutarConContexto } from '../../../src/infrastructure/observabilidad/contexto';
import { crearLogger, enmascararCelular, type Logger } from '../../../src/infrastructure/observabilidad/logger';
import { enSpan, iniciarTrazas } from '../../../src/infrastructure/observabilidad/trazas';

/** Captura cada línea JSON que escribe el logger. */
function crearLoggerEnMemoria(): { logger: Logger; lineas: () => Record<string, unknown>[] } {
  const crudas: string[] = [];
  const destino = new Writable({
    write(trozo: Buffer, _codificacion, listo) {
      crudas.push(trozo.toString());
      listo();
    },
  });
  const logger = crearLogger({ nivel: 'info' }, destino);
  return { logger, lineas: () => crudas.map((l) => JSON.parse(l) as Record<string, unknown>) };
}

const exportador = new InMemorySpanExporter();
let proveedor: NodeTracerProvider;

beforeAll(() => {
  proveedor = iniciarTrazas({ servicio: 'rutapack-pruebas', procesadores: [new SimpleSpanProcessor(exportador)] });
});
afterAll(async () => {
  await proveedor.shutdown();
});
beforeEach(() => exportador.reset());

describe('Logger estructurado', () => {
  it('escribe JSON con nivel, mensaje, servicio y hora ISO', () => {
    const { logger, lineas } = crearLoggerEnMemoria();
    logger.info({ codigo: 'AYA-2026-000001' }, 'envío registrado');

    const [linea] = lineas();
    expect(linea).toMatchObject({
      nivel: 'info',
      mensaje: 'envío registrado',
      servicio: 'rutapack',
      codigo: 'AYA-2026-000001',
    });
    expect(new Date(String(linea?.['time'])).toISOString()).toBe(linea?.['time']);
  });

  it('oculta contraseñas, tokens y claves aunque estén anidados', () => {
    const { logger, lineas } = crearLoggerEnMemoria();
    logger.info(
      {
        password: 'rutapack123',
        token: 'eyJ.abc.def',
        datos: { clave: '4821', claveRecojo: '4821', password: 'otra' },
        headers: { authorization: 'Bearer eyJ.abc.def' },
      },
      'intento de registrar datos sensibles',
    );

    const texto = JSON.stringify(lineas());
    expect(texto).not.toMatch(/rutapack123|eyJ|4821|otra/);
    expect(lineas()[0]).toMatchObject({ password: '[OCULTO]', datos: { clave: '[OCULTO]' } });
  });

  it('agrega el ID de correlación solo dentro del contexto de una petición', () => {
    const { logger, lineas } = crearLoggerEnMemoria();
    ejecutarConContexto({ correlationId: 'corr-12345678' }, () => logger.info('dentro'));
    logger.info('fuera');

    expect(lineas()[0]?.['correlationId']).toBe('corr-12345678');
    expect(lineas()[1]).not.toHaveProperty('correlationId');
  });

  it('agrega traceId y spanId cuando hay un span activo, para enlazar logs con trazas', async () => {
    const { logger, lineas } = crearLoggerEnMemoria();
    await enSpan('operacion', async () => logger.info('con traza'));

    const [span] = exportador.getFinishedSpans();
    expect(lineas()[0]).toMatchObject({
      traceId: span?.spanContext().traceId,
      spanId: span?.spanContext().spanId,
    });
  });

  it('el nivel silent no escribe nada (pruebas)', () => {
    const crudas: string[] = [];
    const destino = new Writable({
      write(trozo: Buffer, _c, listo) {
        crudas.push(trozo.toString());
        listo();
      },
    });
    crearLogger({ nivel: 'silent' }, destino).error('no debe salir');
    expect(crudas).toHaveLength(0);
  });
});

describe('enmascararCelular', () => {
  it('deja visibles solo los últimos 3 dígitos', () => {
    expect(enmascararCelular('987654321')).toBe('******321');
  });

  it('oculta por completo valores muy cortos', () => {
    expect(enmascararCelular('12')).toBe('***');
  });
});

describe('Trazas con OpenTelemetry', () => {
  it('enSpan devuelve el resultado y cierra el span', async () => {
    const resultado = await enSpan('suma', async () => 1 + 1);

    expect(resultado).toBe(2);
    const [span] = exportador.getFinishedSpans();
    expect(span?.name).toBe('suma');
    expect(span?.status.code).toBe(SpanStatusCode.UNSET);
  });

  it('enSpan marca el span con error, registra la excepción y la vuelve a lanzar', async () => {
    await expect(
      enSpan('falla', async () => {
        throw new Error('servicio caído');
      }),
    ).rejects.toThrow('servicio caído');

    const [span] = exportador.getFinishedSpans();
    expect(span?.status.code).toBe(SpanStatusCode.ERROR);
    expect(span?.events[0]?.name).toBe('exception');
  });

  it('los spans anidados comparten el mismo traceId', async () => {
    await enSpan('padre', () => enSpan('hijo', async () => undefined));

    const [hijo, padre] = exportador.getFinishedSpans();
    expect(hijo?.spanContext().traceId).toBe(padre?.spanContext().traceId);
    expect(hijo?.parentSpanContext?.spanId).toBe(padre?.spanContext().spanId);
  });

  it('identifica el servicio en el recurso de cada span', async () => {
    await enSpan('cualquiera', async () => undefined);
    expect(exportador.getFinishedSpans()[0]?.resource.attributes['service.name']).toBe('rutapack-pruebas');
  });

  it('con endpoint OTLP crea un exportador hacia el colector (p. ej. Jaeger)', async () => {
    const conColector = iniciarTrazas({ servicio: 'x', endpointOtlp: 'http://localhost:4318/', registrar: false });
    expect(conColector.getTracer('x')).toBeDefined();
    expect(trace.getTracerProvider()).toBeDefined();
    await conColector.shutdown();
  });
});

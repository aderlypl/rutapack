import { Writable } from 'node:stream';
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, type NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/api/app';
import { crearDependencias, type Dependencias, type OpcionesDependencias } from '../../src/api/dependencias';
import type { ConsultarRastreo } from '../../src/application/use-cases/ConsultarRastreo';
import { crearLogger } from '../../src/infrastructure/observabilidad/logger';
import { iniciarTrazas } from '../../src/infrastructure/observabilidad/trazas';
import { PASSWORD_DEMO } from '../../src/infrastructure/memoria';
import { RelojFalso } from '../helpers/fabricas';

const SECRETO = 'secreto-de-pruebas-con-mas-de-32-caracteres';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';

const ENVIO_VALIDO = {
  remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
  destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
  agenciaDestino: 'LIM',
  paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
  modalidad: 'RECOJO_EN_AGENCIA',
  formaPago: 'PAGADO',
};

type Linea = Record<string, unknown>;

const exportador = new InMemorySpanExporter();
let proveedor: NodeTracerProvider;

beforeAll(() => {
  proveedor = iniciarTrazas({ servicio: 'rutapack-pruebas', procesadores: [new SimpleSpanProcessor(exportador)] });
});
afterAll(async () => {
  await proveedor.shutdown();
});
beforeEach(() => exportador.reset());

async function crearAppObservada(
  opciones: Partial<OpcionesDependencias> = {},
  ajustar: (deps: Dependencias) => Dependencias = (d) => d,
): Promise<{ app: Express; lineas: Linea[] }> {
  const lineas: Linea[] = [];
  const destino = new Writable({
    write(trozo: Buffer, _c, listo) {
      lineas.push(JSON.parse(trozo.toString()) as Linea);
      listo();
    },
  });
  const logger = crearLogger({ nivel: 'info' }, destino);
  const deps = await crearDependencias({
    jwtSecreto: SECRETO,
    reloj: new RelojFalso(),
    logger,
    mostrarSms: () => {},
    ...opciones,
  });
  return { app: crearApp(ajustar(deps), { rastreoLimitePorMinuto: 100, logger }), lineas };
}

async function loginComo(app: Express, usuario: string): Promise<Record<string, string>> {
  const res = await request(app).post('/api/auth/login').send({ usuario, password: PASSWORD_DEMO });
  return { Authorization: `Bearer ${res.body.token}` };
}

const accesos = (lineas: Linea[]) => lineas.filter((l) => l['mensaje'] === 'petición atendida');

describe('ID de correlación', () => {
  it('genera un UUID por petición y lo devuelve en la cabecera X-Correlation-Id', async () => {
    const { app } = await crearAppObservada();
    const a = await request(app).get('/health');
    const b = await request(app).get('/health');

    expect(a.headers['x-correlation-id']).toMatch(UUID);
    expect(b.headers['x-correlation-id']).not.toBe(a.headers['x-correlation-id']);
  });

  it('reutiliza el ID que envía el cliente si tiene formato seguro', async () => {
    const { app } = await crearAppObservada();
    const res = await request(app).get('/health').set('X-Correlation-Id', 'counter-aya-0001');
    expect(res.headers['x-correlation-id']).toBe('counter-aya-0001');
  });

  it('descarta un ID con caracteres peligrosos (inyección en logs) y genera uno nuevo', async () => {
    const { app } = await crearAppObservada();
    const res = await request(app).get('/health').set('X-Correlation-Id', 'abc"}{"nivel":"falso');
    expect(res.headers['x-correlation-id']).toMatch(UUID);
  });
});

describe('Logs de cada petición', () => {
  it('registra método, ruta, estado y duración con el mismo ID de correlación de la respuesta', async () => {
    const { app, lineas } = await crearAppObservada();
    const res = await request(app).post('/api/auth/login').send({ usuario: 'counter.aya', password: PASSWORD_DEMO });

    expect(accesos(lineas)).toEqual([
      expect.objectContaining({
        nivel: 'info',
        metodo: 'POST',
        ruta: '/api/auth/login',
        estado: 200,
        duracionMs: expect.any(Number),
        correlationId: res.headers['x-correlation-id'],
      }),
    ]);
  });

  it('usa la plantilla de la ruta, no la URL real, para no registrar DNI ni códigos', async () => {
    const { app, lineas } = await crearAppObservada();
    const auth = await loginComo(app, 'counter.aya');
    await request(app).get('/api/personas/45678912').set(auth);

    const acceso = accesos(lineas).at(-1);
    expect(acceso).toMatchObject({ ruta: '/api/personas/:dni', estado: 200 });
    expect(JSON.stringify(lineas)).not.toContain('45678912');
  });

  it('los errores de cliente se registran como warn y las rutas inexistentes sin la URL', async () => {
    const { app, lineas } = await crearAppObservada();
    await request(app).get('/api/rastreo/AYA-2026-999999');
    await request(app).get('/no-existe/45678912');

    expect(accesos(lineas)).toEqual([
      expect.objectContaining({ nivel: 'warn', ruta: '/api/rastreo/:codigo', estado: 404 }),
      expect.objectContaining({ nivel: 'warn', ruta: '(sin ruta)', estado: 404 }),
    ]);
    expect(JSON.stringify(lineas)).not.toContain('45678912');
  });

  it('los archivos de la página pública se registran agrupados, sin su URL', async () => {
    const { app, lineas } = await crearAppObservada();
    await request(app).get('/?codigo=AYA-2026-000245');

    expect(accesos(lineas)).toEqual([expect.objectContaining({ nivel: 'info', ruta: '(archivos estáticos)', estado: 200 })]);
    expect(JSON.stringify(lineas)).not.toContain('AYA-2026-000245');
  });

  it('nunca registra contraseñas ni tokens del login', async () => {
    const { app, lineas } = await crearAppObservada();
    const res = await request(app).post('/api/auth/login').send({ usuario: 'counter.aya', password: PASSWORD_DEMO });

    const texto = JSON.stringify(lineas);
    expect(texto).not.toContain(PASSWORD_DEMO);
    expect(texto).not.toContain(res.body.token);
  });

  it('los eventos de negocio llevan el ID de correlación aunque la petición tenga cuerpo JSON', async () => {
    const { app, lineas } = await crearAppObservada();
    const auth = await loginComo(app, 'counter.aya');
    const res = await request(app).post('/api/envios').set(auth).send(ENVIO_VALIDO);

    const evento = lineas.find((l) => l['mensaje'] === 'envío registrado');
    expect(evento).toMatchObject({
      codigo: res.body.codigo,
      agenciaOrigen: 'AYA',
      agenciaDestino: 'LIM',
      correlationId: res.headers['x-correlation-id'],
    });
    // Ni la clave de recojo ni datos personales del destinatario.
    const texto = JSON.stringify(lineas);
    expect(texto).not.toContain(`"${res.body.claveRecojo}"`);
    expect(texto).not.toContain('71234567');
    expect(texto).not.toContain('987654321');
  });

  it('las caídas de un servicio externo quedan como warn con el ID de correlación', async () => {
    const { app, lineas } = await crearAppObservada({
      servicioDni: { probabilidadFalla: 1, latenciaMs: 0 },
      resiliencia: { reintentos: 0, esperaInicialMs: 1, timeoutMs: 1000, fallasParaAbrir: 5, abiertoDuranteMs: 1000 },
    });
    const auth = await loginComo(app, 'counter.aya');
    const res = await request(app).get('/api/personas/45678912').set(auth);

    const advertencia = lineas.find((l) => String(l['mensaje']).startsWith('[DNI]'));
    expect(advertencia).toMatchObject({ nivel: 'warn', correlationId: res.headers['x-correlation-id'] });
  });

  it('un error inesperado se registra como error con su detalle, pero el cliente no lo ve', async () => {
    const roto = { ejecutar: () => Promise.reject(new Error('conexión perdida con la base')) };
    const { app, lineas } = await crearAppObservada({}, (deps) => ({
      ...deps,
      consultarRastreo: roto as unknown as ConsultarRastreo,
    }));
    const res = await request(app).get('/api/rastreo/AYA-2026-000001');

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('conexión perdida');
    const error = lineas.find((l) => l['mensaje'] === 'error no controlado');
    expect(error).toMatchObject({
      nivel: 'error',
      correlationId: res.headers['x-correlation-id'],
      err: expect.objectContaining({ message: 'conexión perdida con la base' }),
    });
  });
});

describe('Trazas distribuidas', () => {
  it('crea un span de servidor por petición nombrado con la plantilla de la ruta', async () => {
    const { app } = await crearAppObservada();
    await request(app).get('/api/rastreo/AYA-2026-999999');

    const [span] = exportador.getFinishedSpans();
    expect(span?.name).toBe('GET /api/rastreo/:codigo');
    expect(span?.kind).toBe(SpanKind.SERVER);
    expect(span?.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/api/rastreo/:codigo',
      'http.response.status_code': 404,
    });
    expect(JSON.stringify(span?.attributes)).not.toContain('AYA-2026-999999');
  });

  it('continúa la traza que llega en la cabecera W3C traceparent', async () => {
    const { app } = await crearAppObservada();
    await request(app).get('/api/rastreo/AYA-2026-999999').set('traceparent', `00-${TRACE_ID}-00f067aa0ba902b7-01`);

    expect(exportador.getFinishedSpans()[0]?.spanContext().traceId).toBe(TRACE_ID);
  });

  it('la consulta al servicio de DNI aparece como span hijo de la petición', async () => {
    const { app } = await crearAppObservada();
    const auth = await loginComo(app, 'counter.aya');
    exportador.reset();
    await request(app).get('/api/personas/45678912').set(auth);

    const spans = exportador.getFinishedSpans();
    const servidor = spans.find((s) => s.kind === SpanKind.SERVER);
    const dni = spans.find((s) => s.name === 'servicio-dni.consultar');
    expect(dni?.spanContext().traceId).toBe(servidor?.spanContext().traceId);
    expect(JSON.stringify(spans.map((s) => s.attributes))).not.toContain('45678912');
  });

  it('no traza ni registra como info las consultas de /health (el healthcheck de Docker cada 15 s)', async () => {
    const { app, lineas } = await crearAppObservada();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-correlation-id']).toMatch(UUID);
    expect(exportador.getFinishedSpans()).toHaveLength(0);
    expect(lineas.filter((l) => l['mensaje'] === 'petición atendida')).toHaveLength(0);
  });

  it('marca el span con error cuando la respuesta es 5xx', async () => {
    const roto = { ejecutar: () => Promise.reject(new Error('falla')) };
    const { app } = await crearAppObservada({}, (deps) => ({
      ...deps,
      consultarRastreo: roto as unknown as ConsultarRastreo,
    }));
    await request(app).get('/api/rastreo/AYA-2026-000001');

    expect(exportador.getFinishedSpans()[0]?.status.code).toBe(SpanStatusCode.ERROR);
  });
});

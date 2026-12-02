/**
 * Pruebas de integración con un RabbitMQ REAL levantado con Testcontainers.
 * Requieren Docker en ejecución:  npm run test:integracion
 */
import { InMemorySpanExporter, SimpleSpanProcessor, type NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import amqplib from 'amqplib';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/api/app';
import { crearDependencias } from '../../src/api/dependencias';
import type { EventoEnvio } from '../../src/application/eventos';
import type { ManejadorEvento } from '../../src/application/ports';
import { NotificarPorSms } from '../../src/application/use-cases/NotificarPorSms';
import { PASSWORD_DEMO } from '../../src/infrastructure/memoria';
import { ConsumidorRabbitMQ } from '../../src/infrastructure/mensajeria/ConsumidorRabbitMQ';
import { PublicadorRabbitMQ } from '../../src/infrastructure/mensajeria/PublicadorRabbitMQ';
import { TOPOLOGIA } from '../../src/infrastructure/mensajeria/topologia';
import { enSpan, iniciarTrazas } from '../../src/infrastructure/observabilidad/trazas';
import { NotificadorEspia, RelojFalso } from '../helpers/fabricas';

const SECRETO = 'secreto-de-pruebas-con-mas-de-32-caracteres';

let contenedor: StartedRabbitMQContainer;
let url: string;
let admin: amqplib.ChannelModel;
let canalAdmin: amqplib.Channel;
let cerrables: { cerrar(): Promise<void> }[] = [];
const exportador = new InMemorySpanExporter();
let trazas: NodeTracerProvider;

beforeAll(async () => {
  contenedor = await new RabbitMQContainer('rabbitmq:4-management-alpine').start();
  url = contenedor.getAmqpUrl();
  admin = await amqplib.connect(url);
  canalAdmin = await admin.createChannel();
  trazas = iniciarTrazas({ servicio: 'rutapack-pruebas', procesadores: [new SimpleSpanProcessor(exportador)] });
}, 120_000);

afterAll(async () => {
  await admin?.close();
  await contenedor?.stop();
  await trazas?.shutdown();
});

beforeEach(async () => {
  exportador.reset();
  // Al crear el primer publicador se declaran las colas; desde ahí se vacían entre pruebas.
  for (const cola of [TOPOLOGIA.cola, TOPOLOGIA.colaFallidos]) {
    await canalAdmin.purgeQueue(cola).catch(() => undefined);
  }
});

afterEach(async () => {
  await Promise.all(cerrables.map((c) => c.cerrar()));
  cerrables = [];
});

function evento(tipo: 'EnvioRegistrado' = 'EnvioRegistrado', id = crypto.randomUUID()): EventoEnvio {
  return {
    tipo,
    id,
    ocurridoEn: '2026-10-01T14:00:00.000Z',
    codigo: 'AYA-2026-000001',
    agenciaOrigen: 'AYA',
    agenciaDestino: 'LIM',
    celularDestinatario: '987654321',
  };
}

async function publicador(): Promise<PublicadorRabbitMQ> {
  const p = new PublicadorRabbitMQ(url);
  cerrables.push(p);
  await p.esperarConexion();
  return p;
}

async function consumidor(manejador: ManejadorEvento): Promise<ConsumidorRabbitMQ> {
  const c = new ConsumidorRabbitMQ(url, manejador, { reintentos: 1, esperaInicialMs: 10 });
  cerrables.push(c);
  await c.iniciar();
  return c;
}

async function esperarHasta(condicion: () => boolean | Promise<boolean>, ms = 5000): Promise<void> {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error('Tiempo de espera agotado');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const mensajesEn = async (cola: string) => (await canalAdmin.checkQueue(cola)).messageCount;

describe('Mensajería con RabbitMQ', () => {
  it('el consumidor recibe el evento publicado y envía el SMS', async () => {
    const sms = new NotificadorEspia();
    await consumidor(new NotificarPorSms(sms));

    await (await publicador()).publicar(evento());

    await esperarHasta(() => sms.enviados.length === 1);
    expect(sms.enviados[0]).toMatchObject({ celular: '987654321', mensaje: expect.stringContaining('AYA-2026-000001') });
  });

  it('los eventos esperan en la cola si el consumidor está apagado (no se pierden)', async () => {
    await (await publicador()).publicar(evento());
    await esperarHasta(async () => (await mensajesEn(TOPOLOGIA.cola)) === 1);

    const sms = new NotificadorEspia();
    await consumidor(new NotificarPorSms(sms));

    await esperarHasta(() => sms.enviados.length === 1);
    expect(await mensajesEn(TOPOLOGIA.cola)).toBe(0);
  });

  it('si el SMS falla tras los reintentos, el mensaje va a la cola de fallidos', async () => {
    let intentos = 0;
    await consumidor({
      manejar: async () => {
        intentos++;
        throw new Error('Proveedor de SMS caído');
      },
    });

    await (await publicador()).publicar(evento());

    await esperarHasta(async () => (await mensajesEn(TOPOLOGIA.colaFallidos)) === 1);
    expect(intentos).toBe(2); // intento original + 1 reintento
    expect(await mensajesEn(TOPOLOGIA.cola)).toBe(0);
  });

  it('un mensaje mal formado va directo a la cola de fallidos sin llamar al manejador', async () => {
    let llamadas = 0;
    await consumidor({ manejar: async () => void llamadas++ });
    await publicador(); // asegura la topología

    canalAdmin.publish(TOPOLOGIA.exchange, 'EnvioRegistrado', Buffer.from('{no es json'));

    await esperarHasta(async () => (await mensajesEn(TOPOLOGIA.colaFallidos)) === 1);
    expect(llamadas).toBe(0);
  });

  it('un evento repetido (mismo id) se procesa una sola vez', async () => {
    const sms = new NotificadorEspia();
    await consumidor(new NotificarPorSms(sms));
    const p = await publicador();
    const repetido = evento('EnvioRegistrado', '11111111-2222-4333-8444-555555555555');

    await p.publicar(repetido);
    await p.publicar(repetido);
    await p.publicar(evento());

    await esperarHasta(() => sms.enviados.length === 2);
    await new Promise((r) => setTimeout(r, 200));
    expect(sms.enviados).toHaveLength(2);
  });

  it('la traza continúa del publicador al consumidor (cabecera traceparent)', async () => {
    const sms = new NotificadorEspia();
    await consumidor(new NotificarPorSms(sms));
    const p = await publicador();

    const traceId = await enSpan('peticion-http', async (span) => {
      await p.publicar(evento());
      return span.spanContext().traceId;
    });

    await esperarHasta(() => exportador.getFinishedSpans().some((s) => s.name === 'rabbitmq.procesar EnvioRegistrado'));
    const procesado = exportador.getFinishedSpans().find((s) => s.name === 'rabbitmq.procesar EnvioRegistrado');
    expect(procesado?.spanContext().traceId).toBe(traceId);
  });
});

describe('API con RabbitMQ', () => {
  it('registrar un envío publica el evento y el consumidor envía el SMS', async () => {
    const sms = new NotificadorEspia();
    await consumidor(new NotificarPorSms(sms));
    const deps = await crearDependencias({ jwtSecreto: SECRETO, reloj: new RelojFalso(), rabbitmqUrl: url });
    cerrables.push({ cerrar: () => deps.cerrar() });
    const app = crearApp(deps, { rastreoLimitePorMinuto: 100 });

    await esperarHasta(async () => (await request(app).get('/health')).body.dependencias.mensajeria === 'CONECTADA');
    const login = await request(app).post('/api/auth/login').send({ usuario: 'counter.aya', password: PASSWORD_DEMO });
    const registro = await request(app)
      .post('/api/envios')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({
        remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
        destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
        agenciaDestino: 'LIM',
        paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
        modalidad: 'RECOJO_EN_AGENCIA',
        formaPago: 'PAGADO',
      });

    expect(registro.status).toBe(201);
    await esperarHasta(() => sms.enviados.length === 1);
    expect(sms.enviados[0]?.mensaje).toContain(registro.body.codigo);
  });
});

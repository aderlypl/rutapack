import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/api/app';
import { crearDependencias, type OpcionesDependencias } from '../../src/api/dependencias';
import { PASSWORD_DEMO } from '../../src/infrastructure/memoria';
import { RelojFalso } from '../helpers/fabricas';

const SECRETO = 'secreto-de-pruebas-con-mas-de-32-caracteres';

const ENVIO_VALIDO = {
  remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
  destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
  agenciaDestino: 'LIM',
  paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
  modalidad: 'RECOJO_EN_AGENCIA',
  formaPago: 'PAGADO',
};

const silencio = () => {};

async function crearAppDePrueba(
  rastreoLimitePorMinuto = 100,
  opciones: Partial<OpcionesDependencias> = {},
  proxiesDeConfianza = 0,
): Promise<{ app: Express; reloj: RelojFalso }> {
  const reloj = new RelojFalso();
  const deps = await crearDependencias({
    jwtSecreto: SECRETO,
    reloj,
    advertir: silencio,
    mostrarSms: silencio,
    ...opciones,
  });
  return { app: crearApp(deps, { rastreoLimitePorMinuto, proxiesDeConfianza }), reloj };
}

async function loginComo(app: Express, usuario: string): Promise<Record<string, string>> {
  const res = await request(app).post('/api/auth/login').send({ usuario, password: PASSWORD_DEMO });
  return { Authorization: `Bearer ${res.body.token}` };
}

describe('API REST', () => {
  let app: Express;
  let reloj: RelojFalso;
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    ({ app, reloj } = await crearAppDePrueba());
    for (const usuario of ['counter.aya', 'almacen.aya', 'counter.lim', 'almacen.lim', 'admin']) {
      const res = await request(app).post('/api/auth/login').send({ usuario, password: PASSWORD_DEMO });
      tokens[usuario] = res.body.token;
    }
  });

  const como = (usuario: string) => ({ Authorization: `Bearer ${tokens[usuario]}` });

  async function registrarEnvio(): Promise<{ codigo: string; claveRecojo: string }> {
    const res = await request(app).post('/api/envios').set(como('counter.aya')).send(ENVIO_VALIDO);
    expect(res.status).toBe(201);
    return res.body;
  }

  async function mover(codigo: string, usuario: string, estado: string) {
    reloj.avanzarHoras(6);
    return request(app).post(`/api/envios/${codigo}/movimientos`).set(como(usuario)).send({ estado });
  }

  describe('salud y documentación', () => {
    it('GET /health responde ok con los circuitos cerrados', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        estado: 'ok',
        dependencias: { servicioDni: 'CERRADO', servicioSms: 'CERRADO', smsPendientes: 0, baseDatos: 'EN_MEMORIA', mensajeria: 'EN_PROCESO' },
      });
    });

    it('publica la especificación OpenAPI', async () => {
      const res = await request(app).get('/openapi.json');
      expect(res.body.openapi).toBe('3.0.3');
      expect(Object.keys(res.body.paths)).toContain('/api/rastreo/{codigo}');
    });

    it('incluye cabeceras de seguridad (helmet)', async () => {
      const res = await request(app).get('/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('responde 404 en formato JSON para rutas inexistentes', async () => {
      const res = await request(app).get('/api/no-existe');
      expect(res.status).toBe(404);
      expect(res.body.error.codigo).toBe('RUTA_NO_ENCONTRADA');
    });
  });

  describe('autenticación', () => {
    it('devuelve token y datos del usuario con credenciales correctas', async () => {
      const res = await request(app).post('/api/auth/login').send({ usuario: 'counter.aya', password: PASSWORD_DEMO });
      expect(res.status).toBe(200);
      expect(res.body.token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
      expect(res.body.usuario).toEqual({ usuario: 'counter.aya', nombre: 'Counter Ayacucho', rol: 'COUNTER', agencia: 'AYA' });
    });

    it('da el mismo error para usuario inexistente y contraseña incorrecta', async () => {
      const malPassword = await request(app).post('/api/auth/login').send({ usuario: 'counter.aya', password: 'x' });
      const noExiste = await request(app).post('/api/auth/login').send({ usuario: 'nadie', password: 'x' });
      expect(malPassword.status).toBe(401);
      expect(noExiste.status).toBe(401);
      expect(malPassword.body).toEqual(noExiste.body);
    });

    it('rechaza peticiones sin token (401)', async () => {
      const res = await request(app).post('/api/envios').send(ENVIO_VALIDO);
      expect(res.status).toBe(401);
      expect(res.body.error.codigo).toBe('TOKEN_REQUERIDO');
    });

    it('rechaza un token manipulado (401)', async () => {
      const manipulado = `${tokens['counter.aya']!.slice(0, -3)}abc`;
      const res = await request(app).post('/api/envios').set({ Authorization: `Bearer ${manipulado}` }).send(ENVIO_VALIDO);
      expect(res.status).toBe(401);
      expect(res.body.error.codigo).toBe('TOKEN_INVALIDO');
    });
  });

  describe('autorización por roles', () => {
    it('almacén no puede registrar envíos (403)', async () => {
      const res = await request(app).post('/api/envios').set(como('almacen.aya')).send(ENVIO_VALIDO);
      expect(res.status).toBe(403);
      expect(res.body.error.codigo).toBe('ROL_NO_PERMITIDO');
    });

    it('counter no puede registrar movimientos (403)', async () => {
      const { codigo } = await registrarEnvio();
      const res = await mover(codigo, 'counter.aya', 'EN_ALMACEN_ORIGEN');
      expect(res.status).toBe(403);
    });

    it('admin puede hacer cualquier operación', async () => {
      const res = await request(app).post('/api/envios').set(como('admin')).send(ENVIO_VALIDO);
      expect(res.status).toBe(201);
    });
  });

  describe('validación de entrada', () => {
    it('responde 400 con el detalle de cada campo inválido', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.aya'))
        .send({ ...ENVIO_VALIDO, destinatario: { ...ENVIO_VALIDO.destinatario, dni: '123' } });
      expect(res.status).toBe(400);
      expect(res.body.error.codigo).toBe('VALIDACION');
      expect(res.body.error.detalles).toContainEqual({ campo: 'destinatario.dni', mensaje: 'Debe tener 8 dígitos' });
    });

    it('rechaza campos no permitidos como agenciaOrigen o tarifa (mass assignment)', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.aya'))
        .send({ ...ENVIO_VALIDO, agenciaOrigen: 'CUS', tarifa: 0 });
      expect(res.status).toBe(400);
    });

    it('explica en español también los errores de validación genéricos', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.aya'))
        .send({ ...ENVIO_VALIDO, remitente: { ...ENVIO_VALIDO.remitente, nombre: 'A' }, agenciaOrigen: 'CUS' });
      expect(res.status).toBe(400);
      const mensajes = res.body.error.detalles.map((d: { mensaje: string }) => d.mensaje).join(' | ');
      expect(mensajes).toMatch(/Demasiado pequeño/);
      expect(mensajes).toMatch(/Llave desconocida: "agenciaOrigen"/);
      expect(mensajes).not.toMatch(/Too small|Unrecognized/);
    });

    it('responde 400 si el cuerpo no es JSON válido', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.aya'))
        .set('Content-Type', 'application/json')
        .send('{"roto":');
      expect(res.status).toBe(400);
      expect(res.body.error.codigo).toBe('JSON_INVALIDO');
    });

    it('responde 400 si el código de rastreo tiene formato inválido', async () => {
      const res = await request(app).get('/api/rastreo/abc');
      expect(res.status).toBe(400);
      expect(res.body.error.codigo).toBe('CODIGO_INVALIDO');
    });
  });

  describe('flujo completo por HTTP', () => {
    it('registro → movimientos entre agencias → recojo → rastreo público', async () => {
      const registro = await request(app).post('/api/envios').set(como('counter.aya')).send(ENVIO_VALIDO);
      expect(registro.status).toBe(201);
      expect(registro.headers['location']).toBe(`/api/rastreo/${registro.body.codigo}`);
      expect(registro.body).toMatchObject({ estado: 'REGISTRADO', tarifa: 19, pesoFacturableKg: 3 });
      const { codigo, claveRecojo } = registro.body;

      expect((await mover(codigo, 'almacen.aya', 'EN_ALMACEN_ORIGEN')).status).toBe(201);
      expect((await mover(codigo, 'almacen.aya', 'EN_TRANSITO')).status).toBe(201);
      expect((await mover(codigo, 'almacen.lim', 'EN_ALMACEN_DESTINO')).status).toBe(201);
      expect((await mover(codigo, 'almacen.lim', 'DISPONIBLE_PARA_RECOJO')).status).toBe(201);

      const claveIncorrecta = claveRecojo === '0000' ? '1111' : '0000';
      const fallida = await request(app)
        .post(`/api/envios/${codigo}/entrega`)
        .set(como('counter.lim'))
        .send({ dni: '71234567', nombre: 'Luis Pérez Rojas', clave: claveIncorrecta });
      expect(fallida.status).toBe(422);
      expect(fallida.body.error.codigo).toBe('CLAVE_INCORRECTA');

      reloj.avanzarHoras(2);
      const entrega = await request(app)
        .post(`/api/envios/${codigo}/entrega`)
        .set(como('counter.lim'))
        .send({ dni: '71234567', nombre: 'Luis Pérez Rojas', clave: claveRecojo });
      expect(entrega.status).toBe(200);
      expect(entrega.body).toMatchObject({ recibidoPor: 'Luis Pérez Rojas', esDestinatario: true });

      const rastreo = await request(app).get(`/api/rastreo/${codigo}`);
      expect(rastreo.status).toBe(200);
      expect(rastreo.body.estado).toBe('ENTREGADO');
      expect(rastreo.body.eventos.map((e: { agencia: string }) => e.agencia)).toEqual(['AYA', 'AYA', 'AYA', 'LIM', 'LIM', 'LIM']);
    });

    it('la agencia de origen se toma del usuario, no del cuerpo', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.lim'))
        .send({ ...ENVIO_VALIDO, agenciaDestino: 'AYA' });
      expect(res.status).toBe(201);
      expect(res.body.codigo).toMatch(/^LIM-/);
    });

    it('responde 409 si se intenta saltar un estado', async () => {
      const { codigo } = await registrarEnvio();
      const res = await mover(codigo, 'almacen.aya', 'EN_TRANSITO');
      expect(res.status).toBe(409);
      expect(res.body.error.codigo).toBe('TRANSICION_INVALIDA');
    });

    it('responde 404 para un envío inexistente', async () => {
      const res = await request(app).get('/api/rastreo/AYA-2026-999999');
      expect(res.status).toBe(404);
      expect(res.body.error.codigo).toBe('ENVIO_NO_ENCONTRADO');
    });

    it('responde 404 si no hay servicio a la agencia destino', async () => {
      const res = await request(app)
        .post('/api/envios')
        .set(como('counter.aya'))
        .send({ ...ENVIO_VALIDO, agenciaDestino: 'PIU' });
      expect(res.status).toBe(404);
      expect(res.body.error.codigo).toBe('RUTA_NO_DISPONIBLE');
    });
  });
});

describe('Consulta de DNI con resiliencia', () => {
  it('autocompleta el nombre cuando el servicio responde', async () => {
    const { app } = await crearAppDePrueba();
    const res = await request(app).get('/api/personas/71234567').set(await loginComo(app, 'counter.aya'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ dni: '71234567', encontrado: true, nombre: 'Luis Pérez Rojas' });
  });

  it('solo el counter (o admin) puede consultar DNI', async () => {
    const { app } = await crearAppDePrueba();
    const res = await request(app).get('/api/personas/71234567').set(await loginComo(app, 'almacen.aya'));
    expect(res.status).toBe(403);
  });

  it('responde 400 si el DNI tiene formato inválido', async () => {
    const { app } = await crearAppDePrueba();
    const res = await request(app).get('/api/personas/12ab').set(await loginComo(app, 'counter.aya'));
    expect(res.status).toBe(400);
    expect(res.body.error.codigo).toBe('DNI_INVALIDO');
  });

  it('con el servicio caído: pide ingreso manual, abre el circuito y la API sigue operando', async () => {
    const { app } = await crearAppDePrueba(100, {
      servicioDni: { probabilidadFalla: 1, latenciaMs: 0 },
      resiliencia: { reintentos: 1, esperaInicialMs: 1, timeoutMs: 50, fallasParaAbrir: 2, abiertoDuranteMs: 60_000 },
    });
    const counter = await loginComo(app, 'counter.aya');

    const consulta = await request(app).get('/api/personas/71234567').set(counter);
    expect(consulta.status).toBe(200);
    expect(consulta.body).toMatchObject({ encontrado: false, servicioDisponible: false });

    const salud = await request(app).get('/health');
    expect(salud.body.estado).toBe('degradado');
    expect(salud.body.dependencias.servicioDni).toBe('ABIERTO');

    // El registro de envíos no depende del servicio de DNI.
    const registro = await request(app).post('/api/envios').set(counter).send(ENVIO_VALIDO);
    expect(registro.status).toBe(201);
  });

  it('con el proveedor de SMS caído el envío se registra y el SMS queda pendiente', async () => {
    const { app } = await crearAppDePrueba(100, {
      servicioSms: { probabilidadFalla: 1, latenciaMs: 0 },
      resiliencia: { reintentos: 0, esperaInicialMs: 1, timeoutMs: 50, fallasParaAbrir: 5, abiertoDuranteMs: 60_000 },
    });
    const registro = await request(app).post('/api/envios').set(await loginComo(app, 'counter.aya')).send(ENVIO_VALIDO);
    expect(registro.status).toBe(201);

    await new Promise((r) => setTimeout(r, 20)); // el SMS se envía en segundo plano
    const salud = await request(app).get('/health');
    expect(salud.body.dependencias.smsPendientes).toBe(1);
  });
});

describe('Límite de peticiones en el rastreo público', () => {
  it('responde 429 al superar el límite por minuto', async () => {
    const { app } = await crearAppDePrueba(2);
    const codigo = '/api/rastreo/AYA-2026-000001';

    expect((await request(app).get(codigo)).status).toBe(404);
    expect((await request(app).get(codigo)).status).toBe(404);
    const bloqueada = await request(app).get(codigo);

    expect(bloqueada.status).toBe(429);
    expect(bloqueada.body.error.codigo).toBe('DEMASIADAS_PETICIONES');
  });

  it('detrás de un proxy de confianza (nube) cuenta el límite por la IP real de cada cliente', async () => {
    const { app } = await crearAppDePrueba(1, {}, 1);
    const codigo = '/api/rastreo/AYA-2026-000001';
    const desde = (ip: string) => request(app).get(codigo).set('X-Forwarded-For', ip);

    expect((await desde('200.48.1.10')).status).toBe(404);
    expect((await desde('200.48.1.10')).status).toBe(429);
    // Otro cliente detrás del mismo proxy no queda bloqueado por el primero.
    expect((await desde('190.12.7.33')).status).toBe(404);
  });

  it('sin proxy de confianza ignora X-Forwarded-For (un cliente no puede falsear su IP)', async () => {
    const { app } = await crearAppDePrueba(1);
    const codigo = '/api/rastreo/AYA-2026-000001';

    expect((await request(app).get(codigo).set('X-Forwarded-For', '1.1.1.1')).status).toBe(404);
    expect((await request(app).get(codigo).set('X-Forwarded-For', '2.2.2.2')).status).toBe(429);
  });
});

/**
 * Pruebas de integración con una base de datos PostgreSQL REAL, levantada en un
 * contenedor desechable con Testcontainers. Requieren Docker en ejecución.
 *   npm run test:integracion
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/api/app';
import { crearDependencias } from '../../src/api/dependencias';
import { ConflictoError } from '../../src/application/errors';
import { EstadoEnvio } from '../../src/domain/envio/EstadoEnvio';
import { CodigoRastreo } from '../../src/domain/value-objects/CodigoRastreo';
import { PASSWORD_DEMO } from '../../src/infrastructure/memoria';
import { EnvioRepositoryPostgres } from '../../src/infrastructure/postgres/EnvioRepositoryPostgres';
import { GeneradorCodigoPostgres } from '../../src/infrastructure/postgres/GeneradorCodigoPostgres';
import { aplicarMigraciones, MIGRACIONES } from '../../src/infrastructure/postgres/migraciones';
import { CLAVE, crearEnvio, DNI_DESTINATARIO, horasDespues, llevarHastaDisponible, RelojFalso } from '../helpers/fabricas';

const SECRETO = 'secreto-de-pruebas-con-mas-de-32-caracteres';

let contenedor: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  contenedor = await new PostgreSqlContainer('postgres:17-alpine').start();
  pool = new pg.Pool({ connectionString: contenedor.getConnectionUri() });
  await aplicarMigraciones(pool);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await contenedor?.stop();
});

beforeEach(async () => {
  await pool.query('TRUNCATE envios, eventos_rastreo, correlativos');
});

describe('Migraciones', () => {
  it('crean las tablas y quedan registradas', async () => {
    const { rows } = await pool.query<{ version: number }>('SELECT version FROM migraciones ORDER BY version');
    expect(rows.map((r) => r.version)).toEqual(MIGRACIONES.map((m) => m.version));
  });

  it('son idempotentes: volver a ejecutarlas no aplica nada', async () => {
    expect(await aplicarMigraciones(pool)).toEqual([]);
  });
});

describe('EnvioRepositoryPostgres', () => {
  it('guarda y recupera un envío con todos sus datos', async () => {
    const repo = new EnvioRepositoryPostgres(pool);
    const envio = crearEnvio();
    await repo.guardar(envio);

    const leido = await repo.buscarPorCodigo(envio.codigo);

    expect(leido?.instantanea()).toEqual(envio.instantanea());
  });

  it('devuelve null si el código no existe', async () => {
    const repo = new EnvioRepositoryPostgres(pool);
    expect(await repo.buscarPorCodigo(CodigoRastreo.desde('AYA-2026-999999'))).toBeNull();
  });

  it('agrega los nuevos movimientos y la entrega sin duplicar el historial', async () => {
    const repo = new EnvioRepositoryPostgres(pool);
    await repo.guardar(crearEnvio());

    const envio = await repo.buscarPorCodigo(CodigoRastreo.desde('AYA-2026-000001'));
    if (!envio) throw new Error('no encontrado');
    const disponible = llevarHastaDisponible(envio);
    await repo.guardar(envio);
    envio.entregar({ dni: DNI_DESTINATARIO, nombre: 'Luis Pérez', clave: CLAVE, fechaHora: disponible, agente: 'c' });
    await repo.guardar(envio);

    const final = await new EnvioRepositoryPostgres(pool).buscarPorCodigo(envio.codigo);
    expect(final?.estado).toBe(EstadoEnvio.ENTREGADO);
    expect(final?.historial).toHaveLength(6);
    expect(final?.entrega).toEqual(envio.entrega);
    const { rows } = await pool.query('SELECT count(*)::int AS total FROM eventos_rastreo');
    expect(rows[0].total).toBe(6);
  });

  it('detecta dos usuarios modificando el mismo envío a la vez (concurrencia optimista)', async () => {
    const repo = new EnvioRepositoryPostgres(pool);
    await repo.guardar(crearEnvio());
    const codigo = CodigoRastreo.desde('AYA-2026-000001');
    const copiaA = await repo.buscarPorCodigo(codigo);
    const copiaB = await repo.buscarPorCodigo(codigo);
    if (!copiaA || !copiaB) throw new Error('no encontrado');

    const fecha = horasDespues(copiaA.fechaHoraRegistro, 1);
    copiaA.registrarMovimiento({ estado: EstadoEnvio.EN_ALMACEN_ORIGEN, agencia: 'AYA', fechaHora: fecha, responsable: 'a' });
    copiaB.registrarMovimiento({ estado: EstadoEnvio.EN_ALMACEN_ORIGEN, agencia: 'AYA', fechaHora: fecha, responsable: 'b' });
    await repo.guardar(copiaA);

    await expect(repo.guardar(copiaB)).rejects.toBeInstanceOf(ConflictoError);
    const final = await repo.buscarPorCodigo(codigo);
    expect(final?.historial.at(-1)?.responsable).toBe('a');
  });

  it('no permite registrar dos veces el mismo código', async () => {
    const repo = new EnvioRepositoryPostgres(pool);
    await repo.guardar(crearEnvio());
    await expect(repo.guardar(crearEnvio())).rejects.toBeInstanceOf(ConflictoError);
  });
});

describe('GeneradorCodigoPostgres', () => {
  it('genera correlativos por agencia y año', async () => {
    const generador = new GeneradorCodigoPostgres(pool);
    const fecha = new Date('2026-10-01T12:00:00-05:00');

    expect((await generador.generar('AYA', fecha)).valor).toBe('AYA-2026-000001');
    expect((await generador.generar('AYA', fecha)).valor).toBe('AYA-2026-000002');
    expect((await generador.generar('LIM', fecha)).valor).toBe('LIM-2026-000001');
  });

  it('no repite códigos con peticiones simultáneas', async () => {
    const generador = new GeneradorCodigoPostgres(pool);
    const fecha = new Date('2026-10-01T12:00:00-05:00');

    const codigos = await Promise.all(Array.from({ length: 25 }, () => generador.generar('AYA', fecha)));

    expect(new Set(codigos.map((c) => c.valor)).size).toBe(25);
  });
});

describe('API con PostgreSQL', () => {
  async function iniciarApi() {
    const deps = await crearDependencias({ jwtSecreto: SECRETO, reloj: new RelojFalso(), pool, mostrarSms: () => {} });
    return crearApp(deps, { rastreoLimitePorMinuto: 100 });
  }

  it('un envío registrado sigue disponible después de reiniciar el servidor', async () => {
    const antes = await iniciarApi();
    const login = await request(antes)
      .post('/api/auth/login')
      .send({ usuario: 'counter.aya', password: PASSWORD_DEMO });
    const registro = await request(antes)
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

    // "Reinicio": una app nueva, sin nada en memoria, sobre la misma base de datos.
    const despues = await iniciarApi();
    const rastreo = await request(despues).get(`/api/rastreo/${registro.body.codigo}`);

    expect(rastreo.status).toBe(200);
    expect(rastreo.body.estado).toBe('REGISTRADO');
  });

  it('el health check informa que la base de datos está disponible', async () => {
    const res = await request(await iniciarApi()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.dependencias.baseDatos).toBe('DISPONIBLE');
  });

  it('si la base de datos cae, el health check responde 503', async () => {
    const poolCaido = new pg.Pool({ connectionString: 'postgres://x:y@127.0.0.1:1/nada', connectionTimeoutMillis: 500 });
    const deps = await crearDependencias({ jwtSecreto: SECRETO, pool: poolCaido });
    const res = await request(crearApp(deps, { rastreoLimitePorMinuto: 100 })).get('/health');
    await poolCaido.end();

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ estado: 'caido', dependencias: { baseDatos: 'NO_DISPONIBLE' } });
  });
});

/**
 * Prueba de carga del rastreo público con k6.
 *
 * Simula clientes que consultan el estado de sus envíos, como haría la página web
 * pública. Antes de empezar registra envíos reales (y les agrega movimientos) para que
 * las consultas lean datos de PostgreSQL con historial.
 *
 *   npm run carga               perfil completo (~3 min, hasta 100 usuarios simultáneos)
 *   PERFIL=ci npm run carga     perfil corto para el pipeline (~35 s, 20 usuarios)
 *   PERFIL=estres npm run carga sube las peticiones por segundo hasta encontrar el límite
 *   PERFIL=tasa TASA=400 npm run carga  mantiene 400 peticiones/s durante 30 s (medir capacidad)
 *
 * La prueba FALLA (código de salida distinto de 0) si no se cumplen los umbrales.
 */
import { check, sleep } from 'k6';
import http from 'k6/http';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PERFIL = __ENV.PERFIL || 'completo';
const ENVIOS_DE_PRUEBA = 20;
const PASSWORD_DEMO = 'rutapack123';
const RUTA = 'GET /api/rastreo/:codigo';

const ETAPAS = {
  // Sube de a poco, se mantiene y luego duplica la carga para ver cómo responde.
  completo: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 50 },
    { duration: '30s', target: 100 },
    { duration: '45s', target: 100 },
    { duration: '15s', target: 0 },
  ],
  ci: [
    { duration: '10s', target: 20 },
    { duration: '20s', target: 20 },
    { duration: '5s', target: 0 },
  ],
};

const ESCENARIO_USUARIOS = {
  executor: 'ramping-vus',
  startVUs: 0,
  stages: ETAPAS[PERFIL],
  gracefulRampDown: '10s',
};

// Estrés: en lugar de usuarios con pausas, fija cuántas peticiones por segundo llegan
// y las va subiendo (hasta 1500/s) para ver dónde empieza a degradarse.
const ESCENARIO_ESTRES = {
  executor: 'ramping-arrival-rate',
  startRate: 50,
  timeUnit: '1s',
  preAllocatedVUs: 100,
  maxVUs: 1000,
  stages: [
    { duration: '30s', target: 250 },
    { duration: '30s', target: 500 },
    { duration: '30s', target: 1000 },
    { duration: '30s', target: 1500 },
    { duration: '10s', target: 0 },
  ],
};

// Tasa fija: TASA peticiones por segundo durante 30 s.
const ESCENARIO_TASA = {
  executor: 'constant-arrival-rate',
  rate: Number(__ENV.TASA || 300),
  timeUnit: '1s',
  duration: '30s',
  preAllocatedVUs: 100,
  maxVUs: 1000,
};

const ESCENARIOS = { estres: ESCENARIO_ESTRES, tasa: ESCENARIO_TASA };

export const options = {
  scenarios: { rastreo_publico: ESCENARIOS[PERFIL] || ESCENARIO_USUARIOS },
  // Criterios de aceptación de la HU-14. Solo miden las consultas de rastreo
  // (no el login ni los registros que se hacen en la preparación).
  thresholds: {
    [`http_req_duration{name:${RUTA}}`]: ['p(95)<500', 'p(99)<1000'],
    [`http_req_failed{name:${RUTA}}`]: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

function iniciarSesion(usuario) {
  const res = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify({ usuario, password: PASSWORD_DEMO }), {
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.status !== 200) throw new Error(`No se pudo iniciar sesión como ${usuario}: ${res.status}`);
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${res.json('token')}` };
}

/** Se ejecuta una sola vez: prepara envíos reales para consultar. */
export function setup() {
  const salud = http.get(`${BASE_URL}/health`);
  if (salud.status !== 200) throw new Error(`La API no está saludable: ${salud.status} ${salud.body}`);

  const counter = iniciarSesion('counter.aya');
  const almacen = iniciarSesion('almacen.aya');
  const codigos = [];

  for (let i = 0; i < ENVIOS_DE_PRUEBA; i++) {
    const registro = http.post(
      `${BASE_URL}/api/envios`,
      JSON.stringify({
        remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
        destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
        agenciaDestino: 'LIM',
        paquete: {
          tipo: 'PAQUETE',
          pesoKg: 1 + (i % 10),
          dimensiones: { largo: 30, ancho: 20, alto: 10 },
          descripcion: `Prueba de carga ${i + 1}`,
        },
        modalidad: 'RECOJO_EN_AGENCIA',
        formaPago: 'PAGADO',
      }),
      { headers: counter },
    );
    if (registro.status !== 201) throw new Error(`No se pudo registrar: ${registro.status} ${registro.body}`);
    const codigo = registro.json('codigo');
    codigos.push(codigo);

    // La mitad con historial más largo, como envíos ya en camino.
    if (i % 2 === 0) {
      for (const estado of ['EN_ALMACEN_ORIGEN', 'EN_TRANSITO']) {
        http.post(`${BASE_URL}/api/envios/${codigo}/movimientos`, JSON.stringify({ estado }), { headers: almacen });
      }
    }
  }
  return { codigos };
}

/** Cada usuario virtual repite esto: consultar un envío y "leer" el resultado. */
export default function ({ codigos }) {
  const codigo = codigos[Math.floor(Math.random() * codigos.length)];
  const res = http.get(`${BASE_URL}/api/rastreo/${codigo}`, { tags: { name: RUTA } });

  check(res, {
    'responde 200': (r) => r.status === 200,
    'devuelve el envío consultado': (r) => r.status === 200 && r.json('codigo') === codigo,
    'no expone el DNI del destinatario': (r) => !r.body.includes('71234567'),
  });

  // Tiempo de lectura de una persona (0.5 a 1.5 s). En estrés y tasa fija no hay pausas.
  if (!ESCENARIOS[PERFIL]) sleep(0.5 + Math.random());
}

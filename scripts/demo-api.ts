/**
 * Demo de extremo a extremo contra la API en ejecución (npm run demo:api).
 *
 * Recorre el ciclo completo de un envío Ayacucho → Lima con los usuarios de cada rol:
 * registro en el counter, movimientos en ambos almacenes, un intento de entrega con clave
 * incorrecta (rechazado) y la entrega correcta. Muestra el rastreo público al principio y
 * al final, y el ID de correlación de cada paso para buscarlo en los logs y en Jaeger.
 *
 *   npm run demo:api                     contra http://localhost:3000
 *   PAUSA=1 npm run demo:api             espera Enter entre pasos (para explicar en vivo)
 *   BASE_URL=http://otra:3000 npm run demo:api
 *
 * En PowerShell: $env:PAUSA="1"; npm run demo:api
 */
import { createInterface } from 'node:readline/promises';

const BASE_URL = (process.env['BASE_URL'] ?? 'http://localhost:3000').replace(/\/+$/, '');
const PASSWORD = process.env['DEMO_PASSWORD'] ?? 'rutapack123';
const PAUSA = process.env['PAUSA'] === '1';

const color = (codigo: number) => (texto: string) => `\x1b[${codigo}m${texto}\x1b[0m`;
const verde = color(32);
const rojo = color(31);
const gris = color(90);
const negrita = color(1);
const cian = color(36);

interface Respuesta {
  estado: number;
  cuerpo: Record<string, unknown>;
  correlacion: string;
}

let paso = 0;
/** Con RabbitMQ los SMS los envía el worker; sin él (modo desarrollo), la propia API. */
let conRabbit = true;
const viaEventos = (evento: string, sms: string) =>
  gris(conRabbit ? `   → evento ${evento} publicado en RabbitMQ: el worker envía ${sms}` : `   → evento ${evento}: la API envía ${sms} (sin RabbitMQ)`);

async function pausar(): Promise<void> {
  if (!PAUSA) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(gris('   (Enter para continuar) '));
  rl.close();
}

async function titulo(texto: string): Promise<void> {
  paso += 1;
  console.log(`\n${negrita(cian(`${paso}. ${texto}`))}`);
}

async function llamar(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown, token?: string): Promise<Respuesta> {
  const cabeceras: Record<string, string> = {};
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  if (token) cabeceras['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  const respuesta = {
    estado: res.status,
    cuerpo: texto ? (JSON.parse(texto) as Record<string, unknown>) : {},
    correlacion: res.headers.get('x-correlation-id') ?? '-',
  };
  const marca = res.ok ? verde(`${res.status}`) : rojo(`${res.status}`);
  console.log(`   ${gris(`${metodo} ${ruta}`)} → ${marca}  ${gris(`X-Correlation-Id: ${respuesta.correlacion}`)}`);
  return respuesta;
}

function exigir(respuesta: Respuesta, esperado: number, que: string): void {
  if (respuesta.estado !== esperado) {
    console.error(rojo(`\n✖ ${que}: se esperaba ${esperado} y llegó ${respuesta.estado}`));
    console.error(JSON.stringify(respuesta.cuerpo, null, 2));
    process.exit(1);
  }
}

async function iniciarSesion(usuario: string): Promise<string> {
  const r = await llamar('POST', '/api/auth/login', { usuario, password: PASSWORD });
  exigir(r, 200, `Login de ${usuario}`);
  console.log(`   Sesión iniciada como ${negrita(usuario)}`);
  return String(r.cuerpo['token']);
}

async function mover(codigo: string, estado: string, token: string, observacion: string): Promise<void> {
  const r = await llamar('POST', `/api/envios/${codigo}/movimientos`, { estado, observacion }, token);
  exigir(r, 201, `Movimiento ${estado}`);
  console.log(`   Estado: ${negrita(estado)} ${gris(`(${observacion})`)}`);
}

async function mostrarRastreo(codigo: string): Promise<void> {
  const r = await llamar('GET', `/api/rastreo/${codigo}`);
  exigir(r, 200, 'Rastreo público');
  const eventos = r.cuerpo['eventos'] as { estado: string; agencia: string; fechaHora: string }[];
  console.log(`   ${negrita(String(r.cuerpo['codigo']))}  ${r.cuerpo['origen']} → ${r.cuerpo['destino']}  ` +
    `destinatario: ${r.cuerpo['destinatario']}  estado: ${negrita(String(r.cuerpo['estado']))}`);
  for (const e of eventos) {
    const hora = new Date(e.fechaHora).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'medium' });
    console.log(`     ${gris(hora)}  ${e.agencia}  ${e.estado}`);
  }
  console.log(gris('   (sin DNI, celulares ni clave: solo las iniciales del destinatario)'));
}

async function main(): Promise<void> {
  console.log(negrita(`RutaPack — demo de extremo a extremo contra ${BASE_URL}`));

  await titulo('Estado del sistema');
  const salud = await llamar('GET', '/health').catch(() => null);
  if (!salud) {
    console.error(rojo(`\n✖ La API no responde en ${BASE_URL}. ¿Está encendida? (docker compose up -d)`));
    process.exit(1);
  }
  console.log(`   ${JSON.stringify(salud.cuerpo)}`);
  conRabbit = (salud.cuerpo['dependencias'] as Record<string, unknown> | undefined)?.['mensajeria'] !== 'EN_PROCESO';
  await pausar();

  await titulo('Counter de Ayacucho registra un envío a Lima');
  const counterAya = await iniciarSesion('counter.aya');
  const registro = await llamar('POST', '/api/envios', {
    remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
    destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
    agenciaDestino: 'LIM',
    paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
    servicio: 'ESTANDAR',
    modalidad: 'RECOJO_EN_AGENCIA',
    formaPago: 'PAGADO',
  }, counterAya);
  exigir(registro, 201, 'Registro del envío');
  const codigo = String(registro.cuerpo['codigo']);
  const clave = String(registro.cuerpo['claveRecojo']);
  console.log(`   Código de rastreo: ${negrita(codigo)}   clave de recojo: ${negrita(clave)}   ` +
    `tarifa: S/ ${registro.cuerpo['tarifa']} (${registro.cuerpo['pesoFacturableKg']} kg facturables)`);
  console.log(viaEventos('EnvioRegistrado', 'el SMS con el código al destinatario'));
  await pausar();

  await titulo('Cualquier persona consulta el rastreo público');
  await mostrarRastreo(codigo);
  await pausar();

  await titulo('Almacén de Ayacucho: recibe y despacha');
  const almacenAya = await iniciarSesion('almacen.aya');
  await mover(codigo, 'EN_ALMACEN_ORIGEN', almacenAya, 'Recibido en el almacén de Ayacucho');
  await mover(codigo, 'EN_TRANSITO', almacenAya, 'Salió en el bus de las 20:00');
  await pausar();

  await titulo('Almacén de Lima: recibe y deja disponible para recojo');
  const almacenLim = await iniciarSesion('almacen.lim');
  await mover(codigo, 'EN_ALMACEN_DESTINO', almacenLim, 'Llegó al almacén de Lima');
  await mover(codigo, 'DISPONIBLE_PARA_RECOJO', almacenLim, 'Listo en ventanilla');
  console.log(viaEventos('EnvioDisponible', 'el SMS para que el destinatario venga con su DNI y la clave'));
  await pausar();

  await titulo('Counter de Lima: alguien intenta recoger con una clave incorrecta');
  const counterLim = await iniciarSesion('counter.lim');
  const claveIncorrecta = clave === '0000' ? '1111' : '0000';
  const rechazo = await llamar('POST', `/api/envios/${codigo}/entrega`,
    { dni: '71234567', nombre: 'Luis Pérez Rojas', clave: claveIncorrecta }, counterLim);
  exigir(rechazo, 422, 'Entrega con clave incorrecta');
  const error = rechazo.cuerpo['error'] as { codigo: string; mensaje: string };
  console.log(`   ${rojo('Rechazado')}: ${error.codigo} — ${error.mensaje}`);
  await pausar();

  await titulo('Counter de Lima: el destinatario presenta su DNI y la clave correcta');
  const entrega = await llamar('POST', `/api/envios/${codigo}/entrega`,
    { dni: '71234567', nombre: 'Luis Pérez Rojas', clave }, counterLim);
  exigir(entrega, 200, 'Entrega');
  console.log(`   ${verde('Entregado')} ${gris(JSON.stringify(entrega.cuerpo))}`);
  console.log(viaEventos('EnvioEntregado', 'el SMS de confirmación al remitente'));
  await pausar();

  await titulo('Rastreo final');
  await mostrarRastreo(codigo);

  console.log(`\n${verde('✔ Demo completa.')} Para ver más:`);
  console.log(`   Página:   ${BASE_URL}/?codigo=${codigo}  (rastreo público, como lo ve el cliente)`);
  console.log(`   Trazas:   http://localhost:16686  → servicio rutapack-api → POST /api/envios`);
  console.log(`   Colas:    http://localhost:15672  → Queues and Streams`);
  console.log(`   SMS:      docker compose logs notificaciones`);
}

main().catch((error: unknown) => {
  console.error(rojo(`\n✖ ${error instanceof Error ? error.message : String(error)}`));
  process.exit(1);
});

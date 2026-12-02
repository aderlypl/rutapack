/**
 * Demo por consola del flujo completo (npm run demo).
 * Arma las dependencias a mano, en memoria; la API usa src/api/dependencias.ts.
 */
import { ConsultarRastreo } from './application/use-cases/ConsultarRastreo';
import { EntregarEnvio } from './application/use-cases/EntregarEnvio';
import { NotificarPorSms } from './application/use-cases/NotificarPorSms';
import { RegistrarEnvio } from './application/use-cases/RegistrarEnvio';
import { RegistrarMovimiento } from './application/use-cases/RegistrarMovimiento';
import { EstadoEnvio } from './domain/envio/EstadoEnvio';
import { NotificadorSimulado } from './infrastructure/externos/ServiciosSimulados';
import { PublicadorEnProceso } from './infrastructure/mensajeria/PublicadorEnProceso';
import {
  EnvioRepositoryEnMemoria,
  GeneradorClaveAleatoria,
  GeneradorCodigoSecuencial,
  RelojSistema,
  TarifarioEnMemoria,
} from './infrastructure/memoria';

const envios = new EnvioRepositoryEnMemoria();
const reloj = new RelojSistema();
// Los eventos de envío se convierten en SMS dentro del mismo proceso (sin RabbitMQ).
const eventos = new PublicadorEnProceso([
  new NotificarPorSms(new NotificadorSimulado({ probabilidadFalla: 0, latenciaMs: 0 })),
]);

const registrar = new RegistrarEnvio(
  envios,
  new TarifarioEnMemoria(),
  new GeneradorCodigoSecuencial(),
  new GeneradorClaveAleatoria(),
  reloj,
  eventos,
);
const mover = new RegistrarMovimiento(envios, reloj, eventos);
const entregar = new EntregarEnvio(envios, reloj, eventos);
const rastrear = new ConsultarRastreo(envios);

const registro = await registrar.ejecutar({
  remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
  destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
  agenciaOrigen: 'AYA',
  agenciaDestino: 'LIM',
  paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
  servicio: 'ESTANDAR',
  modalidad: 'RECOJO_EN_AGENCIA',
  formaPago: 'PAGADO',
  responsable: 'counter.aya01',
});
console.log('Envío registrado:', registro);

for (const [estado, agencia] of [
  [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
  [EstadoEnvio.EN_TRANSITO, 'AYA'],
  [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
  [EstadoEnvio.DISPONIBLE_PARA_RECOJO, 'LIM'],
] as const) {
  await mover.ejecutar({ codigo: registro.codigo, estado, agencia, responsable: `operador.${agencia.toLowerCase()}` });
}

const entrega = await entregar.ejecutar({
  codigo: registro.codigo,
  dni: '71234567',
  nombre: 'Luis Pérez Rojas',
  clave: registro.claveRecojo,
  agente: 'counter.lim03',
});
console.log('Entrega:', entrega);

// La API guarda y devuelve UTC (ISO 8601); la hora de Perú se calcula solo al mostrar.
const horaPeru = (iso: string) =>
  new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'medium' });

const rastreo = await rastrear.ejecutar(registro.codigo);
console.log(`\nRastreo ${rastreo.codigo} (${rastreo.origen} → ${rastreo.destino}) — estado: ${rastreo.estado}`);
console.table(
  rastreo.eventos.map((e) => ({
    estado: e.estado,
    agencia: e.agencia,
    'fecha y hora (Perú)': horaPeru(e.fechaHora),
    observacion: e.observacion ?? '',
  })),
);

import { crearLogger } from '../infrastructure/observabilidad/logger';
import { iniciarTrazas } from '../infrastructure/observabilidad/trazas';
import { crearApp } from './app';
import { cargarConfig } from './config';
import { crearDependenciasEnMemoria } from './dependencias';

const config = cargarConfig();
const logger = crearLogger({ nivel: config.nivelLog });
const trazas = iniciarTrazas({ servicio: 'rutapack-api', endpointOtlp: config.otlpEndpoint });

const deps = await crearDependenciasEnMemoria({
  jwtSecreto: config.jwtSecreto,
  servicioDni: config.servicioDni,
  servicioSms: config.servicioSms,
  logger,
});

const servidor = crearApp(deps, { ...config, logger }).listen(config.puerto, () => {
  const { servicioDni, servicioSms } = config;
  logger.info(
    {
      url: `http://localhost:${config.puerto}`,
      docs: `http://localhost:${config.puerto}/docs`,
      usuariosDemo: 'counter.aya, almacen.aya, counter.lim, almacen.lim, admin (contraseña en el README)',
      trazas: config.otlpEndpoint ?? 'sin exportar',
      fallaDni: `${servicioDni.probabilidadFalla * 100}%`,
      fallaSms: `${servicioSms.probabilidadFalla * 100}%`,
    },
    'RutaPack API iniciada',
  );
});

// Apagado ordenado (docker stop envía SIGTERM): termina las peticiones en curso
// y envía al colector las trazas que aún están en memoria.
function apagar(senal: string): void {
  logger.info({ senal }, 'apagando RutaPack API');
  servidor.close(() => {
    void trazas.shutdown().finally(() => process.exit(0));
  });
}
process.once('SIGTERM', apagar);
process.once('SIGINT', apagar);

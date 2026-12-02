import pg from 'pg';
import { crearLogger } from '../infrastructure/observabilidad/logger';
import { iniciarTrazas } from '../infrastructure/observabilidad/trazas';
import { aplicarMigraciones } from '../infrastructure/postgres/migraciones';
import { crearApp } from './app';
import { cargarConfig } from './config';
import { crearDependencias } from './dependencias';

const config = cargarConfig();
const logger = crearLogger({ nivel: config.nivelLog });
const trazas = iniciarTrazas({ servicio: 'rutapack-api', endpointOtlp: config.otlpEndpoint });

// Con DATABASE_URL los envíos se guardan en PostgreSQL; sin ella, en memoria (desarrollo).
const pool = config.databaseUrl ? new pg.Pool({ connectionString: config.databaseUrl, max: 10 }) : undefined;
if (pool) {
  const aplicadas = await aplicarMigraciones(pool);
  logger.info({ migracionesAplicadas: aplicadas }, 'base de datos lista');
}

const deps = await crearDependencias({
  jwtSecreto: config.jwtSecreto,
  servicioDni: config.servicioDni,
  servicioSms: config.servicioSms,
  logger,
  pool,
  rabbitmqUrl: config.rabbitmqUrl,
});

const servidor = crearApp(deps, { ...config, logger }).listen(config.puerto, () => {
  const { servicioDni, servicioSms } = config;
  logger.info(
    {
      url: `http://localhost:${config.puerto}`,
      docs: `http://localhost:${config.puerto}/docs`,
      usuariosDemo: 'counter.aya, almacen.aya, counter.lim, almacen.lim, admin (contraseña en el README)',
      persistencia: pool ? 'PostgreSQL' : 'memoria',
      mensajeria: config.rabbitmqUrl ? 'RabbitMQ' : 'en proceso',
      trazas: config.otlpEndpoint ?? 'sin exportar',
      fallaDni: `${servicioDni.probabilidadFalla * 100}%`,
      fallaSms: `${servicioSms.probabilidadFalla * 100}%`,
    },
    'RutaPack API iniciada',
  );
});

// Apagado ordenado (docker stop envía SIGTERM): termina las peticiones en curso,
// cierra las conexiones a la base de datos y envía las trazas pendientes.
function apagar(senal: string): void {
  logger.info({ senal }, 'apagando RutaPack API');
  servidor.close(() => {
    void Promise.allSettled([deps.cerrar(), pool?.end(), trazas.shutdown()]).finally(() => process.exit(0));
  });
}
process.once('SIGTERM', apagar);
process.once('SIGINT', apagar);

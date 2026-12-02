import express, { type Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { crearLogger } from '../infrastructure/observabilidad/logger';
import type { Dependencias } from './dependencias';
import { crearManejadorErrores, rutaNoEncontrada } from './middleware/errores';
import { observarPeticiones } from './middleware/observabilidad';
import { especificacionOpenApi } from './openapi';
import { crearRutas, type OpcionesRutas } from './rutas';

export function crearApp(deps: Dependencias, opciones: OpcionesRutas): Express {
  const app = express();
  // Sin logger explícito (pruebas) no se escribe nada.
  const logger = opciones.logger ?? crearLogger({ nivel: 'silent' });

  // Primero: toda petición, incluso las rechazadas, recibe ID de correlación, span y log.
  app.use(observarPeticiones(logger));

  // Swagger UI se monta antes de helmet: su página necesita scripts que la CSP estricta bloquearía.
  app.get('/openapi.json', (_req, res) => {
    res.json(especificacionOpenApi);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(especificacionOpenApi));

  app.use(helmet());
  app.use(express.json({ limit: '50kb' }));

  // Sigue "ok" aunque un servicio externo falle (opera degradado gracias al fallback);
  // sin base de datos no puede trabajar: responde 503 para que Docker lo marque no saludable.
  app.get('/health', async (_req, res) => {
    const dependencias = await deps.estadoDependencias();
    if (dependencias.baseDatos === 'NO_DISPONIBLE') {
      res.status(503).json({ estado: 'caido', dependencias });
      return;
    }
    // Con RabbitMQ desconectado los eventos esperan en memoria: degradado, no caído.
    const degradado =
      dependencias.servicioDni !== 'CERRADO' ||
      dependencias.servicioSms !== 'CERRADO' ||
      dependencias.mensajeria === 'DESCONECTADA';
    res.json({ estado: degradado ? 'degradado' : 'ok', dependencias });
  });
  app.use('/api', crearRutas(deps, { ...opciones, logger }));

  app.use(rutaNoEncontrada);
  app.use(crearManejadorErrores(logger));
  return app;
}

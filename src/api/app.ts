import express, { type Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import type { Dependencias } from './dependencias';
import { manejarErrores, rutaNoEncontrada } from './middleware/errores';
import { especificacionOpenApi } from './openapi';
import { crearRutas, type OpcionesRutas } from './rutas';

export function crearApp(deps: Dependencias, opciones: OpcionesRutas): Express {
  const app = express();

  // Swagger UI se monta antes de helmet: su página necesita scripts que la CSP estricta bloquearía.
  app.get('/openapi.json', (_req, res) => {
    res.json(especificacionOpenApi);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(especificacionOpenApi));

  app.use(helmet());
  app.use(express.json({ limit: '50kb' }));

  // El servicio sigue "ok" aunque un externo falle: gracias al fallback opera degradado.
  app.get('/health', (_req, res) => {
    const dependencias = deps.estadoDependencias();
    const degradado = dependencias.servicioDni !== 'CERRADO' || dependencias.servicioSms !== 'CERRADO';
    res.json({ estado: degradado ? 'degradado' : 'ok', dependencias });
  });
  app.use('/api', crearRutas(deps, opciones));

  app.use(rutaNoEncontrada);
  app.use(manejarErrores);
  return app;
}

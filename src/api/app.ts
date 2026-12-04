import { resolve } from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { crearLogger } from '../infrastructure/observabilidad/logger';
import type { Dependencias } from './dependencias';
import { crearManejadorErrores, rutaNoEncontrada } from './middleware/errores';
import { observarPeticiones } from './middleware/observabilidad';
import { especificacionOpenApi } from './openapi';
import { crearRutas, type OpcionesRutas } from './rutas';

export interface OpcionesApp extends OpcionesRutas {
  /** Carpeta con la página pública de rastreo. Por defecto, ./public desde donde se ejecuta. */
  carpetaPublica?: string;
  /** Proxies de confianza delante de la API (balanceador de la nube). 0: ninguno. */
  proxiesDeConfianza?: number;
}

export function crearApp(deps: Dependencias, opciones: OpcionesApp): Express {
  const app = express();
  // En la nube la petición llega a través del balanceador: sin esto, todos los clientes
  // tendrían la IP del proxy y compartirían un solo límite de rastreo.
  if (opciones.proxiesDeConfianza) app.set('trust proxy', opciones.proxiesDeConfianza);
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
  // Páginas propias (rastreo público en "/" y panel del personal en "/panel"): reciben la CSP
  // estricta de helmet. `extensions` permite abrir /panel sin escribir ".html".
  app.use(express.static(opciones.carpetaPublica ?? resolve('public'), { maxAge: '1h', extensions: ['html'] }));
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

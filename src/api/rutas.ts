import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { NoAutorizadoError } from '../application/errors';
import type { SesionUsuario } from '../application/ports';
import { Rol } from '../domain/usuario/Usuario';
import { crearLogger, type Logger } from '../infrastructure/observabilidad/logger';
import type { Dependencias } from './dependencias';
import { esquemaEntrega, esquemaLogin, esquemaMovimiento, esquemaRegistrarEnvio } from './esquemas';
import { recordarBaseRuta } from './middleware/observabilidad';
import { autenticar, autorizar } from './middleware/seguridad';

export interface OpcionesRutas {
  rastreoLimitePorMinuto: number;
  logger?: Logger;
}

function sesionDe(req: Request): SesionUsuario {
  if (!req.sesion) throw new NoAutorizadoError('TOKEN_REQUERIDO', 'Debe autenticarse primero');
  return req.sesion;
}

/** Express 5 tipa los parámetros como string | string[]; aquí siempre es un solo segmento. */
function codigoDe(req: Request): string {
  const codigo = req.params['codigo'];
  return typeof codigo === 'string' ? codigo : '';
}

/**
 * Controladores delgados: validan la entrada, toman datos del token y delegan en
 * el caso de uso. No contienen reglas de negocio.
 * Express 5 envía automáticamente al manejador de errores las promesas rechazadas.
 */
export function crearRutas(deps: Dependencias, opciones: OpcionesRutas): Router {
  const router = Router();
  const soloAutenticados = autenticar(deps.tokens);
  const logger = opciones.logger ?? crearLogger({ nivel: 'silent' });
  router.use(recordarBaseRuta);

  router.post('/auth/login', async (req, res) => {
    const datos = esquemaLogin.parse(req.body);
    res.json(await deps.iniciarSesion.ejecutar(datos));
  });

  // Autocompletar nombre por DNI. Si el servicio externo falla, responde 200 indicando
  // que se ingrese el nombre a mano (fallback), en lugar de un error que bloquee al counter.
  router.get('/personas/:dni', soloAutenticados, autorizar(Rol.COUNTER), async (req, res) => {
    const dni = req.params['dni'];
    res.json(await deps.consultarPersona.ejecutar(typeof dni === 'string' ? dni : ''));
  });

  // La agencia de origen y el responsable salen del token, nunca del cuerpo.
  router.post('/envios', soloAutenticados, autorizar(Rol.COUNTER), async (req, res) => {
    const datos = esquemaRegistrarEnvio.parse(req.body);
    const sesion = sesionDe(req);
    const resultado = await deps.registrarEnvio.ejecutar({
      ...datos,
      agenciaOrigen: sesion.agencia,
      responsable: sesion.usuario,
    });
    // Evento de negocio: solo datos operativos, nunca DNI, celular ni clave de recojo.
    logger.info(
      { codigo: resultado.codigo, agenciaOrigen: sesion.agencia, agenciaDestino: datos.agenciaDestino },
      'envío registrado',
    );
    res.status(201).location(`/api/rastreo/${resultado.codigo}`).json(resultado);
  });

  router.post('/envios/:codigo/movimientos', soloAutenticados, autorizar(Rol.ALMACEN), async (req, res) => {
    const datos = esquemaMovimiento.parse(req.body);
    const sesion = sesionDe(req);
    const resultado = await deps.registrarMovimiento.ejecutar({
      codigo: codigoDe(req),
      estado: datos.estado,
      observacion: datos.observacion,
      agencia: sesion.agencia,
      responsable: sesion.usuario,
    });
    logger.info({ codigo: resultado.codigo, estado: resultado.estado, agencia: sesion.agencia }, 'movimiento registrado');
    res.status(201).json(resultado);
  });

  router.post('/envios/:codigo/entrega', soloAutenticados, autorizar(Rol.COUNTER), async (req, res) => {
    const datos = esquemaEntrega.parse(req.body);
    const resultado = await deps.entregarEnvio.ejecutar({
      ...datos,
      codigo: codigoDe(req),
      agente: sesionDe(req).usuario,
    });
    logger.info({ codigo: codigoDe(req) }, 'envío entregado');
    res.json(resultado);
  });

  // Público (sin login), pero con límite de peticiones por IP contra abuso y scraping.
  const limiteRastreo = rateLimit({
    windowMs: 60_000,
    limit: opciones.rastreoLimitePorMinuto,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { codigo: 'DEMASIADAS_PETICIONES', mensaje: 'Demasiadas consultas, intente en un minuto' },
      });
    },
  });

  router.get('/rastreo/:codigo', limiteRastreo, async (req, res) => {
    res.json(await deps.consultarRastreo.ejecutar(codigoDe(req)));
  });

  return router;
}

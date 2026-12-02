import type { RequestHandler } from 'express';
import { AccesoDenegadoError, NoAutorizadoError } from '../../application/errors';
import type { TokenService } from '../../application/ports';
import { Rol } from '../../domain/usuario/Usuario';

/** Exige "Authorization: Bearer <token>" válido y deja la sesión en req.sesion. */
export function autenticar(tokens: TokenService): RequestHandler {
  return (req, _res, next) => {
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new NoAutorizadoError('TOKEN_REQUERIDO', 'Se requiere el encabezado Authorization: Bearer <token>');
    }
    req.sesion = tokens.verificar(token);
    next();
  };
}

/** Permite el paso solo a los roles indicados. ADMIN siempre tiene acceso. */
export function autorizar(...roles: Rol[]): RequestHandler {
  return (req, _res, next) => {
    const rol = req.sesion?.rol;
    if (!rol) {
      throw new NoAutorizadoError('TOKEN_REQUERIDO', 'Debe autenticarse primero');
    }
    if (rol !== Rol.ADMIN && !roles.includes(rol)) {
      throw new AccesoDenegadoError('ROL_NO_PERMITIDO', `Operación permitida solo para: ${roles.join(', ')}`);
    }
    next();
  };
}

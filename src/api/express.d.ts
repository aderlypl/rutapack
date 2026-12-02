import type { SesionUsuario } from '../application/ports';

declare global {
  namespace Express {
    interface Request {
      /** Usuario autenticado; lo coloca el middleware `autenticar`. */
      sesion?: SesionUsuario;
    }
  }
}

export {};

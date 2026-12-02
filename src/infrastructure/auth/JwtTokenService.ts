import jwt, { type SignOptions } from 'jsonwebtoken';
import { NoAutorizadoError } from '../../application/errors';
import type { SesionUsuario, TokenService } from '../../application/ports';
import { esRol } from '../../domain/usuario/Usuario';

const EMISOR = 'rutapack';

export class JwtTokenService implements TokenService {
  constructor(
    private readonly secreto: string,
    private readonly expiracion: SignOptions['expiresIn'] = '8h',
  ) {}

  emitir(sesion: SesionUsuario): string {
    const { id, ...datos } = sesion;
    return jwt.sign(datos, this.secreto, {
      subject: id,
      issuer: EMISOR,
      algorithm: 'HS256',
      expiresIn: this.expiracion,
    });
  }

  verificar(token: string): SesionUsuario {
    let payload: string | jwt.JwtPayload;
    try {
      // Fijar el algoritmo evita el ataque "alg: none" y la confusión de algoritmos.
      payload = jwt.verify(token, this.secreto, { issuer: EMISOR, algorithms: ['HS256'] });
    } catch {
      throw new NoAutorizadoError('TOKEN_INVALIDO', 'Token inválido o expirado');
    }

    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload['usuario'] !== 'string' ||
      typeof payload['nombre'] !== 'string' ||
      typeof payload['agencia'] !== 'string' ||
      !esRol(payload['rol'])
    ) {
      throw new NoAutorizadoError('TOKEN_INVALIDO', 'Token con contenido inválido');
    }

    return {
      id: payload.sub,
      usuario: payload['usuario'],
      nombre: payload['nombre'],
      rol: payload['rol'],
      agencia: payload['agencia'],
    };
  }
}

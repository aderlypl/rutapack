import type { Rol } from '../../domain/usuario/Usuario';
import { NoAutorizadoError } from '../errors';
import type { PasswordHasher, TokenService, UsuarioRepository } from '../ports';

export interface IniciarSesionComando {
  usuario: string;
  password: string;
}

export interface IniciarSesionResultado {
  token: string;
  usuario: { usuario: string; nombre: string; rol: Rol; agencia: string };
}

export class IniciarSesion {
  constructor(
    private readonly usuarios: UsuarioRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async ejecutar(cmd: IniciarSesionComando): Promise<IniciarSesionResultado> {
    const usuario = await this.usuarios.buscarPorUsuario(cmd.usuario.trim().toLowerCase());
    const passwordValida = usuario ? await this.hasher.verificar(cmd.password, usuario.passwordHash) : false;

    // Mismo mensaje para "no existe" y "contraseña incorrecta": no revela qué usuarios existen.
    if (!usuario || !passwordValida) {
      throw new NoAutorizadoError('CREDENCIALES_INVALIDAS', 'Usuario o contraseña incorrectos');
    }

    const sesion = {
      id: usuario.id,
      usuario: usuario.usuario,
      nombre: usuario.nombre,
      rol: usuario.rol,
      agencia: usuario.agencia,
    };
    return {
      token: this.tokens.emitir(sesion),
      usuario: { usuario: sesion.usuario, nombre: sesion.nombre, rol: sesion.rol, agencia: sesion.agencia },
    };
  }
}

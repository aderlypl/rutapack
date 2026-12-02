/**
 * Raíz de composición: el único lugar que conoce las implementaciones concretas.
 * Cambiar a PostgreSQL (Sprint 3) solo modifica este archivo.
 */
import type { Reloj, TokenService } from '../application/ports';
import { ConsultarRastreo } from '../application/use-cases/ConsultarRastreo';
import { EntregarEnvio } from '../application/use-cases/EntregarEnvio';
import { IniciarSesion } from '../application/use-cases/IniciarSesion';
import { RegistrarEnvio } from '../application/use-cases/RegistrarEnvio';
import { RegistrarMovimiento } from '../application/use-cases/RegistrarMovimiento';
import { JwtTokenService } from '../infrastructure/auth/JwtTokenService';
import { ScryptPasswordHasher } from '../infrastructure/auth/ScryptPasswordHasher';
import {
  crearUsuariosDemo,
  EnvioRepositoryEnMemoria,
  GeneradorClaveAleatoria,
  GeneradorCodigoSecuencial,
  RelojSistema,
  TarifarioEnMemoria,
  UsuarioRepositoryEnMemoria,
} from '../infrastructure/memoria';

export interface Dependencias {
  tokens: TokenService;
  iniciarSesion: IniciarSesion;
  registrarEnvio: RegistrarEnvio;
  registrarMovimiento: RegistrarMovimiento;
  entregarEnvio: EntregarEnvio;
  consultarRastreo: ConsultarRastreo;
}

export interface OpcionesDependencias {
  jwtSecreto: string;
  reloj?: Reloj;
}

export async function crearDependenciasEnMemoria(opciones: OpcionesDependencias): Promise<Dependencias> {
  const reloj = opciones.reloj ?? new RelojSistema();
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService(opciones.jwtSecreto);
  const usuarios = new UsuarioRepositoryEnMemoria(await crearUsuariosDemo(hasher));
  const envios = new EnvioRepositoryEnMemoria();

  return {
    tokens,
    iniciarSesion: new IniciarSesion(usuarios, hasher, tokens),
    registrarEnvio: new RegistrarEnvio(
      envios,
      new TarifarioEnMemoria(),
      new GeneradorCodigoSecuencial(),
      new GeneradorClaveAleatoria(),
      reloj,
    ),
    registrarMovimiento: new RegistrarMovimiento(envios, reloj),
    entregarEnvio: new EntregarEnvio(envios, reloj),
    consultarRastreo: new ConsultarRastreo(envios),
  };
}

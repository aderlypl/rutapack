/**
 * Raíz de composición: el único lugar que conoce las implementaciones concretas.
 * Cambiar a PostgreSQL o a servicios externos reales solo modifica este archivo.
 */
import type { Reloj, TokenService } from '../application/ports';
import { ConsultarPersona } from '../application/use-cases/ConsultarPersona';
import { ConsultarRastreo } from '../application/use-cases/ConsultarRastreo';
import { EntregarEnvio } from '../application/use-cases/EntregarEnvio';
import { IniciarSesion } from '../application/use-cases/IniciarSesion';
import { RegistrarEnvio } from '../application/use-cases/RegistrarEnvio';
import { RegistrarMovimiento } from '../application/use-cases/RegistrarMovimiento';
import { JwtTokenService } from '../infrastructure/auth/JwtTokenService';
import { ScryptPasswordHasher } from '../infrastructure/auth/ScryptPasswordHasher';
import { ConsultaDniSimulada, NotificadorSimulado } from '../infrastructure/externos/ServiciosSimulados';
import {
  crearUsuariosDemo,
  EnvioRepositoryEnMemoria,
  GeneradorClaveAleatoria,
  GeneradorCodigoSecuencial,
  RelojSistema,
  TarifarioEnMemoria,
  UsuarioRepositoryEnMemoria,
} from '../infrastructure/memoria';
import type { Logger } from '../infrastructure/observabilidad/logger';
import { ConsultaDniResiliente, type RegistroAdvertencia } from '../infrastructure/resiliencia/ConsultaDniResiliente';
import { NotificadorResiliente } from '../infrastructure/resiliencia/NotificadorResiliente';
import {
  RESILIENCIA_POR_DEFECTO,
  type EstadoCircuito,
  type OpcionesResiliencia,
} from '../infrastructure/resiliencia/Resiliencia';

export interface EstadoDependencias {
  servicioDni: EstadoCircuito;
  servicioSms: EstadoCircuito;
  smsPendientes: number;
}

export interface Dependencias {
  tokens: TokenService;
  iniciarSesion: IniciarSesion;
  consultarPersona: ConsultarPersona;
  registrarEnvio: RegistrarEnvio;
  registrarMovimiento: RegistrarMovimiento;
  entregarEnvio: EntregarEnvio;
  consultarRastreo: ConsultarRastreo;
  estadoDependencias(): EstadoDependencias;
}

export interface OpcionesServicioSimulado {
  probabilidadFalla: number;
  latenciaMs: number;
}

export interface OpcionesDependencias {
  jwtSecreto: string;
  reloj?: Reloj;
  servicioDni?: OpcionesServicioSimulado;
  servicioSms?: OpcionesServicioSimulado;
  resiliencia?: OpcionesResiliencia;
  /** Si se indica, las advertencias de resiliencia y los SMS simulados van a este logger. */
  logger?: Logger;
  advertir?: RegistroAdvertencia;
  /** Dónde se "envían" los SMS simulados (por defecto, el logger o la consola). */
  mostrarSms?: (texto: string) => void;
}

const SIN_FALLAS: OpcionesServicioSimulado = { probabilidadFalla: 0, latenciaMs: 0 };

export async function crearDependenciasEnMemoria(opciones: OpcionesDependencias): Promise<Dependencias> {
  const reloj = opciones.reloj ?? new RelojSistema();
  const resiliencia = opciones.resiliencia ?? RESILIENCIA_POR_DEFECTO;
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService(opciones.jwtSecreto);
  const usuarios = new UsuarioRepositoryEnMemoria(await crearUsuariosDemo(hasher));
  const envios = new EnvioRepositoryEnMemoria();
  const { logger } = opciones;
  const advertir = opciones.advertir ?? (logger ? (mensaje: string) => logger.warn(mensaje) : undefined);
  const mostrarSms = opciones.mostrarSms ?? (logger ? (texto: string) => logger.info(texto) : undefined);

  // Cada servicio externo va envuelto en su decorador resiliente.
  const consultaDni = new ConsultaDniResiliente(
    new ConsultaDniSimulada(opciones.servicioDni ?? SIN_FALLAS),
    resiliencia,
    advertir,
  );
  const notificador = new NotificadorResiliente(
    new NotificadorSimulado(opciones.servicioSms ?? SIN_FALLAS, mostrarSms),
    resiliencia,
    advertir,
  );

  return {
    tokens,
    iniciarSesion: new IniciarSesion(usuarios, hasher, tokens),
    consultarPersona: new ConsultarPersona(consultaDni),
    registrarEnvio: new RegistrarEnvio(
      envios,
      new TarifarioEnMemoria(),
      new GeneradorCodigoSecuencial(),
      new GeneradorClaveAleatoria(),
      reloj,
      notificador,
    ),
    registrarMovimiento: new RegistrarMovimiento(envios, reloj, notificador),
    entregarEnvio: new EntregarEnvio(envios, reloj),
    consultarRastreo: new ConsultarRastreo(envios),
    estadoDependencias: () => ({
      servicioDni: consultaDni.estadoCircuito(),
      servicioSms: notificador.estadoCircuito(),
      smsPendientes: notificador.pendientes.length,
    }),
  };
}

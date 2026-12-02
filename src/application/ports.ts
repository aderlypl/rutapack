/**
 * Puertos (interfaces) que la aplicación necesita del exterior.
 * La infraestructura los implementa (adaptadores): hoy en memoria,
 * luego PostgreSQL, RabbitMQ, proveedor de SMS, etc. — sin tocar el dominio.
 */
import type { Envio } from '../domain/envio/Envio';
import type { TarifaRuta } from '../domain/tarifa/EstrategiaTarifa';
import type { Rol, Usuario } from '../domain/usuario/Usuario';
import type { ClaveRecojo } from '../domain/value-objects/ClaveRecojo';
import type { CodigoRastreo } from '../domain/value-objects/CodigoRastreo';

export interface EnvioRepository {
  guardar(envio: Envio): Promise<void>;
  buscarPorCodigo(codigo: CodigoRastreo): Promise<Envio | null>;
}

export interface TarifarioRepository {
  buscarRuta(origen: string, destino: string): Promise<TarifaRuta | null>;
}

export interface GeneradorCodigoRastreo {
  generar(agenciaOrigen: string, fecha: Date): Promise<CodigoRastreo>;
}

export interface GeneradorClaveRecojo {
  generar(): ClaveRecojo;
}

/** Abstraer el reloj permite probar plazos (7 y 30 días) sin esperar. */
export interface Reloj {
  ahora(): Date;
}

// ---------- Autenticación ----------

/** Datos del usuario autenticado que viajan dentro del token. */
export interface SesionUsuario {
  id: string;
  usuario: string;
  nombre: string;
  rol: Rol;
  agencia: string;
}

export interface UsuarioRepository {
  buscarPorUsuario(usuario: string): Promise<Usuario | null>;
}

export interface PasswordHasher {
  hashear(plano: string): Promise<string>;
  verificar(plano: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  emitir(sesion: SesionUsuario): string;
  /** Lanza NoAutorizadoError si el token es inválido o expiró. */
  verificar(token: string): SesionUsuario;
}

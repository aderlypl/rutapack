/**
 * Puertos (interfaces) que la aplicación necesita del exterior.
 * La infraestructura los implementa (adaptadores): hoy en memoria,
 * luego PostgreSQL, RabbitMQ, proveedor de SMS, etc. — sin tocar el dominio.
 */
import type { Envio } from '../domain/envio/Envio';
import type { EventoEnvio } from './eventos';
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

// ---------- Servicios externos ----------

/**
 * Resultado de consultar un DNI en el servicio de identidad (RENIEC o equivalente).
 * NO_DISPONIBLE no es un error: es la respuesta de respaldo (fallback) cuando el
 * servicio externo falla, para que el counter ingrese el nombre manualmente.
 */
export type ResultadoConsultaDni =
  | { estado: 'ENCONTRADO'; nombre: string }
  | { estado: 'NO_ENCONTRADO' }
  | { estado: 'NO_DISPONIBLE' };

export interface ConsultaDni {
  consultar(dni: string): Promise<ResultadoConsultaDni>;
}

export interface Notificador {
  enviarSms(celular: string, mensaje: string): Promise<void>;
}

// ---------- Mensajería ----------

/** Publica eventos de envío (en RabbitMQ o dentro del mismo proceso). */
export interface PublicadorEventos {
  publicar(evento: EventoEnvio): Promise<void>;
}

/** Reacciona a un evento (por ejemplo, enviando un SMS). */
export interface ManejadorEvento {
  manejar(evento: EventoEnvio): Promise<void>;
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

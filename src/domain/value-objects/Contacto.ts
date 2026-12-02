import { DomainError } from '../errors/DomainError';
import { Dni } from './Dni';

export interface ContactoProps {
  dni: string;
  nombre: string;
  celular: string;
}

/** Remitente o destinatario de un envío. */
export class Contacto {
  private constructor(
    readonly dni: Dni,
    readonly nombre: string,
    readonly celular: string,
  ) {}

  static crear(props: ContactoProps): Contacto {
    const nombre = props.nombre.trim();
    if (nombre.length < 3) {
      throw new DomainError('NOMBRE_INVALIDO', 'El nombre debe tener al menos 3 caracteres');
    }
    const celular = props.celular.trim();
    if (!/^9\d{8}$/.test(celular)) {
      throw new DomainError('CELULAR_INVALIDO', `Celular inválido (9 dígitos, empieza en 9): "${props.celular}"`);
    }
    return new Contacto(Dni.crear(props.dni), nombre, celular);
  }
}

/** Persona autorizada por el remitente para recoger en lugar del destinatario. */
export interface PersonaAutorizada {
  readonly dni: Dni;
  readonly nombre: string;
}

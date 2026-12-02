export const Rol = {
  /** Atiende en counter: registra envíos y entrega a quien recoge. */
  COUNTER: 'COUNTER',
  /** Operador de almacén / transporte: registra movimientos entre agencias. */
  ALMACEN: 'ALMACEN',
  /** Acceso total. */
  ADMIN: 'ADMIN',
} as const;

export type Rol = (typeof Rol)[keyof typeof Rol];

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === 'string' && (Object.values(Rol) as string[]).includes(valor);
}

/** Usuario interno (personal de la empresa). Los clientes no inician sesión: rastrean con el código. */
export interface Usuario {
  readonly id: string;
  readonly usuario: string;
  readonly nombre: string;
  readonly rol: Rol;
  /** Agencia donde trabaja; se usa como agencia de origen o de movimiento. */
  readonly agencia: string;
  readonly passwordHash: string;
}

export const EstadoEnvio = {
  REGISTRADO: 'REGISTRADO',
  EN_ALMACEN_ORIGEN: 'EN_ALMACEN_ORIGEN',
  EN_TRANSITO: 'EN_TRANSITO',
  EN_ALMACEN_DESTINO: 'EN_ALMACEN_DESTINO',
  DISPONIBLE_PARA_RECOJO: 'DISPONIBLE_PARA_RECOJO',
  EN_REPARTO: 'EN_REPARTO',
  ENTREGADO: 'ENTREGADO',
  DEVUELTO: 'DEVUELTO',
} as const;

export type EstadoEnvio = (typeof EstadoEnvio)[keyof typeof EstadoEnvio];

/**
 * Máquina de estados: desde cada estado, a cuáles se puede pasar.
 * EN_REPARTO -> EN_ALMACEN_DESTINO cubre el caso "no se encontró al destinatario".
 */
const TRANSICIONES: Readonly<Record<EstadoEnvio, readonly EstadoEnvio[]>> = {
  REGISTRADO: [EstadoEnvio.EN_ALMACEN_ORIGEN],
  EN_ALMACEN_ORIGEN: [EstadoEnvio.EN_TRANSITO],
  EN_TRANSITO: [EstadoEnvio.EN_ALMACEN_DESTINO],
  EN_ALMACEN_DESTINO: [EstadoEnvio.DISPONIBLE_PARA_RECOJO, EstadoEnvio.EN_REPARTO],
  DISPONIBLE_PARA_RECOJO: [EstadoEnvio.ENTREGADO, EstadoEnvio.DEVUELTO],
  EN_REPARTO: [EstadoEnvio.ENTREGADO, EstadoEnvio.EN_ALMACEN_DESTINO],
  ENTREGADO: [],
  DEVUELTO: [],
};

export function puedeTransicionar(desde: EstadoEnvio, hacia: EstadoEnvio): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

export function esEstadoFinal(estado: EstadoEnvio): boolean {
  return TRANSICIONES[estado].length === 0;
}

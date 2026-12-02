import { AsyncLocalStorage } from 'node:async_hooks';

export interface ContextoPeticion {
  correlationId: string;
}

/**
 * Guarda datos de la petición en curso sin pasarlos de función en función:
 * cualquier log emitido durante la petición (incluso en un decorador resiliente)
 * lleva automáticamente su ID de correlación.
 */
const almacen = new AsyncLocalStorage<ContextoPeticion>();

export function ejecutarConContexto<T>(contexto: ContextoPeticion, fn: () => T): T {
  return almacen.run(contexto, fn);
}

export function contextoActual(): ContextoPeticion | undefined {
  return almacen.getStore();
}

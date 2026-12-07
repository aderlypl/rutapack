import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { esquemaEntrega, esquemaLogin, esquemaMovimiento, esquemaRegistrarEnvio } from '../../../src/api/esquemas';
import { especificacionOpenApi } from '../../../src/api/openapi';

interface Operacion {
  requestBody?: { content: { 'application/json': { example?: unknown } } };
}

function ejemploDe(ruta: string): unknown {
  const rutas = especificacionOpenApi.paths as Record<string, { post?: Operacion }>;
  return rutas[ruta]?.post?.requestBody?.content['application/json'].example;
}

/**
 * Swagger usa estos ejemplos al pulsar "Try it out": si no cumplen la validación de la API,
 * quien prueba recibe un 400 sin haber escrito nada. Cada ejemplo debe pasar el mismo esquema Zod.
 */
describe('Ejemplos de la documentación OpenAPI', () => {
  const casos: [string, ZodType][] = [
    ['/api/auth/login', esquemaLogin],
    ['/api/envios', esquemaRegistrarEnvio],
    ['/api/envios/{codigo}/movimientos', esquemaMovimiento],
    ['/api/envios/{codigo}/entrega', esquemaEntrega],
  ];

  it.each(casos)('POST %s trae un ejemplo completo que la API acepta', (ruta, esquema) => {
    const ejemplo = ejemploDe(ruta);

    expect(ejemplo).toBeDefined();
    expect(esquema.safeParse(ejemplo).error?.issues).toBeUndefined();
  });
});

describe('Versión de la documentación OpenAPI', () => {
  it('coincide con la versión de package.json (Swagger muestra la versión real)', () => {
    const { version } = JSON.parse(readFileSync(resolve('package.json'), 'utf-8')) as { version: string };

    expect(especificacionOpenApi.info.version).toBe(version);
  });
});

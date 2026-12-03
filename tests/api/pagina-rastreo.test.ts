import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/api/app';
import { crearDependencias } from '../../src/api/dependencias';
import { RelojFalso } from '../helpers/fabricas';

let app: Express;

beforeAll(async () => {
  const deps = await crearDependencias({
    jwtSecreto: 'secreto-de-pruebas-con-mas-de-32-caracteres',
    reloj: new RelojFalso(),
    mostrarSms: () => {},
  });
  app = crearApp(deps, { rastreoLimitePorMinuto: 100 });
});

describe('Página pública de rastreo', () => {
  it('se sirve en la raíz como HTML con el formulario de búsqueda', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<form');
    expect(res.text).toMatch(/name="codigo"/);
  });

  it('carga sus scripts y estilos como archivos propios, sin código en línea (la CSP los bloquearía)', async () => {
    const html = (await request(app).get('/')).text;

    expect(html).toMatch(/<script src="\/rastreo\.js" type="module"><\/script>/);
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    expect(html).not.toMatch(/\son[a-z]+="/); // sin onclick, onsubmit...

    const js = await request(app).get('/rastreo.js');
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toMatch(/javascript/);
    const css = await request(app).get('/estilos.css');
    expect(css.status).toBe(200);
    expect(css.headers['content-type']).toMatch(/css/);
  });

  it('se entrega con las cabeceras de seguridad de helmet (CSP que solo permite scripts propios)', async () => {
    const res = await request(app).get('/');

    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('no reemplaza a la API: las rutas inexistentes siguen respondiendo 404 en JSON', async () => {
    const res = await request(app).get('/no-existe');

    expect(res.status).toBe(404);
    expect(res.body.error.codigo).toBe('RUTA_NO_ENCONTRADA');
  });
});

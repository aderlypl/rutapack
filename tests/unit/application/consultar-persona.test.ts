import { describe, expect, it } from 'vitest';
import type { ConsultaDni, ResultadoConsultaDni } from '../../../src/application/ports';
import { ConsultarPersona } from '../../../src/application/use-cases/ConsultarPersona';

const servicioQueResponde = (resultado: ResultadoConsultaDni): ConsultaDni => ({
  consultar: async () => resultado,
});

describe('ConsultarPersona', () => {
  it('devuelve el nombre cuando el DNI existe', async () => {
    const caso = new ConsultarPersona(servicioQueResponde({ estado: 'ENCONTRADO', nombre: 'Luis Pérez Rojas' }));
    expect(await caso.ejecutar('71234567')).toEqual({ dni: '71234567', encontrado: true, nombre: 'Luis Pérez Rojas' });
  });

  it('indica que el DNI no existe cuando el servicio responde', async () => {
    const caso = new ConsultarPersona(servicioQueResponde({ estado: 'NO_ENCONTRADO' }));
    expect(await caso.ejecutar('11111111')).toMatchObject({ encontrado: false, servicioDisponible: true });
  });

  it('pide ingreso manual cuando el servicio no está disponible (fallback)', async () => {
    const caso = new ConsultarPersona(servicioQueResponde({ estado: 'NO_DISPONIBLE' }));
    const r = await caso.ejecutar('71234567');
    expect(r).toMatchObject({ encontrado: false, servicioDisponible: false });
    expect(r.encontrado === false && r.mensaje).toMatch(/ingrese el nombre manualmente/);
  });

  it('valida el formato del DNI antes de llamar al servicio externo', async () => {
    let llamadas = 0;
    const caso = new ConsultarPersona({
      consultar: async () => {
        llamadas++;
        return { estado: 'NO_ENCONTRADO' };
      },
    });
    await expect(caso.ejecutar('123')).rejects.toThrow(/8 dígitos/);
    expect(llamadas).toBe(0);
  });
});

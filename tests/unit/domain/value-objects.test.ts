import { describe, expect, it } from 'vitest';
import { ClaveRecojo } from '../../../src/domain/value-objects/ClaveRecojo';
import { CodigoRastreo } from '../../../src/domain/value-objects/CodigoRastreo';
import { Contacto } from '../../../src/domain/value-objects/Contacto';
import { Dinero } from '../../../src/domain/value-objects/Dinero';
import { Dni } from '../../../src/domain/value-objects/Dni';

describe('Dinero', () => {
  it('evita errores de redondeo trabajando en céntimos', () => {
    expect(Dinero.deSoles(0.1).sumar(Dinero.deSoles(0.2)).equals(Dinero.deSoles(0.3))).toBe(true);
  });

  it('multiplica redondeando al céntimo', () => {
    expect(Dinero.deSoles(19).multiplicar(1.5).toString()).toBe('S/ 28.50');
  });

  it('rechaza montos negativos', () => {
    expect(() => Dinero.deSoles(-1)).toThrow(/Monto inválido/);
  });
});

describe('Dni', () => {
  it.each(['1234567', '123456789', 'ABCDEFGH', ''])('rechaza "%s"', (valor) => {
    expect(() => Dni.crear(valor)).toThrow(/8 dígitos/);
  });

  it('acepta 8 dígitos e ignora espacios', () => {
    expect(Dni.crear(' 71234567 ').valor).toBe('71234567');
  });
});

describe('Contacto', () => {
  it('exige celular peruano de 9 dígitos que empiece en 9', () => {
    expect(() => Contacto.crear({ dni: '71234567', nombre: 'Luis Pérez', celular: '812345678' })).toThrow(/Celular/);
  });
});

describe('CodigoRastreo', () => {
  it('genera el formato AGENCIA-AÑO-SECUENCIA con ceros a la izquierda', () => {
    expect(CodigoRastreo.generar('AYA', 2026, 123).valor).toBe('AYA-2026-000123');
  });

  it('normaliza a mayúsculas al consultar', () => {
    expect(CodigoRastreo.desde('aya-2026-000123').valor).toBe('AYA-2026-000123');
  });

  it('rechaza formatos incorrectos', () => {
    expect(() => CodigoRastreo.desde('AYA-26-123')).toThrow(/inválido/);
  });
});

describe('ClaveRecojo', () => {
  it('solo acepta 4 dígitos', () => {
    expect(() => ClaveRecojo.crear('12a4')).toThrow();
    expect(ClaveRecojo.crear('0042').coincide('0042')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  crearEstrategiaTarifa,
  TarifaEstandar,
  TarifaExpress,
  type TarifaRuta,
} from '../../../src/domain/tarifa/EstrategiaTarifa';
import { Dinero } from '../../../src/domain/value-objects/Dinero';
import { Paquete } from '../../../src/domain/value-objects/Paquete';

const AYA_LIM: TarifaRuta = {
  origen: 'AYA',
  destino: 'LIM',
  precioBase: Dinero.deSoles(10),
  precioPorKg: Dinero.deSoles(3),
  diasEstimados: 2,
};

describe('Paquete: peso facturable', () => {
  it('usa el peso real cuando es mayor que el volumétrico, redondeado al kg superior', () => {
    // 30×20×10 = 6000 cm³ / 5000 = 1.2 kg volumétrico; real 2.3 kg → 3 kg
    const p = Paquete.crear({ tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: '' });
    expect(p.pesoVolumetricoKg).toBeCloseTo(1.2);
    expect(p.pesoFacturableKg).toBe(3);
  });

  it('usa el peso volumétrico cuando la caja es grande y liviana', () => {
    // 50×40×30 = 60000 / 5000 = 12 kg volumétrico; real 2 kg
    const p = Paquete.crear({ tipo: 'PAQUETE', pesoKg: 2, dimensiones: { largo: 50, ancho: 40, alto: 30 }, descripcion: '' });
    expect(p.pesoFacturableKg).toBe(12);
  });

  it('no permite exceder el peso máximo por tipo', () => {
    expect(() =>
      Paquete.crear({ tipo: 'SOBRE', pesoKg: 1, dimensiones: { largo: 30, ancho: 20, alto: 1 }, descripcion: '' }),
    ).toThrow(/no puede pesar más de 0.5 kg/);
  });

  it('rechaza peso cero o dimensiones inválidas', () => {
    expect(() => Paquete.crear({ tipo: 'PAQUETE', pesoKg: 0, dimensiones: { largo: 1, ancho: 1, alto: 1 }, descripcion: '' })).toThrow();
    expect(() => Paquete.crear({ tipo: 'PAQUETE', pesoKg: 1, dimensiones: { largo: 0, ancho: 1, alto: 1 }, descripcion: '' })).toThrow();
  });
});

describe('Estrategias de tarifa', () => {
  const paquete = Paquete.crear({ tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: '' });

  it('estándar = base + precio por kg × peso facturable', () => {
    // 10 + 3 × 3 = 19
    expect(new TarifaEstandar().calcular(paquete, AYA_LIM).toString()).toBe('S/ 19.00');
    expect(new TarifaEstandar().diasEstimados(AYA_LIM)).toBe(2);
  });

  it('express aplica 50% de recargo y reduce los días a la mitad', () => {
    const express = new TarifaExpress();
    expect(express.calcular(paquete, AYA_LIM).toString()).toBe('S/ 28.50');
    expect(express.diasEstimados(AYA_LIM)).toBe(1);
  });

  it('la fábrica devuelve la estrategia según el servicio', () => {
    expect(crearEstrategiaTarifa('ESTANDAR')).toBeInstanceOf(TarifaEstandar);
    expect(crearEstrategiaTarifa('EXPRESS')).toBeInstanceOf(TarifaExpress);
  });
});

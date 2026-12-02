import { describe, expect, it } from 'vitest';
import { Envio } from '../../../src/domain/envio/Envio';
import { EstadoEnvio } from '../../../src/domain/envio/EstadoEnvio';
import { DomainError } from '../../../src/domain/errors/DomainError';
import { CLAVE, crearEnvio, DNI_DESTINATARIO, horasDespues, llevarHastaDisponible } from '../../helpers/fabricas';

/**
 * La instantánea (patrón Memento) permite guardar y reconstruir el agregado
 * sin que el dominio conozca la base de datos.
 */
describe('Instantánea del envío', () => {
  it('es un objeto de datos planos que sobrevive a una serialización', () => {
    const envio = crearEnvio();
    const instantanea = envio.instantanea();

    expect(instantanea).toMatchObject({
      codigo: 'AYA-2026-000001',
      clave: CLAVE,
      remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
      autorizado: { dni: '40404040', nombre: 'Rosa Pérez' },
      paquete: { tipo: 'PAQUETE', pesoKg: 2, dimensiones: { largo: 20, ancho: 20, alto: 10 } },
      tarifaCentimos: 1600,
      historial: [expect.objectContaining({ estado: EstadoEnvio.REGISTRADO, agencia: 'AYA' })],
    });
    expect(instantanea.entrega).toBeUndefined();
  });

  it('reconstruye un envío equivalente: mismo estado, historial y reglas', () => {
    const original = crearEnvio();
    const disponible = llevarHastaDisponible(original);

    const restaurado = Envio.desdeInstantanea(original.instantanea());

    expect(restaurado.estado).toBe(EstadoEnvio.DISPONIBLE_PARA_RECOJO);
    expect(restaurado.historial).toEqual(original.historial);
    expect(restaurado.tarifa.centimos).toBe(1600);
    // La clave y el almacenaje siguen funcionando tras restaurar.
    const despues = horasDespues(disponible, 24 * 10);
    expect(restaurado.calcularAlmacenaje(despues).toString()).toBe('S/ 6.00');
    restaurado.entregar({
      dni: DNI_DESTINATARIO,
      nombre: 'Luis Pérez Rojas',
      clave: CLAVE,
      fechaHora: despues,
      agente: 'counter.lim',
      montoCobrado: restaurado.montoPorCobrar(despues),
    });
    expect(restaurado.estado).toBe(EstadoEnvio.ENTREGADO);
  });

  it('conserva los datos de la entrega', () => {
    const envio = crearEnvio();
    const disponible = llevarHastaDisponible(envio);
    envio.entregar({ dni: '40404040', nombre: 'Rosa Pérez', clave: CLAVE, fechaHora: disponible, agente: 'counter.lim' });

    const restaurado = Envio.desdeInstantanea(envio.instantanea());

    expect(restaurado.entrega).toEqual(envio.entrega);
    expect(restaurado.entrega?.esDestinatario).toBe(false);
  });

  it('conserva la dirección de entrega a domicilio y un envío sin autorizado', () => {
    const envio = crearEnvio({
      modalidad: 'ENTREGA_A_DOMICILIO',
      direccionEntrega: 'Jr. Lima 123',
      autorizado: undefined,
    });
    const instantanea = envio.instantanea();

    expect(instantanea.direccionEntrega).toBe('Jr. Lima 123');
    expect(instantanea.autorizado).toBeUndefined();
    expect(Envio.desdeInstantanea(instantanea).modalidad).toBe('ENTREGA_A_DOMICILIO');
  });

  it('rechaza un historial guardado que salta estados (datos corruptos)', () => {
    const instantanea = crearEnvio().instantanea();
    instantanea.historial.push({
      estado: EstadoEnvio.ENTREGADO,
      agencia: 'LIM',
      fechaHora: horasDespues(instantanea.fechaHoraRegistro, 1),
      responsable: 'x',
    });

    expect(() => Envio.desdeInstantanea(instantanea)).toThrow(DomainError);
  });

  it('rechaza un historial que no empieza en REGISTRADO', () => {
    const instantanea = crearEnvio().instantanea();
    instantanea.historial = [];

    expect(() => Envio.desdeInstantanea(instantanea)).toThrow(/historial/i);
  });

  it('rechaza datos de entrega en un envío que no fue entregado', () => {
    const entregado = crearEnvio();
    const disponible = llevarHastaDisponible(entregado);
    entregado.entregar({ dni: DNI_DESTINATARIO, nombre: 'Luis', clave: CLAVE, fechaHora: disponible, agente: 'c' });
    const instantanea = { ...crearEnvio().instantanea(), entrega: entregado.instantanea().entrega };

    expect(() => Envio.desdeInstantanea(instantanea)).toThrow(/entrega/i);
  });
});

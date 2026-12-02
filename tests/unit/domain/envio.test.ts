import { describe, expect, it } from 'vitest';
import { Envio, type RegistrarEnvioProps } from '../../../src/domain/envio/Envio';
import { EstadoEnvio } from '../../../src/domain/envio/EstadoEnvio';
import { Dinero } from '../../../src/domain/value-objects/Dinero';
import {
  CLAVE,
  crearEnvio,
  diasDespues,
  DNI_AUTORIZADO,
  DNI_DESTINATARIO,
  horasDespues,
  INICIO,
  llevarHastaDisponible,
} from '../../helpers/fabricas';

describe('Envio: registro', () => {
  it('nace REGISTRADO con el primer evento de rastreo en la agencia de origen', () => {
    const envio = crearEnvio();
    expect(envio.estado).toBe(EstadoEnvio.REGISTRADO);
    expect(envio.historial).toHaveLength(1);
    expect(envio.historial[0]).toMatchObject({ estado: 'REGISTRADO', agencia: 'AYA', fechaHora: INICIO });
  });

  it('no permite origen y destino iguales', () => {
    expect(() => crearEnvio({ agenciaDestino: 'AYA' })).toThrow(/misma/);
  });

  it('exige dirección para entrega a domicilio', () => {
    expect(() => crearEnvio({ modalidad: 'ENTREGA_A_DOMICILIO' })).toThrow(/dirección/);
  });
});

describe('Envio: movimientos y rastreo', () => {
  it('registra cada movimiento con fecha, hora y agencia en orden', () => {
    const envio = crearEnvio();
    llevarHastaDisponible(envio);

    expect(envio.estado).toBe(EstadoEnvio.DISPONIBLE_PARA_RECOJO);
    expect(envio.historial.map((e) => e.estado)).toEqual([
      'REGISTRADO',
      'EN_ALMACEN_ORIGEN',
      'EN_TRANSITO',
      'EN_ALMACEN_DESTINO',
      'DISPONIBLE_PARA_RECOJO',
    ]);
  });

  it('no permite saltarse estados', () => {
    const envio = crearEnvio();
    expect(() =>
      envio.registrarMovimiento({ estado: EstadoEnvio.EN_TRANSITO, agencia: 'AYA', fechaHora: horasDespues(INICIO, 1), responsable: 'op' }),
    ).toThrow(/No se puede pasar de REGISTRADO a EN_TRANSITO/);
  });

  it('no permite eventos con fecha anterior al último', () => {
    const envio = crearEnvio();
    expect(() =>
      envio.registrarMovimiento({ estado: EstadoEnvio.EN_ALMACEN_ORIGEN, agencia: 'AYA', fechaHora: horasDespues(INICIO, -1), responsable: 'op' }),
    ).toThrow(/anterior/);
  });

  it('no permite marcar ENTREGADO como un movimiento simple', () => {
    const envio = crearEnvio();
    llevarHastaDisponible(envio);
    expect(() =>
      envio.registrarMovimiento({ estado: EstadoEnvio.ENTREGADO, agencia: 'LIM', fechaHora: diasDespues(INICIO, 3), responsable: 'op' }),
    ).toThrow(/operación de entrega/);
  });

  it('un envío de recojo en agencia no puede salir a reparto', () => {
    const envio = crearEnvio();
    const pasos = [EstadoEnvio.EN_ALMACEN_ORIGEN, EstadoEnvio.EN_TRANSITO, EstadoEnvio.EN_ALMACEN_DESTINO];
    pasos.forEach((estado, i) =>
      envio.registrarMovimiento({ estado, agencia: 'LIM', fechaHora: horasDespues(INICIO, i + 1), responsable: 'op' }),
    );
    expect(() =>
      envio.registrarMovimiento({ estado: EstadoEnvio.EN_REPARTO, agencia: 'LIM', fechaHora: horasDespues(INICIO, 5), responsable: 'op' }),
    ).toThrow(/recojo en agencia/);
  });

  it('el historial devuelto no se puede modificar desde fuera', () => {
    const envio = crearEnvio();
    (envio.historial as unknown[]).push({ estado: 'ENTREGADO' });
    expect(envio.historial).toHaveLength(1);
  });
});

describe('Envio: recojo', () => {
  function envioDisponible(overrides: Partial<RegistrarEnvioProps> = {}) {
    const envio = crearEnvio(overrides);
    const disponibleDesde = llevarHastaDisponible(envio);
    return { envio, disponibleDesde };
  }

  it('entrega al destinatario con DNI y clave correctos y registra fecha y hora', () => {
    const { envio, disponibleDesde } = envioDisponible();
    const fechaRecojo = horasDespues(disponibleDesde, 3);

    envio.entregar({ dni: DNI_DESTINATARIO, nombre: 'Luis Pérez Rojas', clave: CLAVE, fechaHora: fechaRecojo, agente: 'counter.lim03' });

    expect(envio.estado).toBe(EstadoEnvio.ENTREGADO);
    expect(envio.entrega).toMatchObject({ recibidoPorDni: DNI_DESTINATARIO, esDestinatario: true, fechaHora: fechaRecojo });
  });

  it('permite que recoja la persona autorizada', () => {
    const { envio, disponibleDesde } = envioDisponible();
    envio.entregar({ dni: DNI_AUTORIZADO, nombre: 'Rosa Pérez', clave: CLAVE, fechaHora: horasDespues(disponibleDesde, 1), agente: 'c' });
    expect(envio.entrega?.esDestinatario).toBe(false);
    expect(envio.historial.at(-1)?.observacion).toContain('persona autorizada');
  });

  it('rechaza a una persona que no es destinatario ni autorizado', () => {
    const { envio, disponibleDesde } = envioDisponible();
    expect(() =>
      envio.entregar({ dni: '11111111', nombre: 'Otro', clave: CLAVE, fechaHora: horasDespues(disponibleDesde, 1), agente: 'c' }),
    ).toThrow(/destinatario o la persona autorizada/);
  });

  it('rechaza una clave incorrecta', () => {
    const { envio, disponibleDesde } = envioDisponible();
    expect(() =>
      envio.entregar({ dni: DNI_DESTINATARIO, nombre: 'Luis', clave: '0000', fechaHora: horasDespues(disponibleDesde, 1), agente: 'c' }),
    ).toThrow(/clave/);
  });

  it('no entrega un envío que todavía está en tránsito', () => {
    const envio = crearEnvio();
    expect(() =>
      envio.entregar({ dni: DNI_DESTINATARIO, nombre: 'Luis', clave: CLAVE, fechaHora: horasDespues(INICIO, 1), agente: 'c' }),
    ).toThrow(/no se puede entregar en estado REGISTRADO/);
  });

  it('contra entrega: exige cobrar el flete antes de entregar', () => {
    const { envio, disponibleDesde } = envioDisponible({ formaPago: 'CONTRA_ENTREGA' });
    const fecha = horasDespues(disponibleDesde, 1);
    const datos = { dni: DNI_DESTINATARIO, nombre: 'Luis', clave: CLAVE, fechaHora: fecha, agente: 'c' };

    expect(() => envio.entregar(datos)).toThrow(/S\/ 16.00/);
    envio.entregar({ ...datos, montoCobrado: Dinero.deSoles(16) });
    expect(envio.entrega?.montoCobrado.soles).toBe(16);
  });
});

describe('Envio: almacenaje y devolución', () => {
  it('los primeros 7 días en agencia son gratis', () => {
    const envio = crearEnvio();
    const disponibleDesde = llevarHastaDisponible(envio);
    expect(envio.calcularAlmacenaje(diasDespues(disponibleDesde, 7)).soles).toBe(0);
  });

  it('cobra S/ 2 por cada día adicional', () => {
    const envio = crearEnvio();
    const disponibleDesde = llevarHastaDisponible(envio);
    expect(envio.calcularAlmacenaje(diasDespues(disponibleDesde, 10)).toString()).toBe('S/ 6.00');
  });

  it('suma flete contra entrega + almacenaje en el monto por cobrar', () => {
    const envio = crearEnvio({ formaPago: 'CONTRA_ENTREGA' });
    const disponibleDesde = llevarHastaDisponible(envio);
    expect(envio.montoPorCobrar(diasDespues(disponibleDesde, 9)).toString()).toBe('S/ 20.00');
  });

  it('solo se devuelve después de 30 días disponible', () => {
    const envio = crearEnvio();
    const disponibleDesde = llevarHastaDisponible(envio);

    expect(() => envio.devolver(diasDespues(disponibleDesde, 29), 'admin')).toThrow(/lleva 29/);
    envio.devolver(diasDespues(disponibleDesde, Envio.DIAS_PARA_DEVOLUCION), 'admin');
    expect(envio.estado).toBe(EstadoEnvio.DEVUELTO);
  });
});

import { describe, expect, it } from 'vitest';
import type { EventoEnvio } from '../../../src/application/eventos';
import { NotificarPorSms } from '../../../src/application/use-cases/NotificarPorSms';
import { PublicadorEnProceso } from '../../../src/infrastructure/mensajeria/PublicadorEnProceso';
import { NotificadorCaido, NotificadorEspia } from '../../helpers/fabricas';

const BASE = { id: '7f1c0d5e-1111-4222-8333-944455556666', ocurridoEn: '2026-10-01T14:00:00.000Z', codigo: 'AYA-2026-000001' };

const REGISTRADO: EventoEnvio = {
  ...BASE,
  tipo: 'EnvioRegistrado',
  agenciaOrigen: 'AYA',
  agenciaDestino: 'LIM',
  celularDestinatario: '987654321',
};

describe('NotificarPorSms (consumidor de eventos)', () => {
  it('EnvioRegistrado: avisa al destinatario con el código para rastrear', async () => {
    const sms = new NotificadorEspia();
    await new NotificarPorSms(sms).manejar(REGISTRADO);

    expect(sms.enviados).toEqual([{ celular: '987654321', mensaje: expect.stringContaining('AYA-2026-000001') }]);
    expect(sms.enviados[0]?.mensaje).toMatch(/desde AYA/);
  });

  it('EnvioDisponible: avisa que puede recoger con DNI y clave', async () => {
    const sms = new NotificadorEspia();
    await new NotificarPorSms(sms).manejar({ ...BASE, tipo: 'EnvioDisponible', agencia: 'LIM', celularDestinatario: '987654321' });

    expect(sms.enviados[0]?.mensaje).toMatch(/disponible en la agencia LIM.*DNI y la clave/);
  });

  it('EnvioEnReparto: avisa que llegará hoy a su domicilio', async () => {
    const sms = new NotificadorEspia();
    await new NotificarPorSms(sms).manejar({ ...BASE, tipo: 'EnvioEnReparto', celularDestinatario: '987654321' });

    expect(sms.enviados[0]?.mensaje).toMatch(/salió a reparto/);
  });

  it('EnvioEntregado: avisa al REMITENTE que su envío fue entregado', async () => {
    const sms = new NotificadorEspia();
    await new NotificarPorSms(sms).manejar({ ...BASE, tipo: 'EnvioEntregado', agencia: 'LIM', celularRemitente: '966111222' });

    expect(sms.enviados).toEqual([{ celular: '966111222', mensaje: expect.stringMatching(/fue entregado en LIM/) }]);
  });

  it('propaga la falla del proveedor para que el consumidor reintente o la mande a la cola de fallidos', async () => {
    await expect(new NotificarPorSms(new NotificadorCaido()).manejar(REGISTRADO)).rejects.toThrow(/SMS/);
  });
});

describe('PublicadorEnProceso (sin RabbitMQ)', () => {
  it('entrega cada evento a todos los manejadores', async () => {
    const recibidos: string[] = [];
    const publicador = new PublicadorEnProceso([
      { manejar: async (e) => void recibidos.push(`a:${e.tipo}`) },
      { manejar: async (e) => void recibidos.push(`b:${e.tipo}`) },
    ]);

    await publicador.publicar(REGISTRADO);

    expect(recibidos).toEqual(['a:EnvioRegistrado', 'b:EnvioRegistrado']);
  });

  it('una falla en un manejador no afecta a los demás ni a quien publica', async () => {
    const fallas: unknown[] = [];
    const sms = new NotificadorEspia();
    const publicador = new PublicadorEnProceso(
      [{ manejar: async () => Promise.reject(new Error('roto')) }, new NotificarPorSms(sms)],
      (error) => fallas.push(error),
    );

    await expect(publicador.publicar(REGISTRADO)).resolves.toBeUndefined();
    expect(sms.enviados).toHaveLength(1);
    expect(fallas).toHaveLength(1);
  });
});

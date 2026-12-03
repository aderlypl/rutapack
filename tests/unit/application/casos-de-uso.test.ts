import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeneradorClaveRecojo } from '../../../src/application/ports';
import { ConsultarRastreo } from '../../../src/application/use-cases/ConsultarRastreo';
import { EntregarEnvio } from '../../../src/application/use-cases/EntregarEnvio';
import { RegistrarEnvio, type RegistrarEnvioComando } from '../../../src/application/use-cases/RegistrarEnvio';
import { RegistrarMovimiento } from '../../../src/application/use-cases/RegistrarMovimiento';
import { EstadoEnvio } from '../../../src/domain/envio/EstadoEnvio';
import { ClaveRecojo } from '../../../src/domain/value-objects/ClaveRecojo';
import {
  EnvioRepositoryEnMemoria,
  GeneradorCodigoSecuencial,
  TarifarioEnMemoria,
} from '../../../src/infrastructure/memoria';
import { PublicadorCaido, PublicadorEspia, RelojFalso } from '../../helpers/fabricas';

const claveFija: GeneradorClaveRecojo = { generar: () => ClaveRecojo.crear('4821') };

const comandoBase: RegistrarEnvioComando = {
  remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
  destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
  agenciaOrigen: 'AYA',
  agenciaDestino: 'LIM',
  paquete: { tipo: 'PAQUETE', pesoKg: 2.3, dimensiones: { largo: 30, ancho: 20, alto: 10 }, descripcion: 'Ropa' },
  servicio: 'ESTANDAR',
  modalidad: 'RECOJO_EN_AGENCIA',
  formaPago: 'PAGADO',
  responsable: 'counter.aya01',
};

describe('Casos de uso', () => {
  let envios: EnvioRepositoryEnMemoria;
  let reloj: RelojFalso;
  let registrar: RegistrarEnvio;
  let mover: RegistrarMovimiento;
  let entregar: EntregarEnvio;
  let rastrear: ConsultarRastreo;
  let eventos: PublicadorEspia;

  beforeEach(() => {
    envios = new EnvioRepositoryEnMemoria();
    reloj = new RelojFalso();
    eventos = new PublicadorEspia();
    registrar = new RegistrarEnvio(envios, new TarifarioEnMemoria(), new GeneradorCodigoSecuencial(), claveFija, reloj, eventos);
    mover = new RegistrarMovimiento(envios, reloj, eventos);
    entregar = new EntregarEnvio(envios, reloj, eventos);
    rastrear = new ConsultarRastreo(envios);
  });

  describe('RegistrarEnvio', () => {
    it('calcula la tarifa, genera código y clave, y guarda el envío', async () => {
      const guardar = vi.spyOn(envios, 'guardar');

      const r = await registrar.ejecutar(comandoBase);

      expect(r).toMatchObject({ codigo: 'AYA-2026-000001', claveRecojo: '4821', tarifa: 19, pesoFacturableKg: 3, estado: 'REGISTRADO' });
      expect(r.fechaEstimadaLlegada).toBe('2026-10-03T14:00:00.000Z');
      expect(guardar).toHaveBeenCalledOnce();
    });

    it('genera códigos correlativos', async () => {
      await registrar.ejecutar(comandoBase);
      const segundo = await registrar.ejecutar(comandoBase);
      expect(segundo.codigo).toBe('AYA-2026-000002');
    });

    it('publica el evento EnvioRegistrado sin datos sensibles (ni clave ni DNI)', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);

      expect(eventos.publicados).toEqual([
        {
          tipo: 'EnvioRegistrado',
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          ocurridoEn: '2026-10-01T14:00:00.000Z',
          codigo,
          agenciaOrigen: 'AYA',
          agenciaDestino: 'LIM',
          celularDestinatario: '987654321',
        },
      ]);
      expect(JSON.stringify(eventos.publicados)).not.toMatch(/4821|71234567|45678912/);
    });

    it('registra el envío aunque no se pueda publicar el evento', async () => {
      const conMensajeriaCaida = new RegistrarEnvio(
        envios,
        new TarifarioEnMemoria(),
        new GeneradorCodigoSecuencial(),
        claveFija,
        reloj,
        new PublicadorCaido(),
      );
      const { codigo } = await conMensajeriaCaida.ejecutar(comandoBase);
      expect((await rastrear.ejecutar(codigo)).estado).toBe('REGISTRADO');
    });

    it('falla si no hay servicio en esa ruta y no guarda nada', async () => {
      const guardar = vi.spyOn(envios, 'guardar');
      await expect(registrar.ejecutar({ ...comandoBase, agenciaDestino: 'PIU' })).rejects.toThrow(/No hay servicio/);
      expect(guardar).not.toHaveBeenCalled();
    });
  });

  describe('Flujo completo: registro → movimientos → recojo → rastreo', () => {
    it('deja el historial completo con fecha y hora de cada paso', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);

      for (const [estado, agencia] of [
        [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
        [EstadoEnvio.EN_TRANSITO, 'AYA'],
        [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
        [EstadoEnvio.DISPONIBLE_PARA_RECOJO, 'LIM'],
      ] as const) {
        reloj.avanzarHoras(6);
        await mover.ejecutar({ codigo, estado, agencia, responsable: 'operador' });
      }

      reloj.avanzarHoras(2);
      const entrega = await entregar.ejecutar({ codigo, dni: '71234567', nombre: 'Luis Pérez Rojas', clave: '4821', agente: 'counter.lim03' });
      expect(entrega).toMatchObject({ recibidoPor: 'Luis Pérez Rojas', esDestinatario: true, fechaHoraEntrega: '2026-10-02T16:00:00.000Z' });

      const rastreo = await rastrear.ejecutar(codigo.toLowerCase());
      expect(rastreo.estado).toBe('ENTREGADO');
      expect(rastreo.destinatario).toBe('L. P. R.');
      expect(rastreo.eventos).toHaveLength(6);
      expect(rastreo.eventos.map((e) => e.fechaHora)).toEqual([...rastreo.eventos.map((e) => e.fechaHora)].sort());
      // La observación interna de la entrega ("Entregado a Luis Pérez Rojas") no llega al público.
      expect(JSON.stringify(rastreo)).not.toMatch(/Luis|Pérez|Rojas/);
    });

    it('publica EnvioDisponible solo cuando el envío queda listo para recojo', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);
      eventos.publicados.length = 0;

      for (const [estado, agencia] of [
        [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
        [EstadoEnvio.EN_TRANSITO, 'AYA'],
        [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
      ] as const) {
        await mover.ejecutar({ codigo, estado, agencia, responsable: 'operador' });
      }
      expect(eventos.publicados).toHaveLength(0);

      await mover.ejecutar({ codigo, estado: EstadoEnvio.DISPONIBLE_PARA_RECOJO, agencia: 'LIM', responsable: 'operador' });
      expect(eventos.publicados).toEqual([
        expect.objectContaining({ tipo: 'EnvioDisponible', codigo, agencia: 'LIM', celularDestinatario: '987654321' }),
      ]);
    });

    it('publica EnvioEnReparto para la entrega a domicilio', async () => {
      const { codigo } = await registrar.ejecutar({
        ...comandoBase,
        modalidad: 'ENTREGA_A_DOMICILIO',
        direccionEntrega: 'Av. Brasil 450',
      });
      for (const [estado, agencia] of [
        [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
        [EstadoEnvio.EN_TRANSITO, 'AYA'],
        [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
        [EstadoEnvio.EN_REPARTO, 'LIM'],
      ] as const) {
        await mover.ejecutar({ codigo, estado, agencia, responsable: 'operador' });
      }
      expect(eventos.publicados.at(-1)).toMatchObject({ tipo: 'EnvioEnReparto', codigo });
    });

    it('publica EnvioEntregado para avisar al remitente', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);
      for (const [estado, agencia] of [
        [EstadoEnvio.EN_ALMACEN_ORIGEN, 'AYA'],
        [EstadoEnvio.EN_TRANSITO, 'AYA'],
        [EstadoEnvio.EN_ALMACEN_DESTINO, 'LIM'],
        [EstadoEnvio.DISPONIBLE_PARA_RECOJO, 'LIM'],
      ] as const) {
        await mover.ejecutar({ codigo, estado, agencia, responsable: 'operador' });
      }
      await entregar.ejecutar({ codigo, dni: '71234567', nombre: 'Luis Pérez Rojas', clave: '4821', agente: 'counter.lim' });

      expect(eventos.publicados.at(-1)).toMatchObject({
        tipo: 'EnvioEntregado',
        codigo,
        agencia: 'LIM',
        celularRemitente: '966111222',
      });
    });

    it('la consulta pública no incluye las observaciones internas de los operadores', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);
      await mover.ejecutar({
        codigo,
        estado: EstadoEnvio.EN_ALMACEN_ORIGEN,
        agencia: 'AYA',
        responsable: 'operador',
        observacion: 'Llamar a la Sra. Ana al 966111222 antes de despachar',
      });

      const rastreo = await rastrear.ejecutar(codigo);
      expect(rastreo.eventos.every((e) => !('observacion' in e))).toBe(true);
      expect(JSON.stringify(rastreo)).not.toContain('966111222');
    });

    it('la consulta pública no expone DNI, celular ni clave', async () => {
      const { codigo } = await registrar.ejecutar(comandoBase);
      const texto = JSON.stringify(await rastrear.ejecutar(codigo));
      expect(texto).not.toMatch(/71234567|987654321|4821|counter\.aya01/);
    });

    it('responde "no encontrado" para un código inexistente', async () => {
      await expect(rastrear.ejecutar('AYA-2026-999999')).rejects.toMatchObject({ code: 'ENVIO_NO_ENCONTRADO' });
    });
  });
});

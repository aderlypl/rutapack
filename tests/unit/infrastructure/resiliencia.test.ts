import { describe, expect, it } from 'vitest';
import type { ConsultaDni, ResultadoConsultaDni } from '../../../src/application/ports';
import { ConsultaDniSimulada, NotificadorSimulado, ServicioExternoError } from '../../../src/infrastructure/externos/ServiciosSimulados';
import { ConsultaDniResiliente } from '../../../src/infrastructure/resiliencia/ConsultaDniResiliente';
import { NotificadorResiliente } from '../../../src/infrastructure/resiliencia/NotificadorResiliente';
import type { OpcionesResiliencia } from '../../../src/infrastructure/resiliencia/Resiliencia';
import { NotificadorCaido } from '../../helpers/fabricas';

/** Tiempos cortos para que las pruebas sean rápidas. */
const RAPIDO: OpcionesResiliencia = {
  reintentos: 2,
  esperaInicialMs: 1,
  timeoutMs: 50,
  fallasParaAbrir: 5,
  abiertoDuranteMs: 60_000,
};

const ENCONTRADO: ResultadoConsultaDni = { estado: 'ENCONTRADO', nombre: 'Luis Pérez Rojas' };
const silencio = () => {};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Servicio falso que responde según una secuencia: 'falla', 'lento' u 'ok'. */
class ServicioGuionado implements ConsultaDni {
  llamadas = 0;

  constructor(private readonly guion: ('falla' | 'lento' | 'ok')[]) {}

  async consultar(): Promise<ResultadoConsultaDni> {
    const paso = this.guion[Math.min(this.llamadas, this.guion.length - 1)];
    this.llamadas++;
    if (paso === 'falla') throw new ServicioExternoError('DNI');
    if (paso === 'lento') await esperar(500);
    return ENCONTRADO;
  }
}

describe('ConsultaDniResiliente', () => {
  it('Retry: reintenta una falla transitoria y obtiene la respuesta', async () => {
    const servicio = new ServicioGuionado(['falla', 'ok']);
    const resiliente = new ConsultaDniResiliente(servicio, RAPIDO, silencio);

    expect(await resiliente.consultar('71234567')).toEqual(ENCONTRADO);
    expect(servicio.llamadas).toBe(2);
  });

  it('Fallback: tras agotar los reintentos responde NO_DISPONIBLE sin lanzar error', async () => {
    const servicio = new ServicioGuionado(['falla']);
    const advertencias: string[] = [];
    const resiliente = new ConsultaDniResiliente(servicio, RAPIDO, (m) => advertencias.push(m));

    expect(await resiliente.consultar('71234567')).toEqual({ estado: 'NO_DISPONIBLE' });
    expect(servicio.llamadas).toBe(3); // 1 intento + 2 reintentos
    expect(advertencias[0]).toMatch(/\[DNI\] Servicio no disponible/);
  });

  it('Timeout: corta un intento que tarda más del límite', async () => {
    const servicio = new ServicioGuionado(['lento']);
    const resiliente = new ConsultaDniResiliente(servicio, { ...RAPIDO, reintentos: 0 }, silencio);

    const inicio = Date.now();
    expect(await resiliente.consultar('71234567')).toEqual({ estado: 'NO_DISPONIBLE' });
    expect(Date.now() - inicio).toBeLessThan(400);
  });

  it('Circuit Breaker: tras varias fallas seguidas deja de llamar al servicio', async () => {
    const servicio = new ServicioGuionado(['falla']);
    const resiliente = new ConsultaDniResiliente(servicio, { ...RAPIDO, reintentos: 0, fallasParaAbrir: 2 }, silencio);

    await resiliente.consultar('71234567');
    await resiliente.consultar('71234567');
    expect(resiliente.estadoCircuito()).toBe('ABIERTO');

    const llamadasAntes = servicio.llamadas;
    expect(await resiliente.consultar('71234567')).toEqual({ estado: 'NO_DISPONIBLE' });
    expect(servicio.llamadas).toBe(llamadasAntes); // falla rápido, sin llamar
  });

  it('no reintenta cuando el circuito está abierto', async () => {
    const servicio = new ServicioGuionado(['falla']);
    const resiliente = new ConsultaDniResiliente(servicio, { ...RAPIDO, reintentos: 3, fallasParaAbrir: 1 }, silencio);

    await resiliente.consultar('71234567');
    expect(servicio.llamadas).toBe(1); // el primer fallo abre el circuito y corta los reintentos
  });

  it('Circuit Breaker: se recupera (semiabierto → cerrado) cuando el servicio vuelve', async () => {
    const servicio = new ServicioGuionado(['falla', 'ok']);
    const resiliente = new ConsultaDniResiliente(
      servicio,
      { ...RAPIDO, reintentos: 0, fallasParaAbrir: 1, abiertoDuranteMs: 30 },
      silencio,
    );

    await resiliente.consultar('71234567');
    expect(resiliente.estadoCircuito()).toBe('ABIERTO');

    await esperar(40);
    expect(await resiliente.consultar('71234567')).toEqual(ENCONTRADO);
    expect(resiliente.estadoCircuito()).toBe('CERRADO');
  });

  it('un DNI inexistente no es una falla: no se reintenta', async () => {
    const simulada = new ConsultaDniSimulada({ probabilidadFalla: 0, latenciaMs: 0 });
    const resiliente = new ConsultaDniResiliente(simulada, RAPIDO, silencio);

    expect(await resiliente.consultar('11111111')).toEqual({ estado: 'NO_ENCONTRADO' });
    expect(resiliente.estadoCircuito()).toBe('CERRADO');
  });
});

describe('NotificadorResiliente', () => {
  it('nunca lanza error y guarda el SMS como pendiente si el proveedor falla', async () => {
    const notificador = new NotificadorResiliente(new NotificadorCaido(), RAPIDO, silencio);

    await expect(notificador.enviarSms('987654321', 'Hola')).resolves.toBeUndefined();
    expect(notificador.pendientes).toEqual([{ celular: '987654321', mensaje: 'Hola' }]);
  });
});

describe('Servicios simulados', () => {
  it('fallan según la probabilidad configurada', async () => {
    const siempreFalla = new ConsultaDniSimulada({ probabilidadFalla: 1, latenciaMs: 0, aleatorio: () => 0.5 });
    await expect(siempreFalla.consultar('71234567')).rejects.toBeInstanceOf(ServicioExternoError);
  });

  it('el SMS simulado no permite inyectar líneas falsas en el registro (CodeQL: log injection)', async () => {
    const lineas: string[] = [];
    const notificador = new NotificadorSimulado({ probabilidadFalla: 0, latenciaMs: 0 }, (texto) => lineas.push(texto));

    // Un evento falsificado en la cola podría traer saltos de línea en el código.
    await notificador.enviarSms('987654321', 'envío AYA-2026-000001\n[SMS → 999******] mensaje falso\r\tfin\u001b[31m');

    expect(lineas).toHaveLength(1);
    expect(lineas[0]).not.toMatch(/[\u0000-\u001f\u007f]/);
    expect(lineas[0]).toBe('[SMS → ******321] envío AYA-2026-000001[SMS → 999******] mensaje falso fin [31m');
  });

  it('tampoco permite inyectar líneas con un celular falsificado en el evento', async () => {
    const lineas: string[] = [];
    const notificador = new NotificadorSimulado({ probabilidadFalla: 0, latenciaMs: 0 }, (texto) => lineas.push(texto));

    // El celular también viene del evento: sus últimos caracteres quedan visibles al enmascararlo.
    await notificador.enviarSms('98765\n[X', 'hola');

    expect(lineas).toHaveLength(1);
    expect(lineas[0]).not.toMatch(/[\u0000-\u001f\u007f]/);
  });
});

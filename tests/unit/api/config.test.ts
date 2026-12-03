import { describe, expect, it } from 'vitest';
import { cargarConfig, cargarConfigNotificaciones } from '../../../src/api/config';

const SECRETO = 'x'.repeat(32);

describe('cargarConfig', () => {
  it('usa valores por defecto seguros en desarrollo', () => {
    const config = cargarConfig({});
    expect(config).toMatchObject({ puerto: 3000, rastreoLimitePorMinuto: 30, nivelLog: 'info' });
    expect(config.otlpEndpoint).toBeUndefined();
    expect(config.servicioDni.probabilidadFalla).toBe(0);
  });

  it('en producción exige JWT_SECRET de al menos 32 caracteres', () => {
    expect(() => cargarConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => cargarConfig({ NODE_ENV: 'production', JWT_SECRET: 'corto' })).toThrow(/JWT_SECRET/);
    expect(cargarConfig({ NODE_ENV: 'production', JWT_SECRET: SECRETO }).jwtSecreto).toBe(SECRETO);
  });

  it('lee el nivel de log y el colector de trazas', () => {
    const config = cargarConfig({ LOG_LEVEL: 'debug', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://jaeger:4318' });
    expect(config.nivelLog).toBe('debug');
    expect(config.otlpEndpoint).toBe('http://jaeger:4318');
  });

  it('lee cuántos proxies de confianza hay delante (0 por defecto) y rechaza valores inválidos', () => {
    expect(cargarConfig({}).proxiesDeConfianza).toBe(0);
    expect(cargarConfig({ TRUST_PROXY: '1' }).proxiesDeConfianza).toBe(1);
    expect(() => cargarConfig({ TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
    expect(() => cargarConfig({ TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
  });

  it('rechaza un nivel de log desconocido', () => {
    expect(() => cargarConfig({ LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL inválido/);
  });

  it('convierte los porcentajes de falla y rechaza valores fuera de rango', () => {
    const config = cargarConfig({ FALLA_DNI_PORCENTAJE: '50', LATENCIA_SMS_MS: '200' });
    expect(config.servicioDni.probabilidadFalla).toBe(0.5);
    expect(config.servicioSms.latenciaMs).toBe(200);
    expect(() => cargarConfig({ FALLA_SMS_PORCENTAJE: '150' })).toThrow(/Porcentaje inválido/);
  });
});

describe('cargarConfigNotificaciones', () => {
  it('exige RABBITMQ_URL', () => {
    expect(() => cargarConfigNotificaciones({})).toThrow(/RABBITMQ_URL/);
  });

  it('lee la conexión, la simulación de fallas y los reintentos', () => {
    const config = cargarConfigNotificaciones({
      RABBITMQ_URL: 'amqp://rabbitmq',
      FALLA_SMS_PORCENTAJE: '30',
      SMS_REINTENTOS: '5',
    });
    expect(config).toMatchObject({
      rabbitmqUrl: 'amqp://rabbitmq',
      servicioSms: { probabilidadFalla: 0.3, latenciaMs: 0 },
      reintentos: 5,
      nivelLog: 'info',
    });
  });
});

import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { JwtTokenService } from '../../../src/infrastructure/auth/JwtTokenService';
import { ScryptPasswordHasher } from '../../../src/infrastructure/auth/ScryptPasswordHasher';

const SECRETO = 'secreto-de-pruebas-con-mas-de-32-caracteres';
const SESION = { id: 'u1', usuario: 'counter.aya', nombre: 'Counter Ayacucho', rol: 'COUNTER' as const, agencia: 'AYA' };

describe('ScryptPasswordHasher', () => {
  const hasher = new ScryptPasswordHasher();

  it('verifica la contraseña correcta y rechaza la incorrecta', async () => {
    const hash = await hasher.hashear('rutapack123');
    expect(await hasher.verificar('rutapack123', hash)).toBe(true);
    expect(await hasher.verificar('otra', hash)).toBe(false);
  });

  it('usa una sal distinta en cada hash', async () => {
    expect(await hasher.hashear('igual')).not.toBe(await hasher.hashear('igual'));
  });

  it('rechaza un hash con formato inválido', async () => {
    expect(await hasher.verificar('x', 'sin-separador')).toBe(false);
  });
});

describe('JwtTokenService', () => {
  const tokens = new JwtTokenService(SECRETO);

  it('emite y verifica un token con los datos de la sesión', () => {
    expect(tokens.verificar(tokens.emitir(SESION))).toEqual(SESION);
  });

  it('rechaza un token firmado con otro secreto', () => {
    const falso = new JwtTokenService('otro-secreto-distinto-de-32-caracteres!!').emitir(SESION);
    expect(() => tokens.verificar(falso)).toThrow(/inválido o expirado/);
  });

  it('rechaza un token expirado', () => {
    const vencido = new JwtTokenService(SECRETO, -10).emitir(SESION);
    expect(() => tokens.verificar(vencido)).toThrow(/inválido o expirado/);
  });

  it('rechaza un token sin firma ("alg: none")', () => {
    const sinFirma = jwt.sign({ ...SESION, rol: 'ADMIN' }, '', { algorithm: 'none', subject: 'u1', issuer: 'rutapack' });
    expect(() => tokens.verificar(sinFirma)).toThrow(/inválido o expirado/);
  });

  it('rechaza un token válido pero con un rol inexistente', () => {
    const raro = jwt.sign({ usuario: 'x', nombre: 'x', agencia: 'AYA', rol: 'SUPERUSER' }, SECRETO, {
      subject: 'u9',
      issuer: 'rutapack',
    });
    expect(() => tokens.verificar(raro)).toThrow(/contenido inválido/);
  });
});

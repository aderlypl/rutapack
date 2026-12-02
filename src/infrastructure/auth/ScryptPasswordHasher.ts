import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../application/ports';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const LONGITUD_HASH = 64;

/**
 * Hash de contraseñas con scrypt (incluido en Node, sin dependencias nativas).
 * Formato guardado: "<salt hex>:<hash hex>".
 */
export class ScryptPasswordHasher implements PasswordHasher {
  async hashear(plano: string): Promise<string> {
    const salt = randomBytes(16);
    const hash = await scrypt(plano, salt, LONGITUD_HASH);
    return `${salt.toString('hex')}:${hash.toString('hex')}`;
  }

  async verificar(plano: string, almacenado: string): Promise<boolean> {
    const [saltHex, hashHex] = almacenado.split(':');
    if (!saltHex || !hashHex) return false;

    const esperado = Buffer.from(hashHex, 'hex');
    const calculado = await scrypt(plano, Buffer.from(saltHex, 'hex'), esperado.length);
    // Comparación en tiempo constante para no filtrar información por tiempos de respuesta.
    return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
  }
}

/**
 * Validación de entrada con Zod. Se usan objetos estrictos: cualquier campo extra
 * se rechaza (evita "mass assignment", OWASP API3), por ejemplo que alguien envíe
 * `agenciaOrigen` o `tarifa` para manipular el envío.
 */
import { z } from 'zod';

// Mensajes de validación en español (también los que genera Zod por defecto, p. ej. "Demasiado pequeño").
z.config(z.locales.es());

const dni = z.string().regex(/^\d{8}$/, 'Debe tener 8 dígitos');
const nombre = z.string().trim().min(3).max(120);
const celular = z.string().regex(/^9\d{8}$/, 'Celular de 9 dígitos que empiece en 9');
const agencia = z.string().regex(/^[A-Z]{3}$/, 'Código de agencia de 3 letras mayúsculas');
const medidaCm = z.number().positive().max(300);

const contacto = z.strictObject({ dni, nombre, celular });

export const esquemaLogin = z.strictObject({
  usuario: z.string().min(1).max(60),
  password: z.string().min(1).max(200),
});

export const esquemaRegistrarEnvio = z.strictObject({
  remitente: contacto,
  destinatario: contacto,
  autorizado: z.strictObject({ dni, nombre }).optional(),
  agenciaDestino: agencia,
  paquete: z.strictObject({
    tipo: z.enum(['SOBRE', 'PAQUETE', 'CARGA']),
    pesoKg: z.number().positive().max(500),
    dimensiones: z.strictObject({ largo: medidaCm, ancho: medidaCm, alto: medidaCm }),
    descripcion: z.string().max(200).default(''),
  }),
  servicio: z.enum(['ESTANDAR', 'EXPRESS']).default('ESTANDAR'),
  modalidad: z.enum(['RECOJO_EN_AGENCIA', 'ENTREGA_A_DOMICILIO']),
  direccionEntrega: z.string().trim().max(200).optional(),
  formaPago: z.enum(['PAGADO', 'CONTRA_ENTREGA']),
});

export const esquemaMovimiento = z.strictObject({
  estado: z.enum(['EN_ALMACEN_ORIGEN', 'EN_TRANSITO', 'EN_ALMACEN_DESTINO', 'DISPONIBLE_PARA_RECOJO', 'EN_REPARTO']),
  observacion: z.string().max(200).optional(),
});

export const esquemaEntrega = z.strictObject({
  dni,
  nombre,
  clave: z.string().regex(/^\d{4}$/, 'Clave de 4 dígitos'),
  montoCobradoSoles: z.number().nonnegative().max(100_000).optional(),
});

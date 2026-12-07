/** Documentación viva de la API (OpenAPI 3). Se sirve en /docs y /openapi.json. */

const respuestaError = (descripcion: string) => ({
  description: descripcion,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const codigoParam = {
  name: 'codigo',
  in: 'path',
  required: true,
  schema: { type: 'string', example: 'AYA-2026-000001' },
};

const contacto = {
  type: 'object',
  required: ['dni', 'nombre', 'celular'],
  additionalProperties: false,
  properties: {
    dni: { type: 'string', pattern: '^\\d{8}$', example: '71234567' },
    nombre: { type: 'string', example: 'Luis Pérez Rojas' },
    celular: { type: 'string', pattern: '^9\\d{8}$', example: '987654321' },
  },
};

export const especificacionOpenApi = {
  openapi: '3.0.3',
  info: {
    title: 'RutaPack API',
    version: '1.3.2',
    description:
      'Gestión de encomiendas con rastreo. Inicie sesión en /api/auth/login, copie el token y ' +
      'péguelo en "Authorize". Usuarios demo: counter.aya, almacen.aya, counter.lim, almacen.lim, admin ' +
      '(contraseña: rutapack123). Cada respuesta incluye la cabecera X-Correlation-Id para ' +
      'rastrear la petición en los logs; puede enviar la suya (8 a 64 letras, dígitos o guiones).',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Autenticación' },
    { name: 'Envíos', description: 'Operaciones del personal (requieren token)' },
    { name: 'Rastreo', description: 'Consulta pública' },
  ],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              codigo: { type: 'string', example: 'TRANSICION_INVALIDA' },
              mensaje: { type: 'string' },
              detalles: {
                type: 'array',
                items: { type: 'object', properties: { campo: { type: 'string' }, mensaje: { type: 'string' } } },
              },
            },
          },
        },
      },
      Contacto: contacto,
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Estado del servicio y de sus dependencias',
        responses: {
          '200': {
            description:
              'estado: ok | degradado. Incluye los circuitos de DNI y SMS, la base de datos ' +
              '(EN_MEMORIA | DISPONIBLE) y la mensajería (EN_PROCESO | CONECTADA | DESCONECTADA)',
          },
          '503': { description: 'estado: caido — la base de datos no responde' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Autenticación'],
        summary: 'Iniciar sesión y obtener un token JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { usuario: 'counter.aya', password: 'rutapack123' },
              schema: {
                type: 'object',
                required: ['usuario', 'password'],
                properties: {
                  usuario: { type: 'string', example: 'counter.aya' },
                  password: { type: 'string', example: 'rutapack123' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Token emitido (válido 8 horas)' },
          '400': respuestaError('Datos inválidos'),
          '401': respuestaError('Usuario o contraseña incorrectos'),
        },
      },
    },
    '/api/personas/{dni}': {
      get: {
        tags: ['Envíos'],
        summary: 'Autocompletar nombre por DNI (COUNTER). Con Retry, Circuit Breaker, Timeout y Fallback.',
        security: [{ bearer: [] }],
        parameters: [{ name: 'dni', in: 'path', required: true, schema: { type: 'string', example: '71234567' } }],
        responses: {
          '200': {
            description:
              'encontrado=true con el nombre; o encontrado=false con servicioDisponible=false ' +
              'si el servicio externo falla (ingresar el nombre manualmente)',
          },
          '400': respuestaError('DNI con formato inválido'),
          '401': respuestaError('Sin token o token inválido'),
          '403': respuestaError('Rol no permitido'),
        },
      },
    },
    '/api/envios': {
      post: {
        tags: ['Envíos'],
        summary: 'Registrar un envío (COUNTER). La agencia de origen es la del usuario.',
        security: [{ bearer: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                remitente: { dni: '45678912', nombre: 'Ana Quispe Huamán', celular: '966111222' },
                destinatario: { dni: '71234567', nombre: 'Luis Pérez Rojas', celular: '987654321' },
                agenciaDestino: 'LIM',
                paquete: {
                  tipo: 'PAQUETE',
                  pesoKg: 2.3,
                  dimensiones: { largo: 30, ancho: 20, alto: 10 },
                  descripcion: 'Ropa',
                },
                servicio: 'ESTANDAR',
                modalidad: 'RECOJO_EN_AGENCIA',
                formaPago: 'PAGADO',
              },
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['remitente', 'destinatario', 'agenciaDestino', 'paquete', 'modalidad', 'formaPago'],
                properties: {
                  remitente: { $ref: '#/components/schemas/Contacto' },
                  destinatario: { $ref: '#/components/schemas/Contacto' },
                  autorizado: {
                    type: 'object',
                    description: 'Opcional: otra persona que puede recoger el envío',
                    required: ['dni', 'nombre'],
                    properties: {
                      dni: { type: 'string', pattern: '^\\d{8}$', example: '40112233' },
                      nombre: { type: 'string', example: 'Rosa Pérez Rojas' },
                    },
                  },
                  agenciaDestino: { type: 'string', example: 'LIM' },
                  paquete: {
                    type: 'object',
                    required: ['tipo', 'pesoKg', 'dimensiones'],
                    properties: {
                      tipo: { type: 'string', enum: ['SOBRE', 'PAQUETE', 'CARGA'] },
                      pesoKg: { type: 'number', example: 2.3 },
                      dimensiones: {
                        type: 'object',
                        properties: {
                          largo: { type: 'number', example: 30 },
                          ancho: { type: 'number', example: 20 },
                          alto: { type: 'number', example: 10 },
                        },
                      },
                      descripcion: { type: 'string', example: 'Ropa' },
                    },
                  },
                  servicio: { type: 'string', enum: ['ESTANDAR', 'EXPRESS'], default: 'ESTANDAR' },
                  modalidad: { type: 'string', enum: ['RECOJO_EN_AGENCIA', 'ENTREGA_A_DOMICILIO'] },
                  direccionEntrega: {
                    type: 'string',
                    description: 'Solo para ENTREGA_A_DOMICILIO',
                    example: 'Jr. Lima 123, Cercado de Lima',
                  },
                  formaPago: { type: 'string', enum: ['PAGADO', 'CONTRA_ENTREGA'] },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Envío registrado: devuelve código de rastreo, clave de recojo y tarifa' },
          '400': respuestaError('Datos inválidos'),
          '401': respuestaError('Sin token o token inválido'),
          '403': respuestaError('Rol no permitido'),
          '404': respuestaError('Ruta sin servicio'),
          '422': respuestaError('Regla de negocio incumplida'),
        },
      },
    },
    '/api/envios/{codigo}/movimientos': {
      post: {
        tags: ['Envíos'],
        summary: 'Registrar un movimiento (ALMACEN). Fecha, hora y agencia se toman del servidor y del usuario.',
        security: [{ bearer: [] }],
        parameters: [codigoParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { estado: 'EN_ALMACEN_ORIGEN', observacion: 'Recibido en el almacén de origen' },
              schema: {
                type: 'object',
                required: ['estado'],
                properties: {
                  estado: {
                    type: 'string',
                    enum: ['EN_ALMACEN_ORIGEN', 'EN_TRANSITO', 'EN_ALMACEN_DESTINO', 'DISPONIBLE_PARA_RECOJO', 'EN_REPARTO'],
                  },
                  observacion: {
                    type: 'string',
                    description: 'Nota interna del operador; no se muestra en el rastreo público',
                    example: 'Recibido en el almacén de origen',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Movimiento registrado' },
          '404': respuestaError('Envío no encontrado'),
          '409': respuestaError('Transición no permitida, o el envío fue modificado a la vez por otro usuario'),
        },
      },
    },
    '/api/envios/{codigo}/entrega': {
      post: {
        tags: ['Envíos'],
        summary: 'Entregar el envío (COUNTER) validando DNI y clave de recojo',
        security: [{ bearer: [] }],
        parameters: [codigoParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { dni: '71234567', nombre: 'Luis Pérez Rojas', clave: '1234' },
              schema: {
                type: 'object',
                required: ['dni', 'nombre', 'clave'],
                properties: {
                  dni: { type: 'string', example: '71234567' },
                  nombre: { type: 'string', example: 'Luis Pérez Rojas' },
                  clave: {
                    type: 'string',
                    pattern: '^\\d{4}$',
                    description: 'Reemplace por la claveRecojo que devolvió el registro del envío',
                    example: '1234',
                  },
                  montoCobradoSoles: { type: 'number', description: 'Solo en CONTRA_ENTREGA', example: 0 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Entregado: registra quién recibió, fecha y hora' },
          '409': respuestaError('El envío aún no está disponible, o fue modificado a la vez por otro usuario'),
          '422': respuestaError('Clave incorrecta, persona no autorizada o pago incompleto'),
        },
      },
    },
    '/api/rastreo/{codigo}': {
      get: {
        tags: ['Rastreo'],
        summary: 'Consultar el historial de rastreo (público, sin datos personales)',
        parameters: [codigoParam],
        responses: {
          '200': { description: 'Estado actual e historial con fecha y hora de cada evento' },
          '400': respuestaError('Código con formato inválido'),
          '404': respuestaError('Envío no encontrado'),
          '429': respuestaError('Demasiadas consultas'),
        },
      },
    },
  },
};

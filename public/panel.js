// Panel del personal: usa la misma API REST que Swagger (login, DNI, envíos, movimientos y entrega).
// El panel solo oculta lo que no corresponde al rol; quien decide los permisos es el servidor (JWT + roles).
// Todo el texto se inserta con textContent (nunca innerHTML): nada que venga de la API se interpreta como HTML.

import {
  $,
  FORMATO_CODIGO,
  TEXTO_DESPERTANDO,
  agencia,
  claseInsignia,
  fecha,
  fechaHora,
  nombreEstado,
  normalizarCodigo,
  pedir,
} from './comun.js';

/** La sesión vive solo en esta pestaña (sessionStorage): al cerrarla, se pierde el token. */
const CLAVE_SESION = 'rutapack.sesion';
const CLAVE_ULTIMO = 'rutapack.ultimoCodigo';

/** Destinos con tarifa según la agencia del usuario (el servidor responde 404 si la ruta no existe). */
const DESTINOS = {
  AYA: [
    ['LIM', 'Lima (LIM)'],
    ['CUS', 'Cusco (CUS)'],
    ['HUA', 'HUA'],
  ],
  LIM: [['AYA', 'Ayacucho (AYA)']],
};

/** Copia de la máquina de estados del dominio, solo para sugerir el siguiente paso. */
const SIGUIENTES = {
  REGISTRADO: ['EN_ALMACEN_ORIGEN'],
  EN_ALMACEN_ORIGEN: ['EN_TRANSITO'],
  EN_TRANSITO: ['EN_ALMACEN_DESTINO'],
  EN_ALMACEN_DESTINO: ['DISPONIBLE_PARA_RECOJO', 'EN_REPARTO'],
  EN_REPARTO: ['EN_ALMACEN_DESTINO'],
};

const ROLES = { COUNTER: 'Counter', ALMACEN: 'Almacén', ADMIN: 'Administrador' };

const TITULOS_ERROR = {
  400: 'Revise los datos.',
  401: 'Sesión no válida.',
  403: 'Su rol no tiene permiso para esta operación.',
  404: 'No encontrado.',
  409: 'No se puede en el estado actual del envío.',
  422: 'La regla de negocio no lo permite.',
  429: 'Demasiadas consultas.',
};

/** Campo de la API → casilla del formulario y nombre legible, para señalar dónde está el error. */
const CAMPOS = {
  'remitente.dni': ['rem-dni', 'DNI del remitente'],
  'remitente.nombre': ['rem-nombre', 'Nombre del remitente'],
  'remitente.celular': ['rem-celular', 'Celular del remitente'],
  'destinatario.dni': ['des-dni', 'DNI del destinatario'],
  'destinatario.nombre': ['des-nombre', 'Nombre del destinatario'],
  'destinatario.celular': ['des-celular', 'Celular del destinatario'],
  'autorizado.dni': ['aut-dni', 'DNI del autorizado'],
  'autorizado.nombre': ['aut-nombre', 'Nombre del autorizado'],
  'paquete.pesoKg': ['paq-peso', 'Peso'],
  'paquete.dimensiones.largo': ['paq-largo', 'Largo'],
  'paquete.dimensiones.ancho': ['paq-ancho', 'Ancho'],
  'paquete.dimensiones.alto': ['paq-alto', 'Alto'],
  'paquete.descripcion': ['paq-descripcion', 'Descripción'],
  direccionEntrega: ['env-direccion', 'Dirección de entrega'],
  agenciaDestino: ['env-destino', 'Agencia de destino'],
  dni: ['ent-dni', 'DNI de quien recoge'],
  nombre: ['ent-nombre', 'Nombre de quien recoge'],
  clave: ['ent-clave', 'Clave de recojo'],
  montoCobradoSoles: ['ent-monto', 'Monto cobrado'],
  observacion: ['mov-observacion', 'Observación'],
};

const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

let sesion = leerSesion();

// ----------------------------------------------------------------- sesión

function leerSesion() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? 'null');
  } catch {
    return null;
  }
}

function guardarSesion(nueva) {
  sesion = nueva;
  if (nueva) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(nueva));
  else sessionStorage.removeItem(CLAVE_SESION);
}

/** Petición autenticada. Un 401 significa token vencido o inválido: se vuelve al inicio de sesión. */
async function api(metodo, ruta, cuerpo) {
  const opciones = { method: metodo, headers: { Authorization: `Bearer ${sesion?.token ?? ''}` } };
  if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(cuerpo);
  }
  const respuesta = await pedir(ruta, opciones);
  if (respuesta.status === 401) {
    guardarSesion(null);
    mostrarIngreso('Su sesión venció. Ingrese nuevamente.');
  }
  return respuesta;
}

// ----------------------------------------------------------------- avisos

function ocultar(...ids) {
  for (const id of ids) $(id).hidden = true;
}

function mostrarMensaje(id, titulo, detalle = '', lista = []) {
  const caja = $(id);
  const fuerte = document.createElement('strong');
  fuerte.textContent = titulo;
  caja.replaceChildren(fuerte);
  if (detalle) caja.append(detalle);
  if (lista.length) {
    const ul = document.createElement('ul');
    ul.append(
      ...lista.map((texto) => {
        const li = document.createElement('li');
        li.textContent = texto;
        return li;
      }),
    );
    caja.append(ul);
  }
  caja.hidden = false;
}

function limpiarMarcas(formulario) {
  for (const campo of formulario.querySelectorAll('[aria-invalid="true"]')) campo.removeAttribute('aria-invalid');
}

function mostrarError(id, { status, cuerpo }) {
  const error = cuerpo?.error ?? {};
  const detalles = (error.detalles ?? []).map((d) => {
    const [idCampo, nombre] = CAMPOS[d.campo] ?? [];
    if (idCampo) $(idCampo).setAttribute('aria-invalid', 'true');
    return `${nombre ?? d.campo}: ${d.mensaje}`;
  });
  const codigo = error.codigo ? ` (${status} ${error.codigo})` : ` (${status})`;
  mostrarMensaje(id, TITULOS_ERROR[status] ?? 'No se pudo completar la operación.', ` ${error.mensaje ?? ''}${codigo}`, detalles);
}

function errorDeConexion(id) {
  mostrarMensaje(id, 'Sin conexión con el servidor.', ' Revise su conexión e intente nuevamente.');
}

/** Deshabilita el botón mientras se espera la respuesta, para no enviar dos veces. */
async function conBoton(boton, textoEspera, accion) {
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = textoEspera;
  try {
    await accion();
  } finally {
    boton.disabled = false;
    boton.textContent = texto;
  }
}

// ----------------------------------------------------------------- vistas

function mostrarIngreso(mensaje) {
  $('vista-panel').hidden = true;
  $('sesion').hidden = true;
  $('vista-ingreso').hidden = false;
  if (mensaje) mostrarMensaje('ingreso-aviso', mensaje);
  $('ingreso-usuario').focus();
}

function mostrarPanel() {
  const { usuario } = sesion;
  $('vista-ingreso').hidden = true;
  $('sesion-nombre').textContent = usuario.nombre;
  $('sesion-rol').textContent = `${ROLES[usuario.rol] ?? usuario.rol} · ${agencia(usuario.agencia)}`;
  $('sesion').hidden = false;

  const pestanas = [...document.querySelectorAll('[role="tab"]')];
  for (const pestana of pestanas) {
    pestana.hidden = !pestana.dataset.roles.split(' ').includes(usuario.rol);
  }
  llenarDestinos(usuario.agencia);
  $('vista-panel').hidden = false;
  activarPestana(pestanas.find((p) => !p.hidden));

  const ultimo = sessionStorage.getItem(CLAVE_ULTIMO);
  if (ultimo) usarCodigo(ultimo);
}

function activarPestana(elegida) {
  for (const pestana of document.querySelectorAll('[role="tab"]')) {
    const activa = pestana === elegida;
    pestana.setAttribute('aria-selected', String(activa));
    pestana.tabIndex = activa ? 0 : -1;
    $(pestana.getAttribute('aria-controls')).hidden = !activa;
  }
}

function llenarDestinos(agenciaUsuario) {
  const opciones = DESTINOS[agenciaUsuario] ?? Object.entries({ AYA: 'Ayacucho', LIM: 'Lima', CUS: 'Cusco' })
    .filter(([codigo]) => codigo !== agenciaUsuario)
    .map(([codigo, nombre]) => [codigo, `${nombre} (${codigo})`]);
  $('env-destino').replaceChildren(
    ...opciones.map(([valor, texto]) => {
      const opcion = document.createElement('option');
      opcion.value = valor;
      opcion.textContent = texto;
      return opcion;
    }),
  );
}

/** Deja el último código registrado listo en movimiento y entrega (agiliza la atención y la demo). */
function usarCodigo(codigo) {
  sessionStorage.setItem(CLAVE_ULTIMO, codigo);
  for (const prefijo of ['mov', 'ent']) {
    if (!$(`${prefijo}-codigo`).value) {
      $(`${prefijo}-codigo`).value = codigo;
      olvidarConsulta(prefijo);
    }
  }
}

/** Al cambiar el código, se borra lo consultado del envío anterior para no mezclar datos de dos envíos. */
function olvidarConsulta(prefijo) {
  ocultar(`${prefijo}-estado`, `${prefijo}-aviso`, `${prefijo}-ok`);
  if (prefijo === 'mov') $('form-movimiento').hidden = true;
  else $('form-entrega').hidden = false;
}

// ----------------------------------------------------------------- inicio de sesión

async function ingresar(evento) {
  evento.preventDefault();
  ocultar('ingreso-aviso');
  const usuario = $('ingreso-usuario').value.trim();
  const password = $('ingreso-password').value;
  if (!usuario || !password) {
    mostrarMensaje('ingreso-aviso', 'Ingrese usuario y contraseña.');
    return;
  }

  await conBoton($('boton-ingresar'), 'Ingresando…', async () => {
    const espera = $('ingreso-espera');
    try {
      const respuesta = await pedir(
        '/api/auth/login',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, password }) },
        () => {
          espera.textContent = TEXTO_DESPERTANDO;
          espera.hidden = false;
        },
      );
      if (respuesta.ok) {
        guardarSesion(respuesta.cuerpo);
        $('ingreso-password').value = '';
        mostrarPanel();
      } else if (respuesta.status === 401) {
        mostrarMensaje('ingreso-aviso', 'Usuario o contraseña incorrectos.');
      } else {
        mostrarError('ingreso-aviso', respuesta);
      }
    } catch {
      errorDeConexion('ingreso-aviso');
    } finally {
      espera.hidden = true;
    }
  });
}

function salir() {
  guardarSesion(null);
  sessionStorage.removeItem(CLAVE_ULTIMO);
  location.reload();
}

// ----------------------------------------------------------------- consulta de DNI

/** Autocompleta el nombre con el servicio de identidad. Si el servicio falla, se escribe a mano. */
async function buscarDni(prefijo) {
  const dni = $(`${prefijo}-dni`).value.trim();
  const nombre = $(`${prefijo}-nombre`);
  const estado = $(`${prefijo}-dni-estado`);
  estado.className = 'ayuda';
  if (!/^\d{8}$/.test(dni)) {
    estado.textContent = '';
    return;
  }

  estado.textContent = 'Consultando DNI…';
  try {
    const { ok, cuerpo } = await api('GET', `/api/personas/${dni}`);
    if (!ok) {
      estado.textContent = '';
      return;
    }
    if (cuerpo.encontrado) {
      nombre.value = cuerpo.nombre;
      estado.textContent = '✓ Nombre obtenido del servicio de identidad';
      estado.classList.add('ayuda--ok');
    } else {
      estado.textContent = cuerpo.mensaje ?? 'No se encontró: ingrese el nombre';
      estado.classList.add(cuerpo.servicioDisponible === false ? 'ayuda--alerta' : 'ayuda--info');
      nombre.focus();
    }
  } catch {
    estado.textContent = 'Sin conexión: ingrese el nombre manualmente';
    estado.classList.add('ayuda--alerta');
  }
}

// ----------------------------------------------------------------- registrar envío

const numero = (id) => Number($(id).value);
const texto = (id) => $(id).value.trim();

function datosDelEnvio() {
  const datos = {
    remitente: { dni: texto('rem-dni'), nombre: texto('rem-nombre'), celular: texto('rem-celular') },
    destinatario: { dni: texto('des-dni'), nombre: texto('des-nombre'), celular: texto('des-celular') },
    agenciaDestino: $('env-destino').value,
    paquete: {
      tipo: $('paq-tipo').value,
      pesoKg: numero('paq-peso'),
      dimensiones: { largo: numero('paq-largo'), ancho: numero('paq-ancho'), alto: numero('paq-alto') },
      descripcion: texto('paq-descripcion'),
    },
    servicio: $('env-servicio').value,
    modalidad: $('env-modalidad').value,
    formaPago: $('env-pago').value,
  };
  if ($('con-autorizado').checked) datos.autorizado = { dni: texto('aut-dni'), nombre: texto('aut-nombre') };
  if (datos.modalidad === 'ENTREGA_A_DOMICILIO') datos.direccionEntrega = texto('env-direccion');
  return datos;
}

async function registrar(evento) {
  evento.preventDefault();
  ocultar('registrar-aviso');
  limpiarMarcas($('form-registrar'));
  await conBoton($('boton-registrar'), 'Registrando…', async () => {
    try {
      const respuesta = await api('POST', '/api/envios', datosDelEnvio());
      if (!respuesta.ok) {
        mostrarError('registrar-aviso', respuesta);
        return;
      }
      const envio = respuesta.cuerpo;
      $('ok-codigo').textContent = envio.codigo;
      $('ok-clave').textContent = envio.claveRecojo;
      $('ok-tarifa').textContent = soles.format(envio.tarifa);
      $('ok-peso').textContent = `${envio.pesoFacturableKg} kg`;
      $('ok-llegada').textContent = fecha.format(new Date(envio.fechaEstimadaLlegada));
      $('ok-rastreo').href = `/?codigo=${encodeURIComponent(envio.codigo)}`;
      $('form-registrar').hidden = true;
      $('registrar-exito').hidden = false;
      $('mov-codigo').value = '';
      $('ent-codigo').value = '';
      usarCodigo(envio.codigo);
      $('registrar-exito').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      errorDeConexion('registrar-aviso');
    }
  });
}

function nuevoRegistro() {
  $('form-registrar').reset();
  for (const id of ['rem-dni-estado', 'des-dni-estado', 'aut-dni-estado']) $(id).textContent = '';
  $('autorizado').hidden = true;
  $('campo-direccion').hidden = true;
  $('registrar-exito').hidden = true;
  $('form-registrar').hidden = false;
  $('rem-dni').focus();
}

/** Personas del padrón de demostración: al escribir su DNI, el nombre se completa solo. */
function llenarEjemplo() {
  nuevoRegistro();
  const valores = {
    'rem-dni': '45678912',
    'rem-celular': '987654321',
    'des-dni': '71234567',
    'des-celular': '912345678',
    'paq-peso': '2.5',
    'paq-largo': '30',
    'paq-ancho': '20',
    'paq-alto': '15',
    'paq-descripcion': 'Ropa y encomienda familiar',
  };
  for (const [id, valor] of Object.entries(valores)) $(id).value = valor;
  buscarDni('rem');
  buscarDni('des');
}

// ----------------------------------------------------------------- consultar estado (movimiento y entrega)

/** Usa el rastreo público para mostrar el estado actual antes de operar. */
async function consultarEnvio(prefijo) {
  const entrada = $(`${prefijo}-codigo`);
  entrada.value = normalizarCodigo(entrada.value);
  const caja = $(`${prefijo}-estado`);
  ocultar(`${prefijo}-aviso`, `${prefijo}-ok`);
  caja.hidden = true;

  if (!FORMATO_CODIGO.test(entrada.value)) {
    mostrarMensaje(`${prefijo}-aviso`, 'Revise el código.', ' Formato AAA-AAAA-NNNNNN, por ejemplo AYA-2026-000245.');
    return null;
  }
  try {
    const respuesta = await pedir(`/api/rastreo/${encodeURIComponent(entrada.value)}`);
    if (!respuesta.ok) {
      mostrarError(`${prefijo}-aviso`, respuesta);
      return null;
    }
    pintarEstado(caja, respuesta.cuerpo);
    return respuesta.cuerpo;
  } catch {
    errorDeConexion(`${prefijo}-aviso`);
    return null;
  }
}

function pintarEstado(caja, envio) {
  const insignia = document.createElement('span');
  insignia.className = claseInsignia(envio.estado);
  insignia.textContent = nombreEstado(envio.estado);
  const ruta = document.createElement('span');
  ruta.className = 'estado-envio__ruta';
  ruta.textContent = `${envio.codigo} · ${agencia(envio.origen)} → ${agencia(envio.destino)} · Destinatario ${envio.destinatario}`;
  const ultimo = envio.eventos.at(-1);
  const cuando = document.createElement('span');
  cuando.className = 'estado-envio__detalle';
  cuando.textContent = ultimo ? `Último movimiento: ${fechaHora.format(new Date(ultimo.fechaHora))} en ${agencia(ultimo.agencia)}` : '';
  caja.replaceChildren(insignia, ruta, cuando);
  caja.hidden = false;
}

async function consultarParaMovimiento(evento) {
  evento?.preventDefault();
  $('form-movimiento').hidden = true;
  const envio = await consultarEnvio('mov');
  if (!envio) return;

  const siguientes = SIGUIENTES[envio.estado] ?? [];
  if (siguientes.length === 0) {
    const motivo =
      envio.estado === 'DISPONIBLE_PARA_RECOJO'
        ? ' El siguiente paso es la entrega en counter.'
        : ' El envío ya terminó su recorrido.';
    mostrarMensaje('mov-ok', 'Sin movimientos pendientes.', motivo);
    return;
  }
  $('mov-nuevo').replaceChildren(
    ...siguientes.map((estado) => {
      const opcion = document.createElement('option');
      opcion.value = estado;
      opcion.textContent = nombreEstado(estado);
      return opcion;
    }),
  );
  $('mov-observacion').value = '';
  $('form-movimiento').hidden = false;
}

async function mover(evento) {
  evento.preventDefault();
  ocultar('mov-aviso', 'mov-ok');
  const codigo = $('mov-codigo').value;
  const cuerpo = { estado: $('mov-nuevo').value };
  const observacion = texto('mov-observacion');
  if (observacion) cuerpo.observacion = observacion;

  await conBoton($('boton-mover'), 'Registrando…', async () => {
    try {
      const respuesta = await api('POST', `/api/envios/${encodeURIComponent(codigo)}/movimientos`, cuerpo);
      if (!respuesta.ok) {
        mostrarError('mov-aviso', respuesta);
        return;
      }
      await consultarParaMovimiento();
      mostrarMensaje('mov-ok', `Movimiento registrado: ${nombreEstado(respuesta.cuerpo.estado)}.`, ' El cliente ya lo ve en el rastreo público.');
    } catch {
      errorDeConexion('mov-aviso');
    }
  });
}

// ----------------------------------------------------------------- entrega

async function entregar(evento) {
  evento.preventDefault();
  ocultar('ent-aviso', 'ent-ok');
  limpiarMarcas($('form-entrega'));
  const codigo = normalizarCodigo($('ent-codigo').value);
  if (!FORMATO_CODIGO.test(codigo)) {
    mostrarMensaje('ent-aviso', 'Revise el código.', ' Formato AAA-AAAA-NNNNNN, por ejemplo AYA-2026-000245.');
    return;
  }
  const cuerpo = { dni: texto('ent-dni'), nombre: texto('ent-nombre'), clave: texto('ent-clave') };
  if ($('ent-monto').value !== '') cuerpo.montoCobradoSoles = numero('ent-monto');

  await conBoton($('boton-entregar'), 'Registrando…', async () => {
    try {
      const respuesta = await api('POST', `/api/envios/${encodeURIComponent(codigo)}/entrega`, cuerpo);
      if (!respuesta.ok) {
        mostrarError('ent-aviso', respuesta);
        return;
      }
      const entrega = respuesta.cuerpo;
      $('form-entrega').reset();
      $('ent-codigo').value = codigo;
      await consultarEnvio('ent'); // muestra el estado ya "Entregado" (y limpia avisos previos)
      $('form-entrega').hidden = true;
      const quien = entrega.esDestinatario ? 'el destinatario' : 'la persona autorizada';
      const cobro = entrega.montoCobrado > 0 ? ` · Cobrado: ${soles.format(entrega.montoCobrado)}` : '';
      mostrarMensaje(
        'ent-ok',
        `Entregado a ${entrega.recibidoPor} (${quien}).`,
        ` ${fechaHora.format(new Date(entrega.fechaHoraEntrega))}${cobro} · El remitente recibirá un SMS de aviso.`,
      );
    } catch {
      errorDeConexion('ent-aviso');
    }
  });
}

// ----------------------------------------------------------------- eventos

document.addEventListener('DOMContentLoaded', () => {
  $('form-ingreso').addEventListener('submit', ingresar);
  $('boton-salir').addEventListener('click', salir);
  $('demo-usuarios').addEventListener('click', (evento) => {
    const boton = evento.target.closest('button[data-usuario]');
    if (!boton) return;
    $('ingreso-usuario').value = boton.dataset.usuario;
    $('ingreso-password').focus();
  });

  const pestanas = [...document.querySelectorAll('[role="tab"]')];
  for (const pestana of pestanas) pestana.addEventListener('click', () => activarPestana(pestana));
  // Flechas izquierda/derecha entre pestañas visibles (patrón de pestañas de WAI-ARIA).
  $('vista-panel').querySelector('[role="tablist"]').addEventListener('keydown', (evento) => {
    if (evento.key !== 'ArrowRight' && evento.key !== 'ArrowLeft') return;
    const visibles = pestanas.filter((p) => !p.hidden);
    const actual = visibles.indexOf(document.activeElement);
    if (actual === -1) return;
    const paso = evento.key === 'ArrowRight' ? 1 : -1;
    const siguiente = visibles[(actual + paso + visibles.length) % visibles.length];
    activarPestana(siguiente);
    siguiente.focus();
  });

  for (const prefijo of ['rem', 'des', 'aut']) {
    $(`${prefijo}-dni`).addEventListener('input', (evento) => {
      if (/^\d{8}$/.test(evento.target.value)) buscarDni(prefijo);
    });
  }
  $('con-autorizado').addEventListener('change', (evento) => {
    $('autorizado').hidden = !evento.target.checked;
  });
  $('env-modalidad').addEventListener('change', (evento) => {
    $('campo-direccion').hidden = evento.target.value !== 'ENTREGA_A_DOMICILIO';
  });
  $('form-registrar').addEventListener('submit', registrar);
  $('boton-ejemplo').addEventListener('click', llenarEjemplo);
  $('boton-otro').addEventListener('click', nuevoRegistro);

  $('form-buscar-mov').addEventListener('submit', consultarParaMovimiento);
  $('form-movimiento').addEventListener('submit', mover);
  $('form-buscar-ent').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const envio = await consultarEnvio('ent');
    if (envio) $('form-entrega').hidden = envio.estado === 'ENTREGADO' || envio.estado === 'DEVUELTO';
  });
  $('form-entrega').addEventListener('submit', entregar);
  for (const prefijo of ['mov', 'ent']) {
    $(`${prefijo}-codigo`).addEventListener('input', () => olvidarConsulta(prefijo));
  }
  // Al corregir una casilla marcada con error, se quita la marca.
  document.addEventListener('input', (evento) => {
    if (evento.target.getAttribute?.('aria-invalid') === 'true') evento.target.removeAttribute('aria-invalid');
  });

  if (sesion?.token) mostrarPanel();
  else mostrarIngreso();
});

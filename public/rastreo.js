// Página pública de rastreo: consulta GET /api/rastreo/{codigo} y muestra el avance y el historial.
// Todo el texto se inserta con textContent (nunca innerHTML): nada que venga de la API se interpreta como HTML.

const FORMATO = /^[A-Z]{3}-\d{4}-\d{6}$/;

const AGENCIAS = { AYA: 'Ayacucho', LIM: 'Lima', CUS: 'Cusco' };

const ESTADOS = {
  REGISTRADO: 'Registrado en agencia',
  EN_ALMACEN_ORIGEN: 'En almacén de origen',
  EN_TRANSITO: 'En tránsito',
  EN_ALMACEN_DESTINO: 'En almacén de destino',
  DISPONIBLE_PARA_RECOJO: 'Listo para recoger',
  EN_REPARTO: 'En reparto',
  ENTREGADO: 'Entregado',
  DEVUELTO: 'Devuelto al remitente',
};

/** Paso de la barra de avance (0 a 4) que corresponde a cada estado. */
const PASO = {
  REGISTRADO: 0,
  EN_ALMACEN_ORIGEN: 1,
  EN_TRANSITO: 1,
  EN_ALMACEN_DESTINO: 2,
  DISPONIBLE_PARA_RECOJO: 3,
  EN_REPARTO: 3,
  ENTREGADO: 4,
  DEVUELTO: 4,
};

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: 'America/Lima' });

const $ = (id) => document.getElementById(id);
const agencia = (codigo) => (AGENCIAS[codigo] ? `${AGENCIAS[codigo]} (${codigo})` : codigo);

function normalizar(texto) {
  return texto.trim().toUpperCase().replace(/\s+/g, '');
}

function mostrarAviso(titulo, detalle) {
  const aviso = $('aviso');
  aviso.replaceChildren();
  const fuerte = document.createElement('strong');
  fuerte.textContent = titulo;
  aviso.append(fuerte, detalle);
  aviso.hidden = false;
  $('tarjeta').hidden = true;
}

function pasosDelAvance(envio) {
  const final = envio.estado === 'DEVUELTO' ? 'Devuelto' : 'Entregado';
  const listo = envio.eventos.some((e) => e.estado === 'EN_REPARTO') ? 'En reparto' : 'Listo para recoger';
  return ['Registrado', 'En camino', 'En destino', listo, final];
}

function pintarProgreso(envio) {
  const actual = PASO[envio.estado] ?? 0;
  const terminado = envio.estado === 'ENTREGADO' || envio.estado === 'DEVUELTO';
  const lista = $('r-progreso');
  lista.replaceChildren(
    ...pasosDelAvance(envio).map((texto, i) => {
      const li = document.createElement('li');
      li.textContent = texto;
      if (i < actual || (terminado && i === actual)) li.className = 'hecho';
      else if (i === actual) {
        li.className = 'actual';
        li.setAttribute('aria-current', 'step');
      }
      return li;
    }),
  );
}

function pintarHistorial(eventos) {
  const lista = $('r-historial');
  lista.replaceChildren(
    ...[...eventos].reverse().map((evento) => {
      const li = document.createElement('li');
      const estado = document.createElement('span');
      estado.className = 'historial__estado';
      estado.textContent = ESTADOS[evento.estado] ?? evento.estado;
      const detalle = document.createElement('span');
      detalle.className = 'historial__detalle';
      detalle.textContent = `${fechaHora.format(new Date(evento.fechaHora))} · ${agencia(evento.agencia)}`;
      li.append(estado, detalle);
      return li;
    }),
  );
}

function claseInsignia(estado) {
  if (estado === 'ENTREGADO') return 'insignia insignia--entregado';
  if (estado === 'DISPONIBLE_PARA_RECOJO' || estado === 'EN_REPARTO') return 'insignia insignia--listo';
  if (estado === 'DEVUELTO') return 'insignia insignia--devuelto';
  return 'insignia';
}

function mostrarEnvio(envio) {
  $('aviso').hidden = true;
  $('r-codigo').textContent = envio.codigo;
  const insignia = $('r-estado');
  insignia.textContent = ESTADOS[envio.estado] ?? envio.estado;
  insignia.className = claseInsignia(envio.estado);
  $('r-ruta').textContent = `${agencia(envio.origen)} → ${agencia(envio.destino)}`;
  $('r-destinatario').textContent = envio.destinatario;

  const entrega = envio.eventos.findLast((e) => e.estado === 'ENTREGADO');
  if (entrega) {
    $('r-llegada-titulo').textContent = 'Entregado el';
    $('r-llegada').textContent = fechaHora.format(new Date(entrega.fechaHora));
  } else {
    $('r-llegada-titulo').textContent = 'Llegada estimada';
    $('r-llegada').textContent = fecha.format(new Date(envio.fechaEstimadaLlegada));
  }

  pintarProgreso(envio);
  pintarHistorial(envio.eventos);
  $('tarjeta').hidden = false;
}

async function rastrear(codigo) {
  if (!FORMATO.test(codigo)) {
    mostrarAviso('Revise el código.', ' Debe tener el formato AAA-AAAA-NNNNNN, por ejemplo AYA-2026-000245.');
    return;
  }

  const boton = $('boton-buscar');
  boton.disabled = true;
  boton.textContent = 'Buscando…';
  try {
    const respuesta = await fetch(`/api/rastreo/${encodeURIComponent(codigo)}`, {
      headers: { Accept: 'application/json' },
    });
    const cuerpo = await respuesta.json().catch(() => ({}));

    if (respuesta.ok) {
      mostrarEnvio(cuerpo);
      history.replaceState(null, '', `?codigo=${encodeURIComponent(codigo)}`);
    } else if (respuesta.status === 404) {
      mostrarAviso('No encontramos ese envío.', ` Verifique el código ${codigo} o consulte en su agencia.`);
    } else if (respuesta.status === 429) {
      mostrarAviso('Demasiadas consultas.', ' Por seguridad, espere un minuto antes de volver a intentar.');
    } else {
      mostrarAviso('No se pudo consultar el envío.', ` ${cuerpo?.error?.mensaje ?? 'Intente nuevamente en unos minutos.'}`);
    }
  } catch {
    mostrarAviso('Sin conexión con el servidor.', ' Revise su conexión e intente nuevamente.');
  } finally {
    boton.disabled = false;
    boton.textContent = 'Rastrear';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const entrada = $('codigo');

  $('buscador').addEventListener('submit', (evento) => {
    evento.preventDefault();
    entrada.value = normalizar(entrada.value);
    rastrear(entrada.value);
  });

  // Enlace directo: /?codigo=AYA-2026-000245 (por ejemplo, desde el SMS).
  const enlace = new URLSearchParams(location.search).get('codigo');
  if (enlace) {
    entrada.value = normalizar(enlace);
    rastrear(entrada.value);
  } else {
    entrada.focus();
  }
});

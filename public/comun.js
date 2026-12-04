// Código compartido por la página de rastreo y el panel del personal.
// Todo el texto se inserta con textContent (nunca innerHTML): nada que venga de la API se interpreta como HTML.

export const AGENCIAS = { AYA: 'Ayacucho', LIM: 'Lima', CUS: 'Cusco' };

export const ESTADOS = {
  REGISTRADO: 'Registrado en agencia',
  EN_ALMACEN_ORIGEN: 'En almacén de origen',
  EN_TRANSITO: 'En tránsito',
  EN_ALMACEN_DESTINO: 'En almacén de destino',
  DISPONIBLE_PARA_RECOJO: 'Listo para recoger',
  EN_REPARTO: 'En reparto',
  ENTREGADO: 'Entregado',
  DEVUELTO: 'Devuelto al remitente',
};

export const FORMATO_CODIGO = /^[A-Z]{3}-\d{4}-\d{6}$/;

export const fechaHora = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

export const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: 'America/Lima' });

export const $ = (id) => document.getElementById(id);

export const agencia = (codigo) => (AGENCIAS[codigo] ? `${AGENCIAS[codigo]} (${codigo})` : codigo);

export const nombreEstado = (estado) => ESTADOS[estado] ?? estado;

export function normalizarCodigo(texto) {
  return texto.trim().toUpperCase().replace(/\s+/g, '');
}

export function claseInsignia(estado) {
  if (estado === 'ENTREGADO') return 'insignia insignia--entregado';
  if (estado === 'DISPONIBLE_PARA_RECOJO' || estado === 'EN_REPARTO') return 'insignia insignia--listo';
  if (estado === 'DEVUELTO') return 'insignia insignia--devuelto';
  return 'insignia';
}

/** Tiempo tras el cual se avisa que el servidor puede estar despertando. */
const ESPERA_AVISO_MS = 3000;

/**
 * fetch que siempre devuelve { ok, status, cuerpo } y, si la respuesta tarda, llama a `alTardar`.
 * En el plan gratuito de la nube el servidor se duerme tras 15 minutos sin uso y la primera
 * petición tarda cerca de un minuto: sin este aviso parecería que la página se colgó.
 * Lanza un error solo si no hay conexión con el servidor.
 */
export async function pedir(url, opciones = {}, alTardar) {
  const temporizador = alTardar ? setTimeout(alTardar, ESPERA_AVISO_MS) : undefined;
  try {
    const respuesta = await fetch(url, {
      ...opciones,
      headers: { Accept: 'application/json', ...opciones.headers },
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    return { ok: respuesta.ok, status: respuesta.status, cuerpo };
  } finally {
    clearTimeout(temporizador);
  }
}

export const TEXTO_DESPERTANDO = 'Despertando el servidor… La primera consulta después de un rato sin uso puede tardar hasta un minuto.';

/**
 * Recorrido de una solicitud: línea de tiempo horizontal con quién intervino en cada paso, cuándo y cuánto
 * tardó (en tiempo HÁBIL: sin sábados, domingos ni festivos). Se abre en un modal: Recorrido.abrir(id).
 */
const Recorrido = (function () {
  const esc = Gastos.esc;

  const EVENTO = {
    ENVIADA:    ['Solicitud enviada', 'bg-indigo-600 text-white', '➤'],
    COMPLETADO: ['Completó', 'bg-emerald-500 text-white', '✓'],
    APROBADO:   ['Aprobó', 'bg-emerald-500 text-white', '✓'],
    RECHAZADO:  ['Rechazó', 'bg-rose-500 text-white', '✕'],
    DEVUELTO:   ['Devolvió para corregir', 'bg-amber-500 text-white', '↩'],
    CANCELADA:  ['Canceló', 'bg-slate-500 text-white', '■'],
  };

  /** Minutos hábiles → «45 min», «3 h 20 min», «2 d 4 h». */
  function duracion(min) {
    min = Math.round(Number(min) || 0);
    if (min < 60) return min + ' min';
    if (min < 1440) return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
    const h = Math.round((min % 1440) / 60);
    return Math.floor(min / 1440) + ' d' + (h ? ' ' + h + ' h' : '');
  }

  function nodo(ic, cuerpo) {
    return '<li class="relative flex w-52 shrink-0 flex-col items-center px-2 text-center">' +
      '<span class="absolute left-0 right-0 top-4 -z-0 h-0.5 bg-slate-200"></span>' +
      '<span class="relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ' + ic[0] + '">' + ic[1] + '</span>' +
      '<div class="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs shadow-sm">' + cuerpo + '</div></li>';
  }

  function pintar(R) {
    const nodos = R.eventos.map(function (e) {
      const ev = EVENTO[e.EVENTO] || [e.EVENTO, 'bg-slate-400 text-white', '•'];
      return nodo([ev[1], ev[2]],
        '<div class="font-semibold text-slate-800">' + esc(e.PASO_NOMBRE || ev[0]) + '</div>' +
        '<div class="text-slate-600">' + esc(ev[0]) + (e.PASO_NOMBRE && e.EVENTO !== 'ENVIADA' ? '' : '') + '</div>' +
        '<div class="mt-1 font-medium text-slate-900">' + esc(e.USUARIO || '—') + '</div>' +
        (e.ROL ? '<div class="text-slate-500">' + esc(e.ROL) + '</div>' : '') +
        '<div class="mt-1 text-slate-500">' + Gastos.fecha(e.FECHA) + '</div>' +
        (e.MIN_HABILES !== null && e.MIN_HABILES !== undefined && e.EVENTO !== 'ENVIADA'
          ? '<div class="mt-1 inline-block rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-700" title="Desde que el paso le llegó hasta que lo resolvió">⏱ ' + duracion(e.MIN_HABILES) + '</div>' : '') +
        (e.COMENTARIO ? '<div class="mt-1 rounded bg-slate-50 p-1 text-left text-slate-600">“' + esc(e.COMENTARIO) + '”</div>' : ''));
    });
    if (R.ESTADO === 'FINALIZADA') {
      nodos.push(nodo(['bg-emerald-600 text-white', '★'], '<div class="font-semibold text-emerald-700">Finalizada</div><div class="mt-1 text-slate-500">' + Gastos.fecha(R.FECHA_FIN) + '</div>'));
    } else if (R.ESTADO === 'EN_CURSO' && R.actual) {
      nodos.push(nodo(['bg-amber-400 text-white', '●'],
        '<div class="font-semibold text-amber-700">Esperando</div><div class="font-medium text-slate-800">' + esc(R.actual.NOMBRE) + '</div>' +
        '<div class="text-slate-600">' + esc(R.actual.RESPONSABLE) + '</div><div class="mt-1 text-slate-500">desde ' + Gastos.fecha(R.actual.DESDE) + '</div>' +
        '<div class="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">⏱ ' + duracion(R.actual.MIN_HABILES) + ' esperando</div>'));
    }
    return '<div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-left text-sm">' +
        '<div><b>' + esc(R.CODIGO || 'Borrador') + '</b> · solicitada por ' + esc(R.SOLICITANTE) + ' ' + Gastos.badgeEstado(R.ESTADO) + '</div>' +
        '<div class="text-slate-600">Tiempo total: <b>' + duracion(R.TOTAL_MIN_HABILES) + '</b> <span class="text-xs">(días hábiles)</span></div></div>' +
      (R.eventos.length || R.actual ? '<div class="overflow-x-auto pb-3"><ol class="flex min-w-max items-start">' + nodos.join('') + '</ol></div>'
        : '<p class="py-6 text-sm text-slate-500">Esta solicitud aún no tiene actividad registrada.</p>') +
      (R.MOTIVO_CIERRE && R.ESTADO !== 'FINALIZADA' ? '<p class="mt-2 text-left text-xs text-slate-500">Motivo de cierre: ' + esc(R.MOTIVO_CIERRE) + '</p>' : '') +
      '<p class="mt-3 text-left text-[11px] text-slate-400">Los tiempos no cuentan sábados, domingos ni festivos.</p>';
  }

  /** alCerrar (opcional): función a ejecutar cuando se cierra el modal (p. ej. volver al detalle de la persona del equipo). */
  function abrir(id, alCerrar) {
    let fallo = false;
    Swal.fire({ title: 'Recorrido de la solicitud', html: '<p class="py-6 text-sm text-slate-500">Cargando…</p>', width: 960, showConfirmButton: false, showCloseButton: true })
      .then(function () { if (alCerrar && !fallo) alCerrar(); });
    Gastos.api('solicitudes', 'recorrido', { id: id })
      .then(function (R) { Swal.update({ html: pintar(R) }); })
      .catch(function (e) { fallo = true; Gastos.error(e); });
  }

  return { abrir: abrir, duracion: duracion };
})();

/**
 * Mi equipo: resumen por persona (solicitudes, pasos atendidos, pendientes, tiempos en días hábiles) y, al
 * elegir a alguien, su actividad detallada con acceso a cada solicitud y a su recorrido.
 */
(function () {
  const esc = Gastos.esc;
  const $form = document.getElementById('filtros');
  if (!$form) return;
  const $filas = document.getElementById('filas');
  const dur = Recorrido.duracion;
  const TIPO_TXT = { COTIZACION: 'Cotización', ANTICIPO: 'Anticipo', FACTURA: 'Factura', LEG_VIATICOS: 'Legalización de viáticos' };
  const EVENTO_TXT = { ENVIADA: 'Envió', COMPLETADO: 'Completó', APROBADO: 'Aprobó', RECHAZADO: 'Rechazó', DEVUELTO: 'Devolvió', CANCELADA: 'Canceló' };
  // Un paso que lleva más de 3 días hábiles esperando se marca en rojo.
  const LIMITE_MIN = 3 * 1440;

  const hoy = new Date();
  $form.elements.desde.value = Gastos.isoFecha(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
  $form.elements.hasta.value = Gastos.isoFecha(hoy);

  function rango() { return { desde: $form.elements.desde.value, hasta: $form.elements.hasta.value }; }

  function cargar() {
    return Gastos.api('equipo', 'resumen', rango()).then(function (d) {
      const m = d.miembros || [];
      $filas.innerHTML = m.map(function (p) {
        const lento = p.MIN_PENDIENTE_MAX !== null && Number(p.MIN_PENDIENTE_MAX) > LIMITE_MIN;
        return '<tr class="cursor-pointer hover:bg-slate-50" data-usuario="' + Number(p.ID) + '" data-nombre="' + esc(p.NOMBRE) + '">' +
          '<td class="px-4 py-3"><div class="font-semibold text-indigo-700">' + esc(p.NOMBRE) + '</div><div class="text-xs text-slate-500">' + esc(p.ROL || '') + '</div></td>' +
          '<td data-v="' + p.CREADAS + '" class="px-4 py-3 text-right tabular-nums"><div class="font-semibold">' + p.CREADAS + '</div>' +
            '<div class="text-xs text-slate-500">' + p.FINALIZADAS + ' fin. · ' + p.EN_CURSO + ' en curso · ' + p.RECHAZADAS + ' rech. · ' + p.CANCELADAS + ' canc.</div></td>' +
          '<td data-v="' + p.ATENDIDOS + '" class="px-4 py-3 text-right tabular-nums"><div class="font-semibold">' + p.ATENDIDOS + '</div>' +
            '<div class="text-xs text-slate-500">' + p.APROBADOS + ' ok · ' + p.RECHAZADOS + ' rech. · ' + p.DEVUELTOS + ' dev.</div></td>' +
          '<td data-v="' + p.PENDIENTES + '" class="px-4 py-3">' + (p.PENDIENTES > 0
            ? '<span class="font-semibold ' + (lento ? 'text-rose-700' : 'text-slate-800') + '">' + p.PENDIENTES + '</span>' +
              '<div class="text-xs ' + (lento ? 'font-semibold text-rose-600' : 'text-slate-500') + '">el más antiguo: ' + dur(p.MIN_PENDIENTE_MAX) + '</div>'
            : '<span class="text-slate-400">—</span>') + '</td>' +
          '<td' + (p.MIN_PROMEDIO !== null ? ' data-v="' + p.MIN_PROMEDIO + '"' : '') + ' class="px-4 py-3">' + (p.MIN_PROMEDIO !== null
            ? '<div class="font-semibold tabular-nums">' + dur(p.MIN_PROMEDIO) + ' <span class="text-xs font-normal text-slate-500">promedio</span></div><div class="text-xs text-slate-500">máximo ' + dur(p.MIN_MAXIMO) + '</div>'
            : '<span class="text-slate-400">—</span>') + '</td></tr>';
      }).join('');
      document.getElementById('vacio').classList.toggle('hidden', m.length > 0);
    }).catch(Gastos.error);
  }

  /** Detalle de una persona en un modal: lo que tiene pendiente y su actividad en el rango. */
  let ultimo = null;

  function html(d, nombre) {
    const pend = d.pendientes.map(function (p) {
      return '<tr class="cursor-pointer hover:bg-slate-50" onclick="location.href=\'solicitud.php?id=' + Number(p.SOLICITUD_ID) + '\'">' +
        '<td class="px-4 py-2 font-semibold text-indigo-700">' + esc(p.CODIGO) + '</td><td class="px-4 py-2">' + esc(p.PASO_NOMBRE) + '</td>' +
        '<td class="px-4 py-2 text-slate-500">' + Gastos.fecha(p.DESDE) + '</td><td class="px-4 py-2 font-semibold tabular-nums ' + (Number(p.MIN_HABILES) > LIMITE_MIN ? 'text-rose-700' : '') + '">' + dur(p.MIN_HABILES) + '</td></tr>';
    }).join('');
    const act = d.actividad.map(function (a) {
      return '<tr class="hover:bg-slate-50"><td class="px-4 py-2 whitespace-nowrap text-slate-500">' + Gastos.fecha(a.FECHA) + '</td>' +
        '<td class="px-4 py-2"><a href="solicitud.php?id=' + Number(a.SOLICITUD_ID) + '" class="font-semibold text-indigo-700 hover:underline">' + esc(a.CODIGO) + '</a>' +
          '<div class="text-xs text-slate-500">' + esc(TIPO_TXT[a.TIPO] || a.TIPO) + ' · ' + esc(a.SOLICITANTE || '') + '</div></td>' +
        '<td class="px-4 py-2">' + esc(EVENTO_TXT[a.EVENTO] || a.EVENTO) + (a.PASO_NOMBRE ? ' · ' + esc(a.PASO_NOMBRE) : '') +
          (a.COMENTARIO ? '<div class="text-xs text-slate-500">“' + esc(a.COMENTARIO) + '”</div>' : '') + '</td>' +
        '<td class="px-4 py-2 whitespace-nowrap tabular-nums">' + (a.MIN_HABILES !== null && a.EVENTO !== 'ENVIADA' ? dur(a.MIN_HABILES) : '—') + '</td>' +
        '<td class="px-4 py-2"><button type="button" data-recorrido="' + Number(a.SOLICITUD_ID) + '" class="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">Ver recorrido</button></td></tr>';
    }).join('');
    const tabla = function (cab, filas) {
      return '<div class="max-h-[40vh] overflow-auto rounded-xl border border-slate-200 bg-white"><table class="min-w-full text-sm"><thead class="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>' +
        cab.map(function (c) { return '<th class="px-4 py-2">' + c + '</th>'; }).join('') + '</tr></thead><tbody class="divide-y divide-slate-100">' + filas + '</tbody></table></div>';
    };
    return '<div class="text-left">' +
      (pend ? '<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Pendiente hoy (' + d.pendientes.length + ')</h3><div class="mb-5">' +
        tabla(['Solicitud', 'Paso', 'Desde', 'Esperando'], pend) + '</div>' : '') +
      '<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Actividad del ' + esc(rango().desde.split('-').reverse().join('/')) + ' al ' + esc(rango().hasta.split('-').reverse().join('/')) +
        (d.actividad.length >= 300 ? ' (últimas 300)' : '') + '</h3>' +
      (act ? tabla(['Fecha', 'Solicitud', 'Qué hizo', 'Tardó', ''], act) : '<p class="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Sin actividad en ese rango.</p>') +
      '<p class="mt-3 text-[11px] text-slate-400">Pulsa el encabezado de una columna para ordenar. «Tardó» = desde que el paso le llegó hasta que lo resolvió, en días hábiles.</p></div>';
  }

  function mostrar() {
    Swal.fire({
      title: ultimo.nombre, html: html(ultimo.datos, ultimo.nombre), width: 1100, showConfirmButton: false, showCloseButton: true,
      didOpen: function (el) {
        el.addEventListener('click', function (e) {
          const b = e.target.closest('[data-recorrido]');
          if (b) Recorrido.abrir(b.dataset.recorrido, mostrar);   // al cerrar el recorrido se vuelve a esta persona
        });
      },
    });
  }

  function detalle(usuario, nombre) {
    Swal.fire({ title: nombre, html: '<p class="py-6 text-sm text-slate-500">Cargando…</p>', showConfirmButton: false, showCloseButton: true, width: 1100 });
    Gastos.api('equipo', 'actividad', Object.assign({ usuario: usuario }, rango())).then(function (d) {
      ultimo = { nombre: nombre, datos: d };
      mostrar();
    }).catch(Gastos.error);
  }

  $filas.addEventListener('click', function (e) {
    const tr = e.target.closest('[data-usuario]');
    if (tr) detalle(tr.dataset.usuario, tr.dataset.nombre);
  });
  $form.addEventListener('submit', function (e) {
    e.preventDefault();
    if ($form.elements.desde.value > $form.elements.hasta.value) {
      return Gastos.error({ gastos: true, mensaje: 'La fecha «desde» no puede ser mayor que «hasta».' });
    }
    cargar();
  });
  cargar();
})();

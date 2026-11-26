/**
 * Configuración de la aprobación del jefe directo (solo administradores): qué roles con jefe en
 * T_ROLES_JEFES_DIRECTOS necesitan su aprobación y cuáles se la saltan.
 */
(function () {
  const esc = Gastos.esc;
  const $tabla = document.getElementById('tablaJefes');
  const $form = document.getElementById('formJefes');

  function resumen() {
    const todas = $tabla.querySelectorAll('input[type=checkbox]');
    const si = $tabla.querySelectorAll('input[type=checkbox]:checked').length;
    document.getElementById('resumenJefes').textContent = todas.length
      ? si + ' de ' + todas.length + ' roles requieren la aprobación del jefe; ' + (todas.length - si) + ' se la saltan.' : '';
  }

  function pintar(filas) {
    document.getElementById('vacioJefes').classList.toggle('hidden', filas.length > 0);
    $tabla.innerHTML = filas.map(function (f) {
      const id = 'rol' + Number(f.ROL_ID);
      return '<tr class="hover:bg-slate-50"><td class="px-4 py-3"><label class="flex items-center gap-2 font-semibold" for="' + id + '">' +
        '<input type="checkbox" id="' + id + '" value="' + Number(f.ROL_ID) + '"' + (f.REQUIERE ? ' checked' : '') + ' class="h-4 w-4 text-indigo-600"> ' +
        '<span data-estado>' + (f.REQUIERE ? 'Sí' : 'No (se la salta)') + '</span></label></td>' +
        '<td class="px-4 py-3 font-medium text-slate-800">' + esc(f.ROL) + '</td>' +
        '<td class="px-4 py-3 text-slate-600">' + esc(f.JEFES || '—') + '</td></tr>';
    }).join('');
    resumen();
  }

  $tabla.addEventListener('change', function (e) {
    const c = e.target;
    if (c.type !== 'checkbox') return;
    c.closest('label').querySelector('[data-estado]').textContent = c.checked ? 'Sí' : 'No (se la salta)';
    resumen();
  });

  $form.addEventListener('submit', function (e) {
    e.preventDefault();
    const roles = Array.prototype.map.call($tabla.querySelectorAll('input[type=checkbox]:checked'), function (c) { return c.value; });
    Gastos.conBoton(document.getElementById('btnGuardarJefes'), Gastos.api('jefes', 'guardar', { roles: roles }))
      .then(function (filas) { pintar(filas); return Gastos.ok('Configuración guardada'); })
      .catch(Gastos.error);
  });

  Gastos.api('jefes', 'listar').then(pintar).catch(Gastos.error);
})();

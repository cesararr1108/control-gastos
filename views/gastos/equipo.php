<?php
$GAS_TITULO      = 'Mi equipo';
$GAS_MENU_ACTIVO = 'equipo';
$GAS_SCRIPTS     = array('recorrido.js', 'equipo.js');
require dirname(__FILE__) . '/_cabecera.php';
$inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';
$lblCls   = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
?>
<div class="mb-5">
  <h1 class="text-xl font-bold text-slate-900">Mi equipo</h1>
  <p class="text-sm text-slate-500">Lo que hizo cada persona de tu área: solicitudes, pasos atendidos, pendientes y tiempos de respuesta. Los tiempos son en <b>días hábiles</b> (no cuentan sábados, domingos ni festivos).</p>
</div>
<?php if (!$GAS_TIENE_EQUIPO) { ?>
<div class="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No tienes personas a cargo. Esta vista es para los jefes directos (configurados en «Jefes directos»).</div>
<?php } else { ?>
<form id="filtros" class="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
  <div><label class="<?php echo $lblCls; ?>">Desde</label><input type="date" name="desde" required class="<?php echo $inputCls; ?>"></div>
  <div><label class="<?php echo $lblCls; ?>">Hasta</label><input type="date" name="hasta" required class="<?php echo $inputCls; ?>"></div>
  <button type="submit" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Consultar</button>
</form>
<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
  <table class="min-w-full text-sm">
    <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
      <tr>
        <th class="px-4 py-3">Persona</th>
        <th class="px-4 py-3 text-right" title="Solicitudes que envió en el rango">Solicitó</th>
        <th class="px-4 py-3 text-right" title="Pasos que atendió: aprobó / rechazó / devolvió">Atendió</th>
        <th class="px-4 py-3">Pendientes hoy</th>
        <th class="px-4 py-3">Tiempo de respuesta</th>
      </tr>
    </thead>
    <tbody id="filas" class="divide-y divide-slate-100"></tbody>
  </table>
  <p id="vacio" class="hidden p-8 text-center text-sm text-slate-500">No hay actividad en ese rango.</p>
</div>
<div id="detalle" class="mt-6"></div>
<?php } ?>
<?php require dirname(__FILE__) . '/_pie.php'; ?>

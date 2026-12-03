<?php
$GAS_TITULO      = 'Solicitudes';
$GAS_MENU_ACTIVO = 'bandeja';
$GAS_SCRIPTS     = array('recorrido.js', 'bandeja.js');
require dirname(__FILE__) . '/_cabecera.php';
$inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';
?>
<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
  <div>
    <h1 class="text-xl font-bold text-slate-900">Solicitudes de gasto</h1>
    <p class="text-sm text-slate-500">Cotizaciones, anticipos y legalizaciones de viáticos con su flujo de autorización.</p>
  </div>
  <button id="btnNueva" class="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
    + Nueva solicitud
  </button>
</div>

<!-- Resumen: una tarjeta grande (total de solicitudes) con las demás dentro -->
<section id="tarjetas" class="mb-6 rounded-xl border border-slate-200 bg-white p-5"></section>

<!-- Pestañas por vista -->
<div id="tabs" class="mb-4 flex flex-wrap gap-1 border-b border-slate-200 text-sm font-semibold">
  <button data-vista="pendientes" class="tab -mb-px border-b-2 px-4 py-2">Por atender <span id="badgeTabPendientes" class="ml-1 hidden rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white"></span></button>
  <button data-vista="mias" class="tab -mb-px border-b-2 px-4 py-2">Mis solicitudes <span id="badgeTabMias" class="ml-1 hidden rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white"></span></button>
  <button data-vista="borradores" class="tab -mb-px border-b-2 px-4 py-2">Borradores <span id="badgeTabBorradores" class="ml-1 hidden rounded-full bg-slate-500 px-2 py-0.5 text-xs font-bold text-white"></span></button>
  <!-- Historial: administradores y gerentes ven todas; los demás, las propias, las de sus subordinados y aquellas en las que intervinieron -->
  <button data-vista="historial" class="tab -mb-px border-b-2 px-4 py-2">Historial</button>
</div>

<!-- Historial: solo consulta al pulsar el botón -->
<form id="barraHistorial" class="mb-4 hidden flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
  <?php if (!$GAS_ADMIN) { ?><p class="w-full text-xs text-slate-500">Se muestran las solicitudes que hiciste, las de tus subordinados (si eres jefe directo) y aquellas en las que interviniste (aprobaste, contabilizaste, pagaste o devolviste).</p><?php } ?>
  <div><label class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Desde</label>
    <input type="date" name="desde" required class="<?php echo $inputCls; ?>"></div>
  <div><label class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Hasta</label>
    <input type="date" name="hasta" required class="<?php echo $inputCls; ?>"></div>
  <button type="submit" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Consultar</button>
  <button type="button" id="btnExcel" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">⬇ Descargar Excel</button>
</form>

<!-- Filtros (cada campo con su etiqueta) -->
<?php $lblCls = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500'; ?>
<form id="filtros" class="mb-4 grid gap-3 sm:grid-cols-4">
  <div class="sm:col-span-2">
    <label for="filtroBuscar" class="<?php echo $lblCls; ?>">Buscar</label>
    <input id="filtroBuscar" name="q" placeholder="Código, NIT, tercero, preliminar o paso" class="<?php echo $inputCls; ?>">
  </div>
  <div>
    <label for="filtroOficina" class="<?php echo $lblCls; ?>">Oficina</label>
    <select name="oficina" id="filtroOficina" class="<?php echo $inputCls; ?>">
      <option value="">Todas las oficinas</option>
    </select>
  </div>
  <div>
    <label for="filtroTipo" class="<?php echo $lblCls; ?>">Tipo de solicitud</label>
    <select name="tipo" id="filtroTipo" class="<?php echo $inputCls; ?>">
      <option value="">Todos los tipos</option>
      <option value="COTIZACION">Cotización</option>
      <option value="ANTICIPO">Anticipo</option>
      <option value="FACTURA">Factura</option>
      <option value="LEG_VIATICOS">Legalización de viáticos sin anticipo</option>
    </select>
  </div>
  <div>
    <label for="filtroEstado" class="<?php echo $lblCls; ?>">Estado</label>
    <select name="estado" id="filtroEstado" class="<?php echo $inputCls; ?>">
      <option value="">Todos los estados</option>
      <option value="EN_CURSO">En curso</option>
      <option value="FINALIZADA">Finalizada</option>
      <option value="RECHAZADA">Rechazada</option>
      <option value="CANCELADA">Cancelada</option>
    </select>
  </div>
  <div class="sm:col-span-2">
    <label for="filtroPersona" class="<?php echo $lblCls; ?>"><?php echo $GAS_ADMIN ? 'Persona (solicitó o intervino)' : 'Solicitante'; ?></label>
    <input id="filtroPersona" name="persona" placeholder="Nombre o apellido" class="<?php echo $inputCls; ?>">
  </div>
</form>

<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
  <table class="min-w-full text-sm" data-servidor>
    <thead id="cabeza" class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"></thead>
    <tbody id="filas" class="divide-y divide-slate-100"></tbody>
  </table>
  <p id="vacio" class="hidden p-8 text-center text-sm text-slate-500">No hay solicitudes para mostrar.</p>
</div>

<div id="paginacion" class="mt-4 flex items-center justify-between text-sm text-slate-600">
  <span id="resumen"></span>
  <div class="flex gap-2">
    <button id="prev" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40">← Anterior</button>
    <button id="next" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40">Siguiente →</button>
  </div>
</div>
<?php require dirname(__FILE__) . '/_pie.php'; ?>

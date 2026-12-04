<?php
$GAS_TITULO      = 'Jefes directos';
$GAS_MENU_ACTIVO = 'jefes';
$GAS_SCRIPTS     = array('jefes.js');
require dirname(__FILE__) . '/_cabecera.php';
if (!$GAS_ADMIN) {
    echo '<div class="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">No tienes permiso para configurar la aprobación del jefe directo.</div>';
    require dirname(__FILE__) . '/_pie.php';
    exit;
}
?>
<div class="mb-5">
  <h1 class="text-xl font-bold text-slate-900">Aprobación del jefe directo (viáticos)</h1>
  <p class="text-sm text-slate-500">
    En los <b>anticipos por viáticos</b> y en las <b>legalizaciones de viáticos sin anticipo</b>, antes de que Gerencia administrativa apruebe, la solicitud pasa por el <b>jefe directo</b> del solicitante, según la tabla
    <code>T_ROLES_JEFES_DIRECTOS</code>. Si un rol tiene varios jefes, a todos les aparece la solicitud y <b>cualquiera de ellos</b> puede aprobar.
    Aquí eliges qué roles <b>sí</b> necesitan esa aprobación; desmarca los que quieras que se la salten.
    Solo aplica a los flujos que tengan el paso «Aprobación del jefe directo» (se agrega en <a href="flujos.php" class="font-semibold text-indigo-700 hover:underline">Flujos</a>).
  </p>
</div>

<form id="formJefes" class="space-y-4">
  <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table class="min-w-full text-sm">
      <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th class="w-40 px-4 py-3">¿Requiere aprobación del jefe?</th>
          <th class="px-4 py-3">Rol del solicitante</th>
          <th class="px-4 py-3">Jefe(s) directo(s)</th>
        </tr>
      </thead>
      <tbody id="tablaJefes" class="divide-y divide-slate-100"></tbody>
    </table>
    <p id="vacioJefes" class="hidden p-8 text-center text-sm text-slate-500">No hay roles con jefe directo en <code>T_ROLES_JEFES_DIRECTOS</code>.</p>
  </div>
  <div class="flex items-center justify-between gap-3">
    <p id="resumenJefes" class="text-sm text-slate-500"></p>
    <button type="submit" id="btnGuardarJefes" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Guardar cambios</button>
  </div>
</form>
<?php require dirname(__FILE__) . '/_pie.php'; ?>

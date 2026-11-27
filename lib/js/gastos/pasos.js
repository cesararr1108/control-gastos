/**
 * Formularios de cada ACCION de paso (namespace `Pasos`).
 *
 * Cada entrada de Pasos.FORMS tiene:
 *   html(S, paso, opc)  -> string con los campos del formulario
 *   bind(form, S, opc)  -> (opcional) comportamiento: autocompletar, mostrar/ocultar, totales
 *
 * El servidor valida todo de nuevo (GasMotor); aquí solo se ayuda al usuario.
 */
const Pasos = (function () {
  const C = Gastos.CLS;
  const esc = Gastos.esc;

  /** Campo con etiqueta. `input` ya es HTML. */
  function campo(label, input, extra) {
    return '<div class="' + (extra || '') + '"><label class="' + C.label + '">' + label + '</label>' + input + '</div>';
  }
  function input(name, valor, attrs) {
    return '<input name="' + name + '" value="' + esc(valor || '') + '" class="' + C.input + '" ' + (attrs || '') + '>';
  }
  /** Campo de dinero: se muestra con puntos de miles mientras se escribe (Gastos.formatearDinero). */
  function dinero(name, valor, attrs) {
    return '<input name="' + name + '" data-money value="' + esc(valor ? Gastos.formatoNum(valor) : '') + '" inputmode="decimal" autocomplete="off" placeholder="0" class="' + C.input + ' text-right tabular-nums" ' + (attrs || '') + '>';
  }

  /** Tipos de archivo que acepta cada grupo (los valida también el servidor: GasConfig::$EXT_ARCHIVOS). */
  const ACEPTA = {
    pdf: 'application/pdf,.pdf',
    imagen: 'application/pdf,.pdf,image/png,image/jpeg,image/webp',
    documento: 'application/pdf,.pdf,image/png,image/jpeg,image/webp,.xls,.xlsx,.csv,.doc,.docx,.txt',
  };
  const CLS_FILE = 'block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100';

  /** Botón que limpia un adjunto (por si te arrepientes de un archivo y quieres enviar menos). Aparece solo si hay un archivo elegido. */
  const BTN_QUITAR = '<button type="button" data-limpiar-archivo title="Quitar el archivo elegido" ' +
    'class="hidden shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50">✕ Quitar</button>';

  /** Input de archivo con su botón «Quitar». grupo: pdf | imagen (PDF o foto) | documento (PDF, imagen, Excel, Word…). */
  function archivo(name, requerido, grupo, etiqueta) {
    return '<div data-archivo class="flex items-center gap-2"><div class="min-w-0 flex-1">' +
      '<input type="file" name="' + name + '" accept="' + ACEPTA[grupo || 'pdf'] + '" data-tipos="' + (grupo || 'pdf') + '"' +
      (etiqueta ? ' data-etiqueta="' + esc(etiqueta) + '"' : '') + (requerido ? ' required' : '') + ' class="' + CLS_FILE + '"></div>' + BTN_QUITAR + '</div>';
  }
  /** Muestra u oculta «Quitar» según haya archivo elegido. */
  function actualizarQuitar(f) {
    const cont = f.closest('[data-archivo]');
    const b = cont && cont.querySelector('[data-limpiar-archivo]');
    if (b) b.classList.toggle('hidden', !f.files.length);
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('input[type=file]')) actualizarQuitar(e.target);
  });
  document.addEventListener('click', function (e) {
    const b = e.target.closest ? e.target.closest('[data-limpiar-archivo]') : null;
    if (!b) return;
    const f = b.closest('[data-archivo]').querySelector('input[type=file]');
    f.value = '';
    f.dispatchEvent(new Event('change', { bubbles: true })); // los demás listeners (vista previa, obligatoriedad) se enteran
  });
  function pdf(name, requerido) {
    return archivo(name, requerido, 'pdf');
  }
  function radios(name, pares, sel) {
    return '<div class="flex flex-wrap gap-4">' + pares.map(function (p) {
      return '<label class="inline-flex items-center gap-2 text-sm"><input type="radio" name="' + name + '" value="' + p[0] + '" required ' +
        (p[0] === sel ? 'checked' : '') + ' class="h-4 w-4 text-indigo-600"> ' + p[1] + '</label>';
    }).join('') + '</div>';
  }
  /**
   * Select de centros de costos (T_CENTROS_COSTOS). Si el valor guardado ya no está en la lista
   * se conserva como opción para no perderlo. `cls` = clases del select.
   */
  function selectCC(name, valor, opc, attrs, cls) {
    const lista = (opc && opc.centrosCostos) || [];
    const pares = lista.map(function (c) { return [c.CENTRO, c.CENTRO + ' — ' + (c.DESCRIPCION || '')]; });
    if (valor && !lista.some(function (c) { return c.CENTRO === valor; })) pares.unshift([valor, valor]);
    return '<select name="' + name + '" data-cc class="' + (cls || C.input) + '" ' + (attrs || '') + '>' + Gastos.opts(pares, valor || '', 'Selecciona…') + '</select>';
  }

  /**
   * Convierte en Select2 (con buscador) los selects de centros de costo que haya en `raiz`.
   * Si Select2 no cargó (sin internet), se dejan como select normal. Al elegir se dispara también
   * el evento nativo «change», así los listeners de JavaScript puro se enteran del cambio.
   */
  function initSelect2(raiz) {
    if (!window.jQuery || !jQuery.fn || !jQuery.fn.select2 || !raiz) return;
    raiz.querySelectorAll('select[data-cc]').forEach(function (sel) {
      if (sel.classList.contains('select2-hidden-accessible')) return;
      const modalCont = sel.closest('[data-modal]');
      jQuery(sel).select2({
        width: '100%', placeholder: 'Busca el centro de costo…', language: { noResults: function () { return 'Sin resultados'; } },
        dropdownParent: modalCont ? jQuery(modalCont.firstElementChild) : jQuery(document.body),
      }).on('select2:select select2:clear', function () { sel.dispatchEvent(new Event('change', { bubbles: true })); });
    });
  }

  /**
   * Señala un campo inválido. Los selects con Select2 están ocultos (el navegador no puede mostrar su
   * aviso): se abre el buscador y se avisa con un mensaje.
   */
  function senalarInvalido(inv) {
    if (inv.classList.contains('select2-hidden-accessible') && window.jQuery) {
      const cont = inv.nextElementSibling;
      if (cont && cont.scrollIntoView) cont.scrollIntoView({ block: 'center' });
      jQuery(inv).select2('open');
      return Gastos.error({ gastos: true, mensaje: 'Selecciona el centro de costo.' }).then(function () { jQuery(inv).select2('open'); });
    }
    inv.reportValidity();
  }

  /**
   * Adjunto que acepta PDF o imagen y permite pegar un pantallazo con Ctrl+V (Tesorería / Contabilidad,
   * y el comprobante de reintegro). La imagen pegada se asigna al <input type=file>, así viaja igual que un archivo elegido.
   */
  function soporte(name, requerido, nota) {
    return '<div data-soporte class="space-y-2">' +
      archivo(name, requerido, 'imagen') +
      '<div tabindex="0" data-pegar class="rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-center text-sm text-slate-500 focus:border-indigo-400 focus:outline-none">' +
        'O haz clic aquí y pega un pantallazo con <b>Ctrl+V</b>' + (nota ? ' · ' + nota : '') + '</div>' +
      '<div data-vista class="hidden"></div></div>';
  }

  /** Pegar imágenes (Ctrl+V) en el formulario: va al adjunto que tenga el foco o, si no, al primero vacío. */
  function bindPegar(form) {
    const zonas = form.querySelectorAll('[data-soporte]');
    if (!zonas.length) return;
    const vista = function (z) {
      const f = z.querySelector('input[type=file]').files[0];
      const v = z.querySelector('[data-vista]');
      v.classList.toggle('hidden', !f);
      if (!f) { v.innerHTML = ''; return; }
      v.innerHTML = /^image\//.test(f.type)
        ? '<img alt="Imagen pegada" class="max-h-40 rounded-lg border border-slate-200" src="' + URL.createObjectURL(f) + '"><div class="mt-1 text-xs text-slate-500">' + esc(f.name) + '</div>'
        : '<div class="text-xs text-slate-500">Archivo: ' + esc(f.name) + '</div>';
    };
    zonas.forEach(function (z) { z.querySelector('input[type=file]').addEventListener('change', function () { vista(z); }); });
    document.addEventListener('paste', function (e) {
      if (!document.body.contains(form)) return;
      const items = (e.clipboardData && e.clipboardData.items) || [];
      let img = null;
      for (let i = 0; i < items.length; i++) { if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { img = items[i].getAsFile(); break; } }
      if (!img) return;
      const foco = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-soporte]') : null;
      const libres = Array.prototype.filter.call(zonas, function (z) { return !z.closest('.hidden') && !z.querySelector('input[type=file]').disabled && !z.querySelector('input[type=file]').files.length; });
      const z = foco || libres[0] || zonas[0];
      const ext = img.type === 'image/jpeg' ? 'jpg' : img.type === 'image/webp' ? 'webp' : 'png';
      const dt = new DataTransfer();
      dt.items.add(new File([img], 'pantallazo-' + Gastos.isoFecha(new Date()) + '.' + ext, { type: img.type }));
      const inp = z.querySelector('input[type=file]');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      e.preventDefault();
    });
  }

  function areaComentario(obligatorio, label) {
    return campo(label || 'Comentario', '<textarea name="comentario" rows="3" ' + (obligatorio ? 'required' : '') + ' class="' + C.input + '"></textarea>');
  }
  function selectProceso(S, opc) {
    const pares = opc.procesos.map(function (p) { return [p.ID, p.PROCESO]; });
    return campo('Departamento o proceso',
      '<select name="proceso_id" required class="' + C.input + '">' + Gastos.opts(pares, S.PROCESO_ID, 'Selecciona…') + '</select>');
  }

  /**
   * Bloque de datos del tercero, con búsqueda en T_TERCEROS para autocompletar.
   * Con `sinCC` no se pide el centro de costos (en la legalización se reparte por centros de costo).
   */
  function tercero(S, opc, sinCC) {
    return '<fieldset class="space-y-3 rounded-xl border border-slate-200 p-4">' +
      '<legend id="tituloTercero" class="px-2 text-sm font-semibold text-slate-700">Datos del tercero</legend>' +
      campo('Buscar tercero (NIT o razón social)',
        '<input id="buscarTercero" list="dlTerceros" autocomplete="off" placeholder="Escribe al menos 3 caracteres…" class="' + C.input + '">' +
        '<datalist id="dlTerceros"></datalist>') +
      '<div class="grid gap-3 sm:grid-cols-2">' +
        campo('NIT', input('tercero_nit', S.TERCERO_NIT, 'required maxlength="16"')) +
        campo('Razón social', input('tercero_nombre', S.TERCERO_NOMBRE, 'required maxlength="150"')) +
        campo('Celular', input('tercero_celular', S.TERCERO_CELULAR, 'required inputmode="numeric" maxlength="15"')) +
        campo('Correo', input('tercero_email', S.TERCERO_EMAIL, 'required type="email" maxlength="100"')) +
        (sinCC ? '' : '<div data-cc-tercero>' + campo('Centro de costos', selectCC('centro_costos', S.CENTRO_COSTOS, opc, 'required')) + '</div>') +
      '</div></fieldset>';
  }

  /** Enlaza el buscador de terceros con los campos del formulario. */
  function bindTercero(form) {
    const buscador = form.querySelector('#buscarTercero');
    if (!buscador) return;
    const lista = form.querySelector('#dlTerceros');
    let mapa = {};
    // Solo los campos de este bloque (el modal de viáticos tiene campos con el mismo nombre).
    const fs = buscador.closest('fieldset');
    const f = function (n) { return fs.querySelector('[name="' + n + '"]'); };
    function rellenar(t) {
      f('tercero_nit').value = t.NIT || '';
      f('tercero_nombre').value = t.NOMBRE || '';
      f('tercero_celular').value = (t.CELULAR || '').replace(/\D/g, '');
      f('tercero_email').value = t.EMAIL || '';
    }
    buscador.addEventListener('input', Gastos.debounce(function () {
      const v = buscador.value.trim();
      if (mapa[v]) { rellenar(mapa[v]); return; }
      if (v.length < 3) return;
      Gastos.api('catalogo', 'terceros', { q: v }).then(function (rows) {
        mapa = {};
        lista.innerHTML = rows.map(function (t) {
          const clave = t.NIT + ' — ' + t.NOMBRE;
          mapa[clave] = t;
          return '<option value="' + esc(clave) + '"></option>';
        }).join('');
      }).catch(function () {});
    }, 300));
  }

  /** Alterna la visibilidad de un bloque según el valor de un radio/select. */
  /**
   * Habilita o deshabilita todos los campos de un contenedor. Lo deshabilitado no se envía ni se
   * valida; el "required" original se recuerda en data-req para restaurarlo.
   */
  function habilitar(cont, on) {
    cont.querySelectorAll('input,select,textarea').forEach(function (i) {
      if (i.dataset.req === undefined) i.dataset.req = i.required ? '1' : '0';
      i.disabled = !on;
      i.required = on && i.dataset.req === '1';
      // Select2 pinta su propio estado: se sincroniza para que un select de centro de costo nunca quede «deshabilitado» de más.
      if (i.tagName === 'SELECT' && i.classList.contains('select2-hidden-accessible') && window.jQuery) {
        jQuery(i).prop('disabled', !on).trigger('change.select2');
        const c = i.nextElementSibling;
        if (c && c.classList && c.classList.contains('select2-container')) c.classList.toggle('select2-container--disabled', !on);
      }
    });
  }

  /** Muestra (y habilita) un bloque solo cuando el campo `nombre` vale `valor`. */
  function mostrarSi(form, nombre, valor, selector) {
    const bloque = form.querySelector(selector);
    const actualizar = function () {
      const el = form.elements[nombre];
      const ver = (el && el.value !== undefined ? el.value : '') === valor;
      bloque.classList.toggle('hidden', !ver);
      habilitar(bloque, ver);
    };
    form.querySelectorAll('[name="' + nombre + '"]').forEach(function (e) { e.addEventListener('change', actualizar); });
    actualizar();
  }

  /* ------------------------------------------------------------------ modales */

  /**
   * Modal a pantalla completa. Si va dentro del <form>, sus campos se envían con el formulario
   * aunque esté cerrado. Botones: [data-abrir="id"] lo abre, [data-cerrar] lo cierra y
   * [data-guardar] valida sus campos y lo cierra (dispara el evento "formato-guardado").
   * `extra` (opcional) = HTML de botones adicionales a la izquierda; `etqGuardar` cambia el texto de [data-guardar].
   */
  function modal(id, cuerpo, ro, ancho, extra, etqGuardar) {
    return '<div id="' + id + '" data-modal class="fixed inset-0 z-40 hidden overflow-y-auto bg-slate-900/50 p-2 sm:p-6">' +
      '<div class="mx-auto ' + (ancho || 'max-w-6xl') + ' rounded-xl bg-white p-4 shadow-2xl sm:p-6">' + cuerpo +
      '<div class="mt-5 flex flex-wrap justify-end gap-3">' + (ro ? '' : extra || '') +
        (ro ? '<button type="button" data-cerrar class="' + C.btn + ' ' + C.ghost + '">Cerrar</button>'
            : '<button type="button" data-cerrar class="' + C.btn + ' ' + C.ghost + '">Cerrar sin validar</button>' +
              '<button type="button" data-guardar class="' + C.btn + ' ' + C.primary + '">' + (etqGuardar || 'Guardar formato') + '</button>') +
      '</div></div></div>';
  }

  /**
   * Botón «Guardar avance» de la legalización de viáticos: guarda los gastos y sus soportes en el
   * servidor sin enviar el paso (dispara "guardar-borrador"; lo atiende solicitud.js).
   */
  function botonAvance(extraCls) {
    return '<button type="button" data-borrador class="' + C.btn + ' border border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 ' + (extraCls || '') + '">' +
      '💾 Guardar avance</button>';
  }
  document.addEventListener('click', function (e) {
    const b = e.target.closest('[data-borrador]');
    if (b) b.dispatchEvent(new CustomEvent('guardar-borrador', { bubbles: true, detail: { boton: b } }));
  });

  function abrirModal(m) {
    m.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
  }

  function cerrarModal(m) {
    m.classList.add('hidden');
    if (!document.querySelector('[data-modal]:not(.hidden)')) document.body.classList.remove('overflow-hidden');
  }

  // Delegación global (una sola vez) para abrir, cerrar y guardar modales.
  document.addEventListener('click', function (e) {
    const ab = e.target.closest('[data-abrir]');
    if (ab) { const m = document.getElementById(ab.dataset.abrir); if (m) abrirModal(m); return; }
    const m = e.target.closest('[data-modal]');
    if (!m) return;
    if (e.target.closest('[data-imprimir]')) { if (m._imprimir) m._imprimir(); return; }
    if (e.target.closest('[data-cerrar]') || e.target === m) { cerrarModal(m); return; }
    if (e.target.closest('[data-guardar]')) {
      // El primer campo inválido del formato se señala sin cerrar el modal.
      const inv = Array.prototype.filter.call(m.querySelectorAll('input,select,textarea'), function (i) { return !i.disabled && !i.checkValidity(); })[0];
      if (inv) { senalarInvalido(inv); return; }
      cerrarModal(m);
      m.dispatchEvent(new CustomEvent('formato-guardado', { bubbles: true }));
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    const abiertos = document.querySelectorAll('[data-modal]:not(.hidden)');
    if (abiertos.length) cerrarModal(abiertos[abiertos.length - 1]);
  });

  /* --------------------------------------------- piezas visuales de los formatos */

  const BARRA = 'bg-[#12808a] px-2 py-1 text-center text-xs font-bold uppercase tracking-wide text-white';
  const CELDA = 'border border-slate-300 px-2 py-1 align-middle';
  const CAMPO_F = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-[#12808a] focus:outline-none focus:ring-1 focus:ring-[#12808a]';

  /** Logos de los formatos: org. 2000 (Roma) y org. 1000 (MULTIDROGAS). */
  const LOGOS = {
    '2000': 'https://www.pwmultiroma.com/adg/resources/images/logo_roma.jpg',
    '1000': 'https://www.pwmultiroma.com/adg/resources/images/logo_cm.jpg',
  };
  function logoOrg(S) {
    const org = String((S && S.ORGANIZACION_VENTA) || '').trim();
    return LOGOS[org] || LOGOS['2000'];
  }

  /** Encabezado como el de los formatos impresos: logo, título y la caja de código/versión. */
  function encabezado(titulo, codigo, version, fecha, S) {
    return '<table class="mb-3 w-full border-collapse text-sm"><tr>' +
      '<td class="' + CELDA + ' w-24 text-center sm:w-40"><img src="' + logoOrg(S) + '" alt="Logo" class="mx-auto max-h-14 w-auto max-w-full object-contain"></td>' +
      '<td class="' + CELDA + ' text-center text-base font-semibold uppercase">' + titulo + '</td>' +
      '<td class="' + CELDA + ' hidden w-44 p-0 text-xs sm:table-cell print:table-cell"><div class="border-b border-slate-300 px-2 py-0.5">Código: ' + codigo + '</div>' +
        '<div class="border-b border-slate-300 px-2 py-0.5">Versión: ' + version + '</div>' +
        '<div class="border-b border-slate-300 px-2 py-0.5">Página 1 de 1</div><div class="px-2 py-0.5">Fecha: ' + fecha + '</div></td>' +
      '</tr></table>';
  }

  /** Celda "etiqueta: valor" para los formatos en solo lectura. */
  function dato(etiqueta, valor) {
    return '<td class="' + CELDA + '"><span class="text-xs font-semibold uppercase text-slate-500">' + etiqueta + ':</span> <span data-dato="' + etiqueta + '">' + esc(valor || '—') + '</span></td>';
  }

  /** Regla del número de contabilización: solo dígitos, máximo 10 (igual que GasCatalogo::contabilizacionValida). */
  const RE_CONTAB = /^[0-9]{1,10}$/;

  /** Códigos de los formatos de viáticos: los de la organización de la solicitud o, si no hay, los del usuario. */
  function codigos(S, opc) {
    return (S && S.formatos) || (opc && opc.formatos) || { solicitud: 'F-FR-023', legalizacion: 'F-FR-024' };
  }

  /** ¿Ya hay un archivo de esa categoría en la solicitud? (p. ej. al corregir una devolución). */
  function tieneArchivo(S, cat) {
    return (S.archivos || []).some(function (a) { return a.CATEGORIA === cat; });
  }

  /* --------------------------------------------- soporte de pago (toda solicitud lo indica) */

  function valorSoporte(S) {
    return S.REQUIERE_SOPORTE_PAGO === null || S.REQUIERE_SOPORTE_PAGO === undefined ? '' : (Number(S.REQUIERE_SOPORTE_PAGO) ? 'SI' : 'NO');
  }

  /** Pregunta «¿Requiere soporte de pago?». Tesorería verá el apartado para subirlo solo si se responde «Sí». */
  function preguntaSoporte(S) {
    return campo('¿Requiere soporte de pago?', radios('requiere_soporte', [['SI', 'Sí'], ['NO', 'No']], valorSoporte(S)) +
      '<p class="mt-1 text-xs text-slate-500">Si respondes «Sí», Tesorería subirá el soporte de pago cuando pague.</p>');
  }

  /** En la legalización se pregunta si el flujo no lo preguntó antes (flujo de factura o solicitudes antiguas). */
  function pideSoporte(S) {
    return S.TIPO === 'FACTURA' || S.TIPO === 'LEG_VIATICOS' || valorSoporte(S) === '';
  }

  /* --------------------------------------------- reparto por centros de costo */

  let seqCentro = 0;

  function filaCentro(opc, cc, valor) {
    const i = seqCentro++;
    return '<div data-centro-fila class="grid items-end gap-2 sm:grid-cols-[1fr_12rem_auto]">' +
      campo('Centro de costo', selectCC('centros[' + i + '][centro]', cc || '', opc, 'required data-centro')) +
      campo('Valor', dinero('centros[' + i + '][valor]', valor ? Number(valor) : '', 'required data-centro-valor')) +
      '<button type="button" data-centro-quitar title="Quitar centro de costo" class="mb-0.5 rounded-lg border border-slate-300 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">✕</button></div>';
  }

  /**
   * Bloque para repartir un valor entre uno o más centros de costo (la suma debe cuadrar).
   * etapa: 'LEGALIZACION' (valor de la factura, campo valor_total) o 'ANTICIPO' (valor del anticipo,
   * campo valor_anticipo). Se prellena con el reparto guardado de esa etapa; la legalización, si aún
   * no tiene, con el del anticipo.
   */
  function centrosCosto(S, opc, etapa) {
    const anticipo = etapa === 'ANTICIPO';
    const de = function (e) { return (S.centros || []).filter(function (c) { return (c.ETAPA || 'LEGALIZACION') === e; }); };
    let previas = de(etapa);
    if (!previas.length && !anticipo) previas = de('ANTICIPO');
    if (!previas.length) previas = [{ CENTRO: S.CENTRO_COSTOS || '', VALOR: anticipo ? (S.TIPO_ANTICIPO === 'FACTURA' ? S.VALOR_ANTICIPO : '') : S.VALOR_TOTAL || '' }];
    const que = anticipo ? 'del anticipo' : 'de la factura';
    return '<fieldset data-centros data-total="' + (anticipo ? 'valor_anticipo' : 'valor_total') + '" data-total-txt="' + que + '" class="space-y-3 rounded-xl border border-slate-200 p-4">' +
      '<legend class="px-2 text-sm font-semibold text-slate-700">Centros de costo</legend>' +
      '<p class="text-xs text-slate-500">Elige a qué centro de costo va el valor ' + que + '. Si se reparte entre varios, agrega uno por uno con su valor: la suma debe ser igual al valor ' + que + '.</p>' +
      '<div data-centros-filas class="space-y-2">' + previas.map(function (c) { return filaCentro(opc, c.CENTRO, c.VALOR); }).join('') + '</div>' +
      '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<button type="button" data-centro-add class="' + C.btn + ' ' + C.ghost + '">+ Agregar centro de costo</button>' +
        '<div data-centros-suma class="text-sm"></div></div>' +
      '</fieldset>';
  }

  function sumaCentros(blq) {
    let t = 0;
    blq.querySelectorAll('[data-centro-valor]').forEach(function (i) { t += Gastos.num(i.value); });
    return Math.round(t * 100) / 100;
  }

  /** Filas dinámicas del reparto y suma en vivo contra el valor de la factura. */
  function bindCentros(form, opc) {
    const blq = form.querySelector('[data-centros]');
    if (!blq) return;
    const filas = blq.querySelector('[data-centros-filas]');
    const total = form.elements[blq.dataset.total];
    const act = function () {
      const n = filas.querySelectorAll('[data-centro-fila]').length;
      filas.querySelectorAll('[data-centro-quitar]').forEach(function (b) { b.classList.toggle('invisible', n <= 1); });
      const suma = sumaCentros(blq);
      const t = total ? Math.round(Gastos.num(total.value) * 100) / 100 : 0;
      const dif = Math.round((t - suma) * 100) / 100;
      const caja = blq.querySelector('[data-centros-suma]');
      caja.className = 'text-sm font-semibold ' + (dif === 0 && t > 0 ? 'text-emerald-700' : 'text-amber-700');
      caja.textContent = 'Suma ' + Gastos.moneda(suma) + ' de ' + Gastos.moneda(t) +
        (dif === 0 ? (t > 0 ? ' ✓' : '') : dif > 0 ? ' · faltan ' + Gastos.moneda(dif) : ' · sobran ' + Gastos.moneda(-dif));
    };
    blq.querySelector('[data-centro-add]').addEventListener('click', function () {
      filas.insertAdjacentHTML('beforeend', filaCentro(opc, '', ''));
      initSelect2(filas.lastElementChild);
      act();
    });
    filas.addEventListener('click', function (e) {
      const b = e.target.closest('[data-centro-quitar]');
      if (!b || filas.querySelectorAll('[data-centro-fila]').length <= 1) return;
      b.closest('[data-centro-fila]').remove();
      act();
    });
    // Con un solo centro, su valor sigue al de la factura mientras no se cambie a mano.
    filas.addEventListener('input', function (e) { if (e.target.hasAttribute('data-centro-valor')) e.target.dataset.manual = '1'; act(); });
    if (total) {
      total.addEventListener('input', function () {
        const vals = filas.querySelectorAll('[data-centro-valor]');
        if (vals.length === 1 && !vals[0].dataset.manual) vals[0].value = total.value;
        act();
      });
    }
    act();
  }

  /** La suma de los centros debe ser igual al valor de la factura, sin centros repetidos (lo valida también el servidor). */
  function validarCentros(form) {
    const blq = form.querySelector('[data-centros]');
    if (!blq || blq.querySelector('[data-centro]').disabled) return;
    const vistos = {};
    let rep = null;
    blq.querySelectorAll('[data-centro]').forEach(function (sel) {
      if (sel.value && vistos[sel.value]) rep = rep || sel.value;
      vistos[sel.value] = true;
    });
    if (rep) return 'El centro de costo ' + rep + ' está repetido: suma sus valores en una sola fila.';
    const t = Math.round(Gastos.num(form.elements[blq.dataset.total].value) * 100) / 100;
    const suma = sumaCentros(blq);
    if (suma !== t) return 'La suma de los centros de costo (' + Gastos.moneda(suma) + ') debe ser igual al valor ' + blq.dataset.totalTxt + ' (' + Gastos.moneda(t) + ').';
  }

  /* --------------------------------------------- datos de la factura */

  /** Opciones de «¿De dónde sale el pago?»: la empresa se llama según la organización de la solicitud (Roma / MULTIDROGAS). */
  function listaFondos(S, opc) { return S.fondos || (opc && opc.fondos) || {}; }

  function preliminarDatos(S, opc) {
    const lf = listaFondos(S, opc);
    const fondos = Object.keys(lf).map(function (k) { return [k, lf[k]]; });
    return '<div class="grid gap-4 sm:grid-cols-2">' +
      campo('Número de preliminar (solo números, máx. 10 dígitos)', input('num_preliminar', S.NUM_PRELIMINAR, 'required inputmode="numeric" maxlength="10" pattern="[0-9]{1,10}" title="Solo números, máximo 10 dígitos"')) +
      campo('Fecha de factura', input('fecha_factura', S.FECHA_FACTURA, 'type="date" required')) +
      campo('Valor de la factura', dinero('valor_total', S.VALOR_TOTAL ? Number(S.VALOR_TOTAL) : '', 'required')) +
      (S.PROCESO_ID ? '' : selectProceso(S, opc)) +
      '</div>' +
      (S.DESCRIPCION ? '' : campo('Descripción', '<textarea name="descripcion" rows="2" maxlength="500" class="' + C.input + '"></textarea>')) +
      centrosCosto(S, opc, 'LEGALIZACION') +
      // ¿De dónde sale la plata? Roma por defecto; Fondo y Nota piden su número; Tarjeta, sus datos.
      '<div class="grid items-end gap-4 sm:grid-cols-2">' +
        campo('¿De dónde sale el pago?', radios('fondo', fondos, Object.keys(lf).indexOf(S.FONDO) !== -1 ? S.FONDO : 'ROMA')) +
        '<div data-fondo class="hidden">' + campo('<span data-fondo-etq>Número</span>', input('fondo_numero', S.FONDO_NUMERO, 'maxlength="30"')) + '</div>' +
      '</div>' +
      '<div data-tarjeta class="hidden grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">' +
        campo('Últimos 4 dígitos de la tarjeta', input('tarjeta_ultimos4', S.TARJETA_ULTIMOS4, 'maxlength="4" inputmode="numeric" pattern="[0-9]{4}" placeholder="1234" title="Los últimos 4 dígitos de la tarjeta"')) +
        campo('Titular', input('tarjeta_titular', S.TARJETA_TITULAR, 'maxlength="150"')) +
        campo('Banco', input('tarjeta_banco', S.TARJETA_BANCO, 'maxlength="80"')) +
      '</div>';
  }

  /** Muestra el número del fondo / de la nota, o los datos de la tarjeta, según de dónde sale el pago. */
  function bindFondo(form) {
    const blq = form.querySelector('[data-fondo]');
    if (!blq) return;
    const tar = form.querySelector('[data-tarjeta]');
    const act = function () {
      const v = form.elements.fondo ? form.elements.fondo.value : 'ROMA';
      const pide = v === 'FONDO' || v === 'NOTA';
      const apagado = form.elements.fondo && form.elements.fondo[0] && form.elements.fondo[0].disabled;
      blq.classList.toggle('hidden', !pide);
      blq.querySelector('[data-fondo-etq]').textContent = v === 'NOTA' ? 'Número de la nota' : 'Número del fondo';
      blq.querySelector('input').required = pide && !blq.querySelector('input').disabled;
      if (tar) {
        tar.classList.toggle('hidden', v !== 'TARJETA');
        tar.querySelectorAll('input').forEach(function (i) { i.required = v === 'TARJETA' && !apagado && !i.disabled; });
      }
    };
    form.querySelectorAll('[name="fondo"]').forEach(function (r) { r.addEventListener('change', act); });
    act();
  }

  /** Recalcula qué campos del fondo / la tarjeta son obligatorios (tras habilitar o deshabilitar el bloque). */
  function bindFondoRefrescar(form) {
    const r = form.querySelector('[name="fondo"]:checked') || form.querySelector('[name="fondo"]');
    if (r) r.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** El número es obligatorio con Fondo o Nota; con Tarjeta, sus 3 datos (lo valida también el servidor). */
  function validarFondo(form) {
    const f = form.elements.fondo;
    if (!f || !f.length || f[0].disabled) return;
    if ((f.value === 'FONDO' || f.value === 'NOTA') && !form.elements.fondo_numero.value.trim()) {
      return f.value === 'NOTA' ? 'Indica el número de la nota.' : 'Indica el número del fondo.';
    }
    if (f.value === 'TARJETA') {
      if (!/^[0-9]{4}$/.test(form.elements.tarjeta_ultimos4.value.trim())) return 'Tarjeta: escribe los últimos 4 dígitos (solo números).';
      if (!form.elements.tarjeta_titular.value.trim()) return 'Tarjeta: indica el titular.';
      if (!form.elements.tarjeta_banco.value.trim()) return 'Tarjeta: indica el banco.';
    }
  }

  /**
   * Factura en PDF (obligatoria), contrato (opcional) y preliminar en PDF (opcional).
   * El soporte de pago lo sube Tesorería al pagar, si se indicó que se requiere.
   * Con `soloFactura` solo se piden la factura y el contrato (decisión «legalizar»).
   */
  function preliminarArchivos(S, soloFactura) {
    const contrato = campo('Contrato u otro documento — opcional (PDF, imagen, Excel o Word)', archivo('contrato_pdf', false, 'documento', 'Contrato u otro documento') +
      '<p class="mt-1 text-xs text-slate-500">Adjúntalo si hay contrato: Gerencia administrativa lo usa para validar que la factura corresponde a lo pactado.</p>');
    // Soportes 3 y 4 (opcionales): PDF, imagen, Excel o Word.
    return '<div class="grid gap-4 sm:grid-cols-2">' +
      campo('Factura (PDF) — obligatoria', pdf('factura_pdf', true)) + contrato +
      campo('Preliminar — opcional (PDF, imagen, Excel o Word)', archivo('preliminar_pdf', false, 'documento', 'Preliminar')) +
      '</div>';
  }

  /* ------------------------------------------------------------- impresión de formatos */

  /**
   * Imprime solo el HTML indicado (el resto de la página se oculta con @media print).
   * Se espera un momento para que Tailwind genere las clases del contenido nuevo.
   */
  function imprimir(html, horizontal) {
    // Hoja carta con márgenes de 10 mm: área imprimible en píxeles CSS (96 por pulgada).
    const MM = 96 / 25.4;
    const dispW = Math.floor((horizontal ? 279.4 : 215.9) - 20) * MM;
    const dispH = Math.floor((horizontal ? 215.9 : 279.4) - 20) * MM - 4;
    let st = document.getElementById('estiloImpresion');
    if (!st) {
      st = document.createElement('style');
      st.id = 'estiloImpresion';
      document.head.appendChild(st);
    }
    st.textContent = '#zonaImpresion{display:none}' +
      '@media print{html,body.gas-imprimiendo{height:auto!important}body.gas-imprimiendo{overflow:visible!important;background:#fff!important}' +
      'body.gas-imprimiendo>*:not(#zonaImpresion){display:none!important}' +
      'body.gas-imprimiendo #zonaImpresion{display:block!important}' +
      '#zonaImpresion *{-webkit-print-color-adjust:exact;print-color-adjust:exact;break-inside:avoid}' +
      '#zonaImpresion .overflow-x-auto{overflow:visible!important}#zonaImpresion table{min-width:0!important}' +
      '@page{size:letter ' + (horizontal ? 'landscape' : 'portrait') + ';margin:10mm}}';
    let z = document.getElementById('zonaImpresion');
    if (!z) {
      z = document.createElement('div');
      z.id = 'zonaImpresion';
      document.body.appendChild(z);
    }
    z.innerHTML = '<div id="hojaImpresion" class="bg-white text-slate-900">' + html + '</div>';
    const hoja = z.firstChild;

    // Ajusta el formato para que quepa en UNA sola hoja: se reduce (zoom) hasta que el alto entre en la página.
    const ajustar = function () {
      z.style.cssText = 'display:block;position:absolute;left:-99999px;top:0;visibility:hidden';
      let k = 1;
      for (let i = 0; i < 12; i++) {
        hoja.style.zoom = k;
        hoja.style.width = Math.floor(dispW / k) + 'px';
        const h = hoja.getBoundingClientRect().height;
        if (h <= dispH || k <= 0.35) break;
        k = Math.max(0.35, k * Math.min(0.97, dispH / h));
      }
      z.style.cssText = '';
    };
    const imgs = Array.prototype.slice.call(z.querySelectorAll('img'));
    const listo = Promise.all(imgs.map(function (im) {
      return im.complete ? Promise.resolve() : new Promise(function (ok) { im.onload = im.onerror = ok; });
    }));
    document.body.classList.add('gas-imprimiendo');
    const fin = function () { document.body.classList.remove('gas-imprimiendo'); window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    // Se espera a que carguen los logos y Tailwind genere las clases del contenido nuevo.
    listo.then(function () { setTimeout(function () { ajustar(); window.print(); }, 250); });
  }

  /* ------------------------------------------------------------------ formularios */

  /** ¿Se cumple la condición de un paso dado lo que el usuario eligió? (misma regla que GasCatalogo::cumpleCondicion). */
  function cumple(cond, hayAnticipo) {
    switch (cond) {
      case 'ANTICIPO_SI': case 'ANTICIPO_COTIZACION': return hayAnticipo;
      case 'ANTICIPO_NO': return !hayAnticipo;
      case 'ANTICIPO_FACTURA': case 'ANTICIPO_VIATICOS': case 'SALDO_EMPLEADO': case 'JEFE_VIATICOS': return false; // en cotización el anticipo es "por cotización"
      default: return true;
    }
  }

  /**
   * Predice a qué paso se llega después del actual y cuáles se omiten, según haya o no anticipo.
   * Con `registraPreliminar` (legalizar) el paso «Legalización» del solicitante
   * queda hecho al enviar, así que tampoco se cuenta como siguiente. Sirve para advertir antes de enviar.
   */
  function siguiente(S, hayAnticipo, registraPreliminar) {
    const actual = S.pasoActual ? Number(S.pasoActual.ORDEN) : 0;
    const omitidos = [];
    const hechos = [];
    let sig = null;
    S.pasos
      .filter(function (p) { return Number(p.ORDEN) > actual && p.ESTADO === 'PENDIENTE'; })
      .sort(function (a, b) { return Number(a.ORDEN) - Number(b.ORDEN); })
      .some(function (p) {
        if (registraPreliminar && p.ACCION === 'MONTAR_PRELIMINAR' && p.RESPONSABLE_TIPO === 'SOLICITANTE' && !hechos.length) {
          hechos.push(p);
          return false;
        }
        if (cumple(p.CONDICION, hayAnticipo)) { sig = p; return true; }
        omitidos.push(p);
        return false;
      });
    return { siguiente: sig, omitidos: omitidos, hechos: hechos };
  }

  const FORMS = {};

  FORMS.SUBIR_COTIZACIONES = {
    html: function (S, paso, opc) {
      let h = '<div class="grid gap-4 sm:grid-cols-2">' + selectProceso(S, opc) + preguntaSoporte(S) + '</div>' +
        campo('Descripción del gasto', '<textarea name="descripcion" rows="2" required maxlength="500" class="' + C.input + '">' + esc(S.DESCRIPCION || '') + '</textarea>') +
        '<p class="text-sm text-slate-500">Adjunta <b>al menos una cotización</b> en PDF (máx. 10 MB c/u; hasta tres). ' +
        'Por cada PDF que adjuntes, el <b>proveedor</b> y el <b>valor</b> son obligatorios.</p>';
      const previas = {};
      (S.cotizaciones || []).forEach(function (c) { previas[c.NUMERO] = c; });
      for (let n = 1; n <= 3; n++) {
        const c = previas[n];
        h += '<div data-cot="' + n + '" class="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">' +
          '<div class="sm:col-span-3 text-sm font-semibold text-slate-700">Cotización ' + n + (n === 1 ? ' <span class="text-xs font-normal text-slate-500">(obligatoria al menos una)</span>' : ' <span class="text-xs font-normal text-slate-500">(opcional)</span>') + '</div>' +
          campo('Proveedor', input('cot[' + n + '][proveedor]', c ? c.PROVEEDOR : '', 'maxlength="150" data-cot-prov')) +
          campo('Valor', dinero('cot[' + n + '][valor]', c && Number(c.VALOR) > 0 ? Number(c.VALOR) : '', 'data-cot-valor')) +
          campo('Archivo PDF', pdf('cot_' + n, false).replace('<input ', '<input data-cot-pdf ')) + '</div>';
      }
      return h;
    },
    bind: function (form) {
      // Si hay PDF en una cotización, su proveedor y valor pasan a ser obligatorios.
      form.querySelectorAll('[data-cot]').forEach(function (bloque) {
        const f = bloque.querySelector('[data-cot-pdf]');
        const act = function () {
          const on = f.files.length > 0;
          bloque.querySelector('[data-cot-prov]').required = on;
          bloque.querySelector('[data-cot-valor]').required = on;
        };
        f.addEventListener('change', act);
        act();
      });
    },
    validar: function (form) {
      const archivos = Array.prototype.filter.call(form.querySelectorAll('[data-cot-pdf]'), function (i) { return i.files.length; });
      if (!archivos.length) return 'Adjunta al menos una cotización en PDF.';
      let aviso = null;
      form.querySelectorAll('[data-cot]').forEach(function (b) {
        if (b.querySelector('[data-cot-pdf]').files.length) return;
        if (b.querySelector('[data-cot-prov]').value.trim() || Gastos.num(b.querySelector('[data-cot-valor]').value) > 0) {
          aviso = aviso || 'Una cotización tiene proveedor o valor pero no tiene el PDF adjunto.';
        }
      });
      return aviso;
    },
  };

  FORMS.AUTORIZAR_COTIZACION = {
    html: function (S) {
      const filas = S.cotizaciones.map(function (c) {
        return '<label class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">' +
          '<input type="radio" name="cotizacion_elegida" value="' + c.NUMERO + '" class="h-4 w-4 text-indigo-600">' +
          '<span class="flex-1"><b>Cotización ' + c.NUMERO + '</b> · ' + esc(c.PROVEEDOR || 'Sin proveedor') + ' · ' + Gastos.moneda(c.VALOR) + '</span>' +
          '<a href="' + Gastos.urlPdf(c.ARCHIVO_ID) + '" target="_blank" rel="noopener" class="text-sm font-semibold text-indigo-600 hover:underline">Ver PDF</a></label>';
      }).join('');
      return '<div class="space-y-2" id="grupoCot">' + filas + '</div>' +
        campo('Decisión', radios('decision', [['APROBAR', 'Autorizar la cotización elegida'], ['DEVOLVER', 'Devolver para corrección'], ['RECHAZAR', 'Rechazar']])) +
        areaComentario(false, 'Comentario (opcional)');
    },
    bind: function (form) {
      // Al rechazar no hace falta elegir cotización.
      const grupo = form.querySelector('#grupoCot');
      form.querySelectorAll('[name="decision"]').forEach(function (r) {
        r.addEventListener('change', function () { grupo.classList.toggle('opacity-40', form.elements.decision.value !== 'APROBAR'); });
      });
    },
    validar: function (form) {
      if (form.elements.decision.value === 'APROBAR' && !form.elements.cotizacion_elegida.value) return 'Selecciona una de las cotizaciones cargadas.';
    },
  };

  FORMS.DECISION_ANTICIPO = {
    html: function (S, paso, opc) {
      const el = S.cotizaciones.filter(function (c) { return Number(c.NUMERO) === Number(S.COTIZACION_ELEGIDA); })[0];
      const valor = el && Number(el.VALOR) > 0 ? ' · ' + Gastos.moneda(el.VALOR) : '';
      return (el ? '<div class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Cotización autorizada: <b>' + esc(el.PROVEEDOR || 'Cotización ' + el.NUMERO) + '</b>' + valor + '</div>' : '') +
        campo('¿Necesitas anticipo?', radios('requiere_anticipo', [['SI', 'Sí, necesito anticipo'], ['NO', 'Legalizar']])) +
        // Sí: solo el valor del anticipo.
        '<div id="blqAnticipo" class="hidden">' + campo('Valor del anticipo (por cotización)', dinero('valor_anticipo', '', 'required')) + '</div>' +
        tercero(S, opc) +
        // No: se registra aquí mismo el preliminar y la factura (equivale al paso «Legalización»).
        '<fieldset id="blqPreliminar" class="hidden space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">' +
          '<legend class="px-2 text-sm font-semibold text-indigo-700">Legalización: preliminar y factura</legend>' +
          '<p class="text-sm text-slate-600">Registra ahora el preliminar y la factura. La solicitud pasará a la aprobación de Gerencia administrativa y el paso «Legalización» quedará hecho.</p>' +
          (pideSoporte(S) ? preguntaSoporte(S) : '') + preliminarDatos(S, opc) + preliminarArchivos(S, true) +
        '</fieldset>';
    },
    bind: function (form, S, opc) {
      mostrarSi(form, 'requiere_anticipo', 'SI', '#blqAnticipo');
      mostrarSi(form, 'requiere_anticipo', 'NO', '#blqPreliminar');
      // Al legalizar, el centro de costo sale del reparto por centros (no del bloque del tercero).
      mostrarSi(form, 'requiere_anticipo', 'SI', '[data-cc-tercero]');
      bindFondo(form);
      bindCentros(form, opc);
      form.querySelectorAll('[name="requiere_anticipo"]').forEach(function (r) { r.addEventListener('change', function () { bindFondoRefrescar(form); }); });
    },
    validar: function (form) { return validarFondo(form) || validarCentros(form); },
    /** Advertencia previa al envío: dice a qué paso se va y cuáles se omiten. */
    confirmar: function (form, S) {
      const hay = form.elements.requiere_anticipo.value === 'SI';
      const r = siguiente(S, hay, !hay);
      const destino = r.siguiente
        ? '«' + r.siguiente.NOMBRE + '» (' + r.siguiente.RESPONSABLE + ')'
        : 'el cierre de la solicitud';
      const omit = r.omitidos.length ? '\n\nSe omitirán estos pasos: ' + r.omitidos.map(function (p) { return p.NOMBRE; }).join(', ') + '.' : '';
      if (hay) {
        return { titulo: '¿Solicitar anticipo?', texto: 'La solicitud continuará con ' + destino + '.' + omit, boton: 'Sí, solicitar anticipo' };
      }
      const hecho = r.hechos.length ? 'Con los datos del preliminar y la factura que registraste, el paso «' + r.hechos[0].NOMBRE + '» queda hecho. ' : '';
      return {
        titulo: '¿Seguro que vas a legalizar?',
        texto: 'No se solicitará anticipo. ' + hecho + 'La solicitud pasará a ' + destino + '.' + omit + '\n\nEsta decisión no se puede deshacer.',
        boton: 'Sí, legalizar',
      };
    },
  };

  /** "AAAA-MM-DD" + n días. */
  function sumarDias(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return Gastos.isoFecha(d);
  }

  /** Lugar del viaje: el destino si existe; si no, el motivo (el F-FR-023 no tiene campo de lugar). */
  function lugarViaje(S) { return S.VIATICOS_DESTINO || S.VIATICOS_MOTIVO || ''; }

  /* ============ Topes de viáticos por nivel (auxilio de alimentación y hospedaje) ============ */

  /** Días (alimentación) y noches (hotel) entre dos fechas AAAA-MM-DD. */
  function diasViaje(ini, fin) {
    if (!ini || !fin || fin < ini) return { dias: 0, noches: 0 };
    const n = Math.round((new Date(fin + 'T00:00:00') - new Date(ini + 'T00:00:00')) / 86400000);
    return { dias: n + 1, noches: n };
  }

  /** Tabla de topes del nivel, con el estilo de la tabla de la empresa. */
  function tablaTopes(t) {
    if (!t) return '';
    const fila = function (k, v) { return '<tr><td class="' + CELDA + '">' + k + '</td><td class="' + CELDA + ' text-right tabular-nums">' + Gastos.moneda(v) + '</td></tr>'; };
    return '<table class="w-full border-collapse text-xs">' +
      '<tr><td class="' + CELDA + ' bg-slate-100 text-center font-bold" colspan="2">AUXILIO DE ALIMENTACIÓN Y HOSPEDAJE ' + t.anio + ' · ' + esc(t.nivelNombre).toUpperCase() + '</td></tr>' +
      '<tr><td class="' + BARRA + '">Concepto</td><td class="' + BARRA + '">Gasto</td></tr>' +
      fila('Desayuno', t.DESAYUNO) + fila('Almuerzo', t.ALMUERZO) + fila('Cena', t.CENA) +
      '<tr><td class="' + CELDA + ' font-bold">Total por día</td><td class="' + CELDA + ' text-right font-bold tabular-nums">' + Gastos.moneda(t.DIA) + '</td></tr>' +
      fila('Tarifa única de hotel', t.HOTEL) + fila('Tarifa única de hotel con desayuno', t.HOTEL_DESAYUNO) +
      '<tr><td class="' + CELDA + ' text-[11px] text-slate-600" colspan="2"><b>Nota:</b> los hoteles se definen en coordinación con quien viaja; la empresa los gestiona y paga directamente para negociar tarifas corporativas.</td></tr>' +
      '</table>';
  }

  /**
   * Avisos de la solicitud de viáticos contra los topes del nivel (no bloquean: Gerencia decide).
   * pres = { ALIMENTACION, HOSPEDAJE } valores presupuestados.
   */
  function avisosF023(t, ini, fin, pres) {
    if (!t) return [];
    const d = diasViaje(ini, fin);
    const av = [];
    if (!d.dias) return av;
    const maxAlim = d.dias * t.DIA;
    const maxHotel = d.noches * t.HOTEL_DESAYUNO;
    if ((pres.ALIMENTACION || 0) > maxAlim) {
      av.push('Alimentación ' + Gastos.moneda(pres.ALIMENTACION) + ' supera el tope de ' + Gastos.moneda(maxAlim) + ' (' + d.dias + ' día(s) × ' + Gastos.moneda(t.DIA) + ').');
    }
    if ((pres.HOSPEDAJE || 0) > 0) {
      av.push('Hospedaje: según la política, la empresa gestiona y paga directamente los hoteles.' +
        ((pres.HOSPEDAJE || 0) > maxHotel ? ' Además supera la tarifa única: ' + Gastos.moneda(maxHotel) + ' (' + d.noches + ' noche(s) × ' + Gastos.moneda(t.HOTEL_DESAYUNO) + ').' : ''));
    }
    return av;
  }

  /** Avisos de la legalización: alimentación por día y hotel por noche sobre los topes. filas: [{fecha, v:{TIPO: valor}}]. */
  function avisosF024(t, filas) {
    if (!t) return [];
    const alimDia = {};
    const av = [];
    filas.forEach(function (f) {
      if (f.fecha && f.v.ALIMENT) alimDia[f.fecha] = (alimDia[f.fecha] || 0) + f.v.ALIMENT;
      if (f.v.HOTEL && f.v.HOTEL > t.HOTEL_DESAYUNO) {
        av.push('Hotel ' + Gastos.moneda(f.v.HOTEL) + (f.fecha ? ' el ' + Gastos.fecha(f.fecha) : '') + ' supera la tarifa única de ' + Gastos.moneda(t.HOTEL_DESAYUNO) + ' por noche (si es de varias noches, ignora este aviso).');
      }
    });
    Object.keys(alimDia).sort().forEach(function (dia) {
      if (alimDia[dia] > t.DIA) av.push('Alimentación del ' + Gastos.fecha(dia) + ': ' + Gastos.moneda(alimDia[dia]) + ' supera el tope diario de ' + Gastos.moneda(t.DIA) + '.');
    });
    return av;
  }

  function cajaAvisos(av, nivel) {
    if (!av.length) return '<div class="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-800">✓ Dentro de los topes' + (nivel ? ' de ' + esc(nivel) : '') + '.</div>';
    return '<div class="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"><b>⚠ Revisar contra los topes' + (nivel ? ' de ' + esc(nivel) : '') + ':</b><ul class="ml-4 list-disc">' +
      av.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
  }

  /* ============ Solicitud de anticipo de viáticos (F-FR-023 org. 2000 · F-FR-0137 org. 1000) ============ */

  /**
   * Cuerpo del formato de solicitud de anticipo de viáticos. ro = solo lectura (vista de Gerencia /
   * administrador); imp = versión para imprimir (sin botón de imprimir).
   */
  function f023(S, opc, ro, imp) {
    const hoy = new Date();
    // Topes: en solo lectura los del solicitante (S.topes); al diligenciar, los del usuario.
    const topes = ro ? S.topes : (S.topes || opc.topes);
    const fecha = S.FECHA_CREACION ? S.FECHA_CREACION.substr(0, 10) : Gastos.isoFecha(hoy);
    const f = fecha.split('-');
    const yo = opc.yo || {};
    // En edición: input; en solo lectura: el valor guardado.
    const val = function (name, guardado, attrs) {
      return ro ? esc(guardado || '—') : '<input name="' + name + '" value="' + esc(guardado || '') + '" class="' + CAMPO_F + '" ' + (attrs || '') + '>';
    };
    let total = 0;
    const guardados = {};
    (S.viaticos || []).forEach(function (v) { guardados[v.CONCEPTO] = v; total += Number(v.VALOR_TOTAL); });
    const filas = Object.keys(opc.conceptos).map(function (k) {
      const g = guardados[k];
      const otros = k === 'OTROS'
        ? (ro ? (g && g.DESCRIPCION ? ' (' + esc(g.DESCRIPCION) + ')' : '') : ' <input name="presupuesto_otros" maxlength="200" placeholder="¿Cuál?" value="' + esc(g && g.DESCRIPCION ? g.DESCRIPCION : '') + '" class="ml-1 inline-block w-40 rounded border border-slate-300 px-2 py-0.5 text-xs">')
        : '';
      return '<tr><td class="' + CELDA + ' w-1/2">' + esc(opc.conceptos[k]) + (k === 'OTROS' ? ' (¿cuál?)' : '') + otros + '</td>' +
        '<td class="' + CELDA + ' text-right tabular-nums">' + (ro ? (g ? Gastos.moneda(g.VALOR_TOTAL) : '') :
          '<input name="presupuesto[' + k + ']" data-money data-pres inputmode="decimal" autocomplete="off" placeholder="$ 0" value="' + (g ? Gastos.formatoNum(g.VALOR_TOTAL) : '') + '" class="' + CAMPO_F + ' text-right">') + '</td></tr>';
    }).join('');
    return (imp ? '' : '<div class="mb-2 flex justify-end"><button type="button" data-imprimir class="' + C.btn + ' ' + C.ghost + '">🖨 Imprimir formato</button></div>') +
      encabezado('Solicitud de anticipo de viáticos', codigos(S, opc).solicitud, '1', '5/09/2020', S) +
      '<table class="w-full border-collapse text-sm">' +
        '<tr><td class="' + BARRA + '" colspan="2">Fecha</td><td class="' + BARRA + '" colspan="2">Dependencia</td></tr>' +
        '<tr><td class="' + CELDA + ' text-center" colspan="2">' + f[2] + ' / ' + f[1] + ' / ' + f[0] + '</td>' +
          '<td class="' + CELDA + ' text-center font-semibold" colspan="2" data-dependencia>' + esc(S.PROCESO || '—') + '</td></tr>' +
        '<tr><td class="' + BARRA + '" colspan="4">Datos de quien solicita</td></tr>' +
        '<tr><td class="' + CELDA + '" colspan="2"><div class="text-xs font-semibold uppercase text-slate-500">Nombres y apellidos</div>' + val('tercero_nombre', S.TERCERO_NOMBRE || yo.NOMBRE, 'required maxlength="150"') + '</td>' +
          '<td class="' + CELDA + '" colspan="2"><div class="text-xs font-semibold uppercase text-slate-500">Documento identidad</div>' + val('tercero_nit', S.TERCERO_NIT || yo.IDENTIFICACION, 'required maxlength="16"') + '</td></tr>' +
        '<tr><td class="' + CELDA + '" colspan="2"><div class="text-xs font-semibold uppercase text-slate-500">Cargo</div>' + (ro ? esc(S.CARGO || '—') : val('cargo', yo.ROL || S.CARGO, 'required maxlength="80"' + (yo.ROL ? ' readonly title="Nombre de tu rol"' : ''))) + '</td>' +
          '<td class="' + CELDA + '"><div class="text-xs font-semibold uppercase text-slate-500">Tel. fijo</div>' + val('viaticos_tel_fijo', S.VIATICOS_TEL_FIJO || yo.EXT, 'maxlength="20" inputmode="numeric"') + '</td>' +
          '<td class="' + CELDA + '"><div class="text-xs font-semibold uppercase text-slate-500">Celular</div>' + val('tercero_celular', S.TERCERO_CELULAR || yo.CELULAR, 'required maxlength="15" inputmode="numeric"') + '</td></tr>' +
        '<tr><td class="' + CELDA + '" colspan="2"><div class="text-xs font-semibold uppercase text-slate-500">Centro de costos</div>' + (ro ? esc(S.CENTRO_COSTOS || '—') : selectCC('centro_costos', S.CENTRO_COSTOS, opc, 'required', CAMPO_F)) + '</td>' +
          '<td class="' + CELDA + '" colspan="2"><div class="text-xs font-semibold uppercase text-slate-500">Correo electrónico</div>' + val('tercero_email', S.TERCERO_EMAIL || yo.EMAIL, 'required type="email" maxlength="100"') + '</td></tr>' +
        '<tr><td class="' + BARRA + '" colspan="4">Motivo de la solicitud</td></tr>' +
        '<tr><td class="' + CELDA + ' text-center" colspan="4">' + (ro ? esc(S.VIATICOS_MOTIVO || '—') :
          '<textarea name="viaticos_motivo" rows="2" required maxlength="300" class="' + CAMPO_F + ' text-center">' + esc(S.VIATICOS_MOTIVO || '') + '</textarea>') + '</td></tr>' +
        '<tr><td class="' + CELDA + ' font-semibold">Fecha salida</td><td class="' + CELDA + '">' +
          (ro ? Gastos.fecha(S.VIATICOS_FECHA_INICIO) : '<input type="date" name="viaticos_fecha_inicio" required min="' + Gastos.isoFecha(hoy) + '" value="' + esc(S.VIATICOS_FECHA_INICIO || '') + '" class="' + CAMPO_F + '">') + '</td>' +
          '<td class="' + CELDA + ' font-semibold">Fecha regreso</td><td class="' + CELDA + '">' +
          (ro ? Gastos.fecha(S.VIATICOS_FECHA_FIN) : '<input type="date" name="viaticos_fecha_fin" required min="' + Gastos.isoFecha(hoy) + '" value="' + esc(S.VIATICOS_FECHA_FIN || '') + '" class="' + CAMPO_F + '">') + '</td></tr>' +
        '<tr><td class="' + BARRA + '" colspan="4">Valor presupuestado</td></tr>' +
      '</table>' +
      '<table class="w-full border-collapse text-sm">' + filas +
        '<tr><td class="' + CELDA + ' text-right font-bold">TOTAL SOLICITADO</td><td class="' + CELDA + ' text-right font-bold tabular-nums" data-total-f023>' + Gastos.moneda(total) + '</td></tr>' +
      '</table>' +      (topes ? '<div class="mt-3 grid gap-3 md:grid-cols-2"><div>' + tablaTopes(topes) + '</div><div data-avisos-topes>' +
        (ro ? cajaAvisos(avisosF023(topes, S.VIATICOS_FECHA_INICIO, S.VIATICOS_FECHA_FIN, { ALIMENTACION: guardados.ALIMENTACION ? Number(guardados.ALIMENTACION.VALOR_TOTAL) : 0, HOSPEDAJE: guardados.HOSPEDAJE ? Number(guardados.HOSPEDAJE.VALOR_TOTAL) : 0 }), topes.nivelNombre) : '') +
        '</div></div>' : '<p class="mt-2 text-xs text-slate-500">Tu rol no tiene nivel en T_ROLES_GASTOS_INFO: no se muestran topes de viáticos.</p>') +
      '<div class="mt-3 flex gap-3 border border-slate-300 bg-[#a9d18e]/40 p-3 text-xs font-semibold text-slate-800">' +
        (ro ? (Number(S.VIATICOS_ACEPTA_DESCUENTO) ? '<span>✓</span>' : '<span>✗</span>') : '<input type="checkbox" name="acepta_descuento" value="SI" required class="mt-0.5 h-4 w-4 shrink-0">') +
        '<span>En el eventual caso que llegase a finalizar mi contrato de trabajo y no haya realizado la debida legalización de viáticos en el plazo convenido de ' +
        Number(opc.diasLegalizacion || 30) + ' días posteriores de recibido el anticipo, de manera expresa, libre y voluntaria, autorizo al empleador para que retenga, deduzca y cobre de mi ' +
        'liquidación final de prestaciones sociales, salarios, comisiones e indemnizaciones los saldos que esté adeudando por este concepto; esta autorización la hago de conformidad a lo citado en los artículos 150 y 151 del Código Sustantivo del Trabajo.</span></div>' +
      // Firma del solicitante: se firma en el formato impreso, que se adjunta firmado junto con el finiquito.
      '<table class="mt-4 w-full border-collapse text-sm"><tr>' +
        '<td class="' + CELDA + ' w-1/2 align-bottom"><div class="h-16"></div><div class="border-t border-slate-600 pt-1 text-center text-xs font-bold uppercase">Firma del solicitante</div>' +
          '<div class="text-center text-xs text-slate-600">' + (ro ? esc(S.TERCERO_NOMBRE || '') + (S.TERCERO_NIT ? ' · C.C. ' + esc(S.TERCERO_NIT) : '') : 'Nombre y C.C. de quien solicita') + '</div></td>' +
        '<td class="' + CELDA + ' align-bottom text-xs text-slate-600">' + (ro && !imp ? '' : 'Fecha de firma: ____ / ____ / ________') + '</td>' +
      '</tr></table>' +
      (ro ? '' : '<p class="mt-2 text-xs text-slate-500"><b>Imprime este formato</b> (botón «Imprimir formato»), fírmalo y adjúntalo firmado junto con el finiquito: los dos son obligatorios.</p>');
  }

  /** Datos del formato de solicitud tal como están en el modal (para imprimirlo antes de enviar). */
  function datosF023(form, m, S, opc) {
    const v = function (n) { const i = m.querySelector('[name="' + n + '"]'); return i ? i.value.trim() : ''; };
    const viaticos = Object.keys(opc.conceptos).map(function (k) {
      return { CONCEPTO: k, DESCRIPCION: k === 'OTROS' ? v('presupuesto_otros') : null, VALOR_TOTAL: Gastos.num(v('presupuesto[' + k + ']')) };
    }).filter(function (x) { return x.VALOR_TOTAL > 0; });
    const proc = form.elements.proceso_id;
    const cc = m.querySelector('[name=centro_costos]');
    return Object.assign({}, S, {
      TERCERO_NOMBRE: v('tercero_nombre'), TERCERO_NIT: v('tercero_nit'), CARGO: v('cargo'), VIATICOS_TEL_FIJO: v('viaticos_tel_fijo'),
      TERCERO_CELULAR: v('tercero_celular'), TERCERO_EMAIL: v('tercero_email'), CENTRO_COSTOS: cc ? cc.value : S.CENTRO_COSTOS,
      VIATICOS_MOTIVO: v('viaticos_motivo'), VIATICOS_FECHA_INICIO: v('viaticos_fecha_inicio'), VIATICOS_FECHA_FIN: v('viaticos_fecha_fin'),
      PROCESO: proc && proc.value ? proc.options[proc.selectedIndex].text : S.PROCESO, viaticos: viaticos,
      VIATICOS_ACEPTA_DESCUENTO: m.querySelector('[name=acepta_descuento]').checked ? 1 : 0, topes: S.topes || opc.topes,
    });
  }

  function totalF023(cont) {
    let t = 0;
    cont.querySelectorAll('[data-pres]').forEach(function (i) { t += Gastos.num(i.value); });
    return t;
  }

  /* ====== Legalización de solicitud de anticipo de viáticos (F-FR-024 org. 2000 · F-FR-0138 org. 1000) ====== */

  /**
   * Agrupa las líneas guardadas (una por columna con valor) en las filas del formato:
   * filas consecutivas con la misma fecha, centro de costo, doc, detalle y soporte son una sola fila.
   */
  function filasLegalizacion(lineas) {
    const filas = [];
    (lineas || []).forEach(function (l) {
      const clave = [l.FECHA, l.CENTRO_COSTO, l.NUM_DOCUMENTO || '', l.DETALLE, l.ARCHIVO_ID || ''].join('|');
      const ult = filas[filas.length - 1];
      if (ult && ult.clave === clave && !ult.v[l.TIPO_GASTO]) { ult.v[l.TIPO_GASTO] = Number(l.VALOR); return; }
      const v = {};
      v[l.TIPO_GASTO] = Number(l.VALOR);
      filas.push({ clave: clave, fecha: l.FECHA, cc: l.CENTRO_COSTO, doc: l.NUM_DOCUMENTO, det: l.DETALLE, archivo: l.ARCHIVO_ID ? Number(l.ARCHIVO_ID) : 0, v: v });
    });
    return filas;
  }

  /** Cuerpo del formato de legalización de viáticos. ro = solo lectura. */
  function f024(S, opc, ro, imp) {
    const tipos = Object.keys(opc.tiposGasto);
    const th = function (t, cls) { return '<th class="' + CELDA + ' bg-slate-50 text-xs font-bold ' + (cls || '') + '">' + t + '</th>'; };
    let cuerpo = '';
    if (ro) {
      cuerpo = filasLegalizacion(S.legalizacion).map(function (f) {
        let tot = 0;
        return '<tr><td class="' + CELDA + ' whitespace-nowrap text-xs">' + Gastos.fecha(f.fecha) + '</td><td class="' + CELDA + ' text-xs">' + esc(f.cc) + '</td>' +
          '<td class="' + CELDA + ' text-xs">' + esc(f.doc || '') + '</td><td class="' + CELDA + ' text-xs">' + esc(f.det) + '</td>' +
          tipos.map(function (t) { tot += f.v[t] || 0; return '<td class="' + CELDA + ' whitespace-nowrap text-right text-xs tabular-nums">' + (f.v[t] ? Gastos.moneda(f.v[t]) : '') + '</td>'; }).join('') +
          '<td class="' + CELDA + ' whitespace-nowrap text-right text-xs font-semibold tabular-nums">' + Gastos.moneda(tot) + '</td>' +
          '<td class="' + CELDA + ' whitespace-nowrap text-xs">' + (f.archivo ? '<a target="_blank" rel="noopener" class="font-semibold text-indigo-600 hover:underline" href="' + Gastos.urlPdf(f.archivo) + '">Ver soporte</a>' : '—') + '</td></tr>';
      }).join('');
    }
    const fila = function (k, v, id, fuerte) {
      return '<tr><td class="' + CELDA + ' text-right text-xs font-bold uppercase ' + (fuerte ? 'bg-slate-50' : '') + '">' + k + '</td>' +
        '<td class="' + CELDA + ' w-36 text-right text-sm tabular-nums ' + (fuerte ? 'font-bold' : '') + '"' + (id ? ' ' + id : '') + '>' + v + '</td></tr>';
    };
    const info = Gastos.saldo(S.SALDO_LEGALIZACION, null, S.TIPO === 'LEG_VIATICOS');
    return (ro && !imp ? '<div class="mb-2 flex justify-end"><button type="button" data-imprimir class="' + C.btn + ' ' + C.ghost + '">🖨 Imprimir formato</button></div>' : '') +
      encabezado('Legalización de solicitud de anticipo de viáticos', codigos(S, opc).legalizacion, '1', '26/12/2018', S) +
      '<table class="mb-2 w-full border-collapse text-sm"><tr>' + dato('Nombre', S.TERCERO_NOMBRE) + dato('C.C.', S.TERCERO_NIT) + '</tr>' +
        '<tr>' + dato('Lugar', lugarViaje(S)) + dato('Fecha', S.VIATICOS_FECHA_INICIO ? 'del ' + Gastos.fecha(S.VIATICOS_FECHA_INICIO) + ' al ' + Gastos.fecha(S.VIATICOS_FECHA_FIN) : '') + '</tr></table>' +
      '<div class="overflow-x-auto"><table class="w-full min-w-[76rem] border-collapse"><thead><tr>' +
        th('Fecha', 'w-32') + th('Centro de costo', 'w-48') + th('Doc', 'w-24') + th('Ciudad y detalles') +
        tipos.map(function (t) { return th(esc(opc.tiposGasto[t]), 'w-24 text-right'); }).join('') + th('Tot diario', 'w-24 text-right') + th('Soporte', 'w-44') + (ro ? '' : th('', 'w-8')) +
      '</tr></thead><tbody' + (ro ? '' : ' id="lineasLegal"') + '>' + cuerpo + '</tbody></table></div>' +
      (ro ? '' : '<button type="button" id="addLegal" class="mt-2 ' + C.btn + ' ' + C.ghost + '">+ Agregar fila</button>') +
      ((S.topes || opc.topes) ? '<div class="mt-3" ' + (ro ? '' : 'id="avisosLegal"') + '>' +
        (ro ? cajaAvisos(avisosF024(S.topes, filasLegalizacion(S.legalizacion)), S.topes && S.topes.nivelNombre) : '') + '</div>' : '') +
      '<table class="ml-auto mt-3 border-collapse">' +
        fila('Retefuente descontada', Gastos.moneda(S.RETEFUENTE_LEGALIZACION || 0), ro ? '' : 'id="reteLegal"') +
        fila('Total cuenta de gastos', Gastos.moneda(S.VALOR_LEGALIZADO || 0), ro ? '' : 'id="totalLegal"', true) +
        fila('Suma recibida', Gastos.moneda(S.VALOR_ANTICIPO)) +
        fila('Menos valor de esta cuenta de gastos', Gastos.moneda(S.VALOR_LEGALIZADO || 0), ro ? '' : 'id="menosLegal"') +
        fila('Saldo A/F (+ DF Roma) (− empleado)', ro ? (Number(S.SALDO_LEGALIZACION) > 0 ? '+ ' : Number(S.SALDO_LEGALIZACION) < 0 ? '− ' : '') + Gastos.moneda(Math.abs(Number(S.SALDO_LEGALIZACION || 0))) : '', ro ? '' : 'id="saldoNum"', true) +
      '</table>' +
      '<div ' + (ro ? '' : 'id="saldoLegal" ') + 'class="mt-3 rounded-lg border p-3 text-sm ' + (ro ? info.cls : '') + '">' + (ro ? '<b>' + esc(info.titulo) + '</b><br>' + esc(info.detalle) : '') + '</div>' +
      '<p class="mt-2 border border-slate-300 px-2 py-1 text-xs">ORIGINAL: CONTABILIDAD. VALORES EN HOTEL Y ALIMENTACIÓN SUPERIORES A ' + Gastos.moneda(opc.retefuente.tope) +
        ' DESCONTAR EL ' + (opc.retefuente.tasa * 100).toLocaleString('es-CO') + ' % RTE.</p>' +
      '<p class="mt-1 text-xs text-slate-500">Las firmas (responsable, jefe inmediato y gerente administrativo) se registran como aprobaciones en el flujo.</p>';
  }

  /** Enlace al soporte propio de una fila del F-FR-024. */
  function verSoporteFila(id) {
    return '<a href="' + Gastos.urlPdf(id) + '" target="_blank" rel="noopener" class="font-semibold text-indigo-600 hover:underline">Ver</a>';
  }

  /*
   * Filas editables del F-FR-024: en el computador son filas de la tabla; en el celular cada fila es una
   * tarjeta (grid de 2 columnas) con la etiqueta encima de cada campo. grid-flow-row-dense acomoda los
   * campos cortos en los huecos que dejan los de ancho completo.
   */
  const FILA_M = 'mb-3 grid grid-flow-row-dense grid-cols-2 gap-2 rounded-lg border border-slate-300 bg-white p-3 md:mb-0 md:table-row md:rounded-none md:border-0 md:p-0';
  const CELDA_M = 'block md:table-cell md:border md:border-slate-300 md:px-2 md:py-1 md:align-middle';
  function etqM(t) { return '<span class="mb-0.5 block text-[11px] font-semibold uppercase text-slate-500 md:hidden">' + t + '</span>'; }

  /** Filas dinámicas de la legalización y cálculo en vivo (misma regla que el servidor). */
  function bindLegalizacion(form, S, opc, alGuardar) {
    const tbody = form.querySelector('#lineasLegal');
    const tipos = Object.keys(opc.tiposGasto);
    const rt = opc.retefuente;
    // La fecha de cada gasto es la fecha en que se consumió: no puede ser posterior a hoy.
    const max = Gastos.isoFecha(new Date());
    const min = '';
    let n = 0;
    const resumen = { total: 0, saldo: 0, filas: 0, sinSoporte: 0 };
    function recalcular() {
      let suma = 0, rete = 0, filas = 0;
      tbody.querySelectorAll('tr').forEach(function (tr) {
        let tot = 0;
        tr.querySelectorAll('[data-tipo]').forEach(function (i) {
          const v = Math.round(Gastos.num(i.value) * 100) / 100;
          if (v <= 0) return;
          tot += v;
          if (rt.tipos.indexOf(i.dataset.tipo) !== -1 && v > rt.tope) rete += Math.round(v * rt.tasa);
        });
        tr.querySelector('[data-tot]').textContent = tot ? Gastos.moneda(tot) : '';
        suma += tot;
        if (tot > 0) filas++;
      });
      const total = suma - rete;
      const saldo = (Number(S.VALOR_ANTICIPO) || 0) - total;
      const info = Gastos.saldo(saldo, null, S.TIPO === 'LEG_VIATICOS');
      form.querySelector('#reteLegal').textContent = Gastos.moneda(rete);
      form.querySelector('#totalLegal').textContent = Gastos.moneda(total);
      form.querySelector('#menosLegal').textContent = Gastos.moneda(total);
      form.querySelector('#saldoNum').textContent = (saldo > 0 ? '+ ' : saldo < 0 ? '− ' : '') + Gastos.moneda(Math.abs(saldo));
      const box = form.querySelector('#saldoLegal');
      box.className = 'mt-3 rounded-lg border p-3 text-sm ' + info.cls;
      box.innerHTML = '<b>' + esc(info.titulo) + '</b><br>' + esc(info.detalle);
      resumen.total = total; resumen.saldo = saldo; resumen.filas = filas;
      // Avisos contra los topes del nivel (alimentación por día, hotel por noche).
      const topes = S.topes || opc.topes;
      const caja = form.querySelector('#avisosLegal');
      if (caja && topes) {
        const fs = [];
        tbody.querySelectorAll('tr').forEach(function (tr) {
          const v = {};
          tr.querySelectorAll('[data-tipo]').forEach(function (i) { const x = Gastos.num(i.value); if (x > 0) v[i.dataset.tipo] = x; });
          fs.push({ fecha: tr.querySelector('input[type=date]').value, v: v });
        });
        caja.innerHTML = cajaAvisos(avisosF024(topes, fs), topes.nivelNombre);
      }
      // ¿Cuántas filas no tienen soporte propio? (el archivo general solo se exige si hay alguna).
      let sin = 0;
      tbody.querySelectorAll('tr').forEach(function (tr) {
        if (!tr.querySelector('[data-soporte-fila]').files.length && !tr.querySelector('[name$="[archivo_id]"]')) sin++;
      });
      resumen.sinSoporte = sin;
    }
    /** Agrega una fila; `f` (opcional) la prellena con una fila guardada (devolución para corrección). */
    function agregar(f) {
      f = f && f.v ? f : { v: {} };
      const i = n++;
      const tr = document.createElement('tr');
      tr.className = FILA_M;
      tr.innerHTML =
        '<td class="' + CELDA + '"><input type="date" name="legal[' + i + '][fecha]" required' + (min ? ' min="' + min + '"' : '') + ' max="' + max + '" value="' + esc(f.fecha || '') + '" class="' + CAMPO_F + ' min-w-[8.5rem]"></td>' +
        '<td class="' + CELDA + '">' + selectCC('legal[' + i + '][centro_costo]', f.cc || S.CENTRO_COSTOS || '', opc, 'required', CAMPO_F + ' min-w-[11rem]') + '</td>' +
        '<td class="' + CELDA + '"><input name="legal[' + i + '][documento]" maxlength="30" value="' + esc(f.doc || '') + '" class="' + CAMPO_F + ' min-w-[5.5rem]"></td>' +
        '<td class="' + CELDA + '"><input name="legal[' + i + '][detalle]" required maxlength="200" value="' + esc(f.det || '') + '" class="' + CAMPO_F + ' min-w-[11rem]"></td>' +
        tipos.map(function (t) {
          return '<td class="' + CELDA_M + '">' + etqM(esc(opc.tiposGasto[t])) + '<input name="legal[' + i + '][v][' + t + ']" data-money data-tipo="' + t + '" inputmode="decimal" autocomplete="off" placeholder="0" value="' + (f.v[t] ? Gastos.formatoNum(f.v[t]) : '') + '" class="' + CAMPO_F + ' text-right md:min-w-[5.5rem]"></td>';
        }).join('') +
        '<td class="' + CELDA + ' whitespace-nowrap text-right text-xs font-semibold tabular-nums" data-tot></td>' +
        // Soporte de la fila (PDF o foto). Si la fila ya tenía uno (devolución), se conserva salvo que se cambie.
        '<td class="' + CELDA_M + ' col-span-2">' + etqM('Soporte (PDF o foto)') +
          (f.archivo ? '<input type="hidden" name="legal[' + i + '][archivo_id]" value="' + f.archivo + '">' : '') +
          '<div data-archivo class="flex items-center gap-1"><label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded border border-dashed border-slate-300 px-2 py-1.5 text-xs text-slate-600 hover:border-indigo-400">' +
            '<input type="file" name="legal_soporte_' + i + '" data-soporte-fila data-tipos="imagen" data-etiqueta="Soporte de la fila" accept="' + ACEPTA.imagen + '" class="sr-only">' +
            '<span class="font-semibold text-indigo-700">📎 Adjuntar</span><span data-nombre class="truncate">' + (f.archivo ? 'Ya tiene soporte' : 'Sin soporte') + '</span></label>' + BTN_QUITAR + '</div>' +
          (f.archivo ? '<div class="mt-0.5 text-xs">' + verSoporteFila(f.archivo) + ' el actual</div>' : '') + '</td>' +
        '<td class="' + CELDA_M + ' self-center text-right md:text-center"><button type="button" class="rounded px-2 py-1 text-sm text-rose-600 hover:bg-rose-50 hover:text-rose-800" title="Quitar fila">✕<span class="md:hidden"> Quitar</span></button></td>';
      tr.querySelector('button').addEventListener('click', function () {
        if (tbody.children.length > 1) { tr.remove(); recalcular(); form.dispatchEvent(new Event('input')); }
      });
      const fi = tr.querySelector('[data-soporte-fila]');
      fi.addEventListener('change', function () {
        const nombre = fi.files.length ? fi.files[0].name : (f.archivo ? 'Ya tiene soporte' : 'Sin soporte');
        tr.querySelector('[data-nombre]').textContent = nombre;
        tr.querySelector('[data-nombre]').title = nombre;
        recalcular();
        form.dispatchEvent(new Event('input'));
      });
      tr.addEventListener('input', recalcular);
      tbody.appendChild(tr);
      initSelect2(tr);
    }
    form.querySelector('#addLegal').addEventListener('click', function () { agregar(); });
    const previas = filasLegalizacion(S.legalizacion);
    if (previas.length) previas.forEach(agregar); else agregar();
    recalcular();
    if (alGuardar) form.addEventListener('formato-guardado', function () { alGuardar(resumen); });
    return resumen;
  }

  /** Tarjeta en el formulario del paso: estado del formato + botón para abrir el modal. */
  function tarjetaFormato(id, titulo, ayuda) {
    return '<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">' +
      '<div><div class="text-sm font-semibold text-slate-800">' + titulo + '</div>' +
      '<div class="text-sm text-slate-600" data-estado-formato="' + id + '">' + ayuda + '</div></div>' +
      '<button type="button" data-abrir="' + id + '" class="' + C.btn + ' ' + C.primary + '">Diligenciar formato</button></div>';
  }

  function marcarFormato(form, id, html) {
    const e = form.querySelector('[data-estado-formato="' + id + '"]');
    if (e) e.innerHTML = html;
    const b = form.querySelector('[data-abrir="' + id + '"]');
    if (b) b.textContent = 'Editar formato';
  }

  /* ================================ formularios ================================ */

  FORMS.SOLICITAR_ANTICIPO = {
    html: function (S, paso, opc) {
      const cod = codigos(S, opc);
      const firmado = tieneArchivo(S, 'FORMATO_FIRMADO');
      const finiquito = tieneArchivo(S, 'FINIQUITO');
      const ya = ' <span class="font-normal normal-case text-slate-500">(ya adjuntaste uno; súbelo de nuevo solo si cambió)</span>';
      return '<div class="grid gap-4 sm:grid-cols-2">' + selectProceso(S, opc) +
        campo('Tipo de anticipo', '<select name="tipo_anticipo" required class="' + C.input + '">' +
          Gastos.opts([['FACTURA', 'Por factura'], ['VIATICOS', 'Por viáticos (formato ' + cod.solicitud + ')']], S.TIPO_ANTICIPO || '', 'Selecciona…') + '</select>') +
        preguntaSoporte(S) + '</div>' +
        '<div id="blqFactura" class="hidden space-y-4">' +
          campo('Descripción del gasto', '<textarea name="descripcion" rows="2" required maxlength="500" class="' + C.input + '">' + esc(S.TIPO_ANTICIPO === 'FACTURA' ? S.DESCRIPCION || '' : '') + '</textarea>') +
          campo('Valor del anticipo', dinero('valor_anticipo', S.TIPO_ANTICIPO === 'FACTURA' && S.VALOR_ANTICIPO ? Number(S.VALOR_ANTICIPO) : '', 'required')) +
          centrosCosto(S, opc, 'ANTICIPO') +
          tercero(S, opc, true) +
        '</div>' +
        '<div id="blqViaticos" class="hidden space-y-4">' + tarjetaFormato('modalF023', 'Solicitud de anticipo de viáticos (' + cod.solicitud + ')',
          (S.viaticos && S.viaticos.length) ? 'Tiene los datos que enviaste antes: ábrelo, corrige y vuelve a guardar.' : 'Sin diligenciar.') +
          '<div class="grid gap-4 sm:grid-cols-2">' +
            campo('Formato ' + cod.solicitud + ' impreso y firmado — obligatorio' + (firmado ? ya : ''), soporte('formato_firmado', !firmado, 'PDF o imagen')) +
            campo('Finiquito — obligatorio' + (finiquito ? ya : ''), soporte('finiquito', !finiquito, 'PDF o imagen')) +
          '</div>' +
          '<p class="text-xs text-slate-500">Diligencia el formato, pulsa «Imprimir formato», fírmalo y adjúntalo aquí junto con el finiquito.</p>' +
        '</div>' +
        modal('modalF023', f023(S, opc, false), false, 'max-w-5xl');
    },
    bind: function (form, S, opc) {
      bindPegar(form);
      bindCentros(form, opc);
      mostrarSi(form, 'tipo_anticipo', 'FACTURA', '#blqFactura');
      mostrarSi(form, 'tipo_anticipo', 'VIATICOS', '#blqViaticos');
      // Los campos del modal solo cuentan cuando el anticipo es por viáticos (el modal no se oculta con el bloque).
      const m = form.querySelector('#modalF023');
      const tipo = form.elements.tipo_anticipo;
      const act = function () { habilitar(m, tipo.value === 'VIATICOS'); };
      tipo.addEventListener('change', act);
      act();
      // Dependencia del formato = proceso elegido; total en vivo; regreso >= salida.
      form.elements.proceso_id.addEventListener('change', function () {
        m.querySelector('[data-dependencia]').textContent = this.options[this.selectedIndex].text;
      });
      const topes = S.topes || opc.topes;
      const actTopes = function () {
        const caja = m.querySelector('[data-avisos-topes]');
        if (!caja || !topes) return;
        const v = function (k) { const i = m.querySelector('[name="presupuesto[' + k + ']"]'); return i ? Gastos.num(i.value) : 0; };
        caja.innerHTML = cajaAvisos(avisosF023(topes, m.querySelector('[name=viaticos_fecha_inicio]').value, m.querySelector('[name=viaticos_fecha_fin]').value,
          { ALIMENTACION: v('ALIMENTACION'), HOSPEDAJE: v('HOSPEDAJE') }), topes.nivelNombre);
      };
      m.addEventListener('input', function () { m.querySelector('[data-total-f023]').textContent = Gastos.moneda(totalF023(m)); actTopes(); });
      m.addEventListener('change', actTopes);
      actTopes();
      m.querySelector('[name=viaticos_fecha_inicio]').addEventListener('change', function () {
        m.querySelector('[name=viaticos_fecha_fin]').min = this.value;
      });
      form.addEventListener('formato-guardado', function () {
        marcarFormato(form, 'modalF023', '✓ Diligenciado · total solicitado <b>' + Gastos.moneda(totalF023(m)) + '</b> · ' +
          Gastos.fecha(m.querySelector('[name=viaticos_fecha_inicio]').value) + ' a ' + Gastos.fecha(m.querySelector('[name=viaticos_fecha_fin]').value));
      });
      // Imprimir con lo que hay diligenciado en el modal (aún no se ha enviado).
      m._imprimir = function () { imprimir(f023(datosF023(form, m, S, opc), opc, true, true)); };
    },
    validar: function (form, S, opc) {
      if (form.elements.tipo_anticipo.value === 'FACTURA') return validarCentros(form);
      if (form.elements.tipo_anticipo.value !== 'VIATICOS') return;
      const F = codigos(S, opc).solicitud;
      const m = form.querySelector('#modalF023');
      const ini = m.querySelector('[name=viaticos_fecha_inicio]').value, fin = m.querySelector('[name=viaticos_fecha_fin]').value;
      if (ini && fin && fin < ini) return F + ': la fecha de regreso no puede ser anterior a la de salida.';
      if (totalF023(m) <= 0) return F + ': indica al menos un valor presupuestado.';
      if (Gastos.num(m.querySelector('[name="presupuesto[OTROS]"]').value) > 0 && !m.querySelector('[name=presupuesto_otros]').value.trim()) return F + ': indica cuál es el concepto «Otros».';
    },
  };

  /**
   * Legalización de viáticos SIN anticipo (solicitud de tipo LEG_VIATICOS): no hubo un paso previo, así que aquí se piden
   * el departamento, los datos de quien viajó (prellenados con los del usuario) y el motivo y las fechas del viaje.
   */
  function datosViaje(S, opc) {
    const yo = opc.yo || {};
    const hoy = Gastos.isoFecha(new Date());
    return '<fieldset class="space-y-3 rounded-xl border border-slate-200 p-4">' +
      '<legend class="px-2 text-sm font-semibold text-slate-700">Quién viajó y datos del viaje</legend>' +
      '<div class="grid gap-3 sm:grid-cols-2">' +
        (S.PROCESO_ID ? '' : selectProceso(S, opc)) +
        campo('Nombres y apellidos', input('tercero_nombre', S.TERCERO_NOMBRE || yo.NOMBRE, 'required maxlength="150"')) +
        campo('Documento de identidad (C.C.)', input('tercero_nit', S.TERCERO_NIT || yo.IDENTIFICACION, 'required maxlength="16"')) +
        campo('Celular', input('tercero_celular', S.TERCERO_CELULAR || yo.CELULAR, 'required inputmode="numeric" maxlength="15"')) +
        campo('Correo electrónico', input('tercero_email', S.TERCERO_EMAIL || yo.EMAIL, 'required type="email" maxlength="100"')) +
      '</div>' +
      campo('Motivo y lugar del viaje', '<textarea name="viaticos_motivo" rows="2" required maxlength="300" class="' + C.input + '">' + esc(S.VIATICOS_MOTIVO || '') + '</textarea>') +
      '<div class="grid gap-3 sm:grid-cols-2">' +
        campo('Fecha de salida', input('viaticos_fecha_inicio', S.VIATICOS_FECHA_INICIO, 'type="date" required max="' + hoy + '"')) +
        campo('Fecha de regreso', input('viaticos_fecha_fin', S.VIATICOS_FECHA_FIN, 'type="date" required')) +
      '</div></fieldset>';
  }

  FORMS.MONTAR_PRELIMINAR = {
    html: function (S, paso, opc) {
      const aviso = Number(S.REQUIERE_ANTICIPO) && S.VALOR_ANTICIPO ? '<div class="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800">Anticipo aprobado: <b>' + Gastos.moneda(S.VALOR_ANTICIPO) + '</b></div>' : '';
      // Anticipo por viáticos: en lugar de la factura se diligencia la legalización (F-FR-024).
      if (S.TIPO_ANTICIPO === 'VIATICOS') {
        let plazo = '';
        const dias = Number(opc.diasLegalizacion || 30);
        if (S.VIATICOS_FECHA_FIN) {
          const trans = Math.floor((new Date() - new Date(S.VIATICOS_FECHA_FIN + 'T00:00:00')) / 86400000);
          plazo = trans > dias
            ? '<div class="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">⚠ Han pasado <b>' + trans + ' días</b> desde el regreso: el plazo para legalizar es de ' + dias + ' días.</div>'
            : '<div class="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Plazo para legalizar: ' + dias + ' días después del viaje' + (trans >= 0 ? ' (van ' + trans + ').' : '.') + '</div>';
        }
        // Sin anticipo no hubo solicitud previa: el encabezado del formato lleva los datos de quien legaliza.
        const sinAnt = S.TIPO === 'LEG_VIATICOS';
        const yo = opc.yo || {};
        const Sf = sinAnt ? Object.assign({}, S, { TERCERO_NOMBRE: S.TERCERO_NOMBRE || yo.NOMBRE, TERCERO_NIT: S.TERCERO_NIT || yo.IDENTIFICACION }) : S;
        return aviso + plazo + (sinAnt ? datosViaje(S, opc) : '') + (pideSoporte(S) ? preguntaSoporte(S) : '') +
          tarjetaFormato('modalF024', 'Legalización de solicitud de anticipo de viáticos (' + codigos(S, opc).legalizacion + ')',
            (S.legalizacion && S.legalizacion.length) ? 'Tiene ' + filasLegalizacion(S.legalizacion).length + ' gasto(s) guardado(s): ábrelo para seguir agregando.' : 'Sin diligenciar.') +
          // Durante el viaje: ir agregando gastos y guardarlos sin enviar. «Enviar» lo pasa a Gerencia administrativa.
          '<div class="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">' + botonAvance() +
            '<span class="min-w-0 flex-1">Mientras viajas, ve agregando tus gastos (con la foto o PDF de cada uno) y pulsa <b>Guardar avance</b>: la solicitud no cambia de estado. ' +
            'Cuando regreses, revisa y pulsa <b>Enviar</b> para pasarla a Gerencia administrativa.</span></div>' +
          '<div data-soportes-gen>' + campo('<span data-soportes-etq>Soportes de la legalización (un solo PDF o imagen con todas las facturas)</span>', archivo('soportes_legalizacion', true, 'imagen', 'Soportes de la legalización')) +
            '<p class="mt-1 text-xs text-slate-500">Si adjuntas el soporte de cada fila en el formato, este archivo general es opcional.</p></div>' +
          // Solo aparece cuando el saldo es a favor de la empresa (el empleado debe transferir la diferencia).
          '<div data-reintegro class="hidden rounded-xl border border-amber-300 bg-amber-50 p-4">' +
            campo('Comprobante de la transferencia a la empresa (obligatorio: hay saldo a favor de la empresa)', soporte('comprobante_reintegro', true, 'PDF o imagen')) + '</div>' +
          modal('modalF024', f024(Sf, opc, false), false, 'max-w-[96rem]', botonAvance('mr-auto'), 'Validar y cerrar');
      }
      return aviso + (pideSoporte(S) ? preguntaSoporte(S) : '') + preliminarDatos(S, opc) + tercero(S, opc, true) + preliminarArchivos(S);
    },
    bind: function (form, S, opc) {
      if (S.TIPO_ANTICIPO === 'VIATICOS') {
        const rein = form.querySelector('[data-reintegro]');
        bindPegar(form);
        const res = bindLegalizacion(form, S, opc, function (r) {
          const info = Gastos.saldo(r.saldo, null, S.TIPO === 'LEG_VIATICOS');
          marcarFormato(form, 'modalF024', '✓ Diligenciado · ' + r.filas + ' fila(s) · total cuenta de gastos <b>' + Gastos.moneda(r.total) + '</b> · ' + esc(info.titulo));
        });
        // Saldo a favor de la empresa (+): se pide el comprobante de la transferencia; se actualiza al editar el formato.
        // El archivo general de soportes solo es obligatorio si alguna fila no tiene su propio soporte.
        // Sin anticipo: el encabezado del formato (nombre, C.C., lugar y fechas) toma lo que se escribe en el formulario.
        if (S.TIPO === 'LEG_VIATICOS') {
          const m = form.querySelector('#modalF024');
          const v = function (n) { const i = form.elements[n]; return i ? i.value.trim() : ''; };
          const pon = function (k, t) { const e = m.querySelector('[data-dato="' + k + '"]'); if (e) e.textContent = t || '—'; };
          const encabezado = function () {
            pon('Nombre', v('tercero_nombre')); pon('C.C.', v('tercero_nit')); pon('Lugar', v('viaticos_motivo'));
            pon('Fecha', v('viaticos_fecha_inicio') && v('viaticos_fecha_fin') ? 'del ' + Gastos.fecha(v('viaticos_fecha_inicio')) + ' al ' + Gastos.fecha(v('viaticos_fecha_fin')) : '');
          };
          form.addEventListener('input', encabezado);
          form.addEventListener('click', function (e) { if (e.target.closest('[data-abrir="modalF024"]')) encabezado(); });
          encabezado();
        }
        const gen = form.querySelector('[name=soportes_legalizacion]');
        const sync = function () {
          rein.classList.toggle('hidden', !(res.saldo > 0));
          habilitar(rein, res.saldo > 0);
          gen.required = res.sinSoporte > 0;
          form.querySelector('[data-soportes-etq]').textContent = 'Soportes de la legalización (un solo PDF o imagen con todas las facturas)' +
            (res.sinSoporte > 0 ? ' — obligatorio: ' + res.sinSoporte + ' fila(s) sin soporte propio' : ' — opcional: todas las filas tienen soporte');
        };
        form.addEventListener('input', sync);
        sync();
      } else {
        bindFondo(form);
        bindCentros(form, opc);
      }
    },
    validar: function (form, S, opc) {
      if (S.TIPO_ANTICIPO !== 'VIATICOS') return validarFondo(form) || validarCentros(form);
      const F = codigos(S, opc).legalizacion;
      if (S.TIPO === 'LEG_VIATICOS') {
        const ini = form.elements.viaticos_fecha_inicio.value, fin = form.elements.viaticos_fecha_fin.value;
        if (ini && fin && fin < ini) return F + ': la fecha de regreso no puede ser anterior a la de salida.';
      }
      // Cada fila debe tener al menos un valor en alguna columna.
      let vacia = false;
      form.querySelectorAll('#lineasLegal tr').forEach(function (tr) {
        let t = 0;
        tr.querySelectorAll('[data-tipo]').forEach(function (i) { t += Gastos.num(i.value); });
        if (t <= 0) vacia = true;
      });
      if (vacia) return F + ': cada fila debe tener un valor en alguna columna (Transp, Bus/taxis, Hotel…).';
    },
  };

  /** Formatos en solo lectura (vista de Gerencia administrativa / administradores). */
  function verFormato(cual, S, opc) {
    const id = 'ver' + cual;
    let m = document.getElementById(id);
    if (!m) {
      const div = document.createElement('div');
      div.innerHTML = modal(id, cual === 'F023' ? f023(S, opc, true) : f024(S, opc, true), true, cual === 'F023' ? 'max-w-5xl' : 'max-w-[96rem]');
      m = div.firstChild;
      document.body.appendChild(m);
      m._imprimir = cual === 'F023' ? function () { imprimir(f023(S, opc, true, true)); } : function () { imprimir(f024(S, opc, true, true), true); };
    }
    abrirModal(m);
  }

  /**
   * Contabilidad y Tesorería también pueden devolver: en vez de completar su paso, la solicitud vuelve directo al
   * solicitante, que debe montar todo de nuevo para que Gerencia administrativa la apruebe otra vez.
   * `campos` = lo que se llena al completar el paso (se deshabilita si se elige devolver).
   */
  function conDevolucion(campos) {
    return campo('Decisión', radios('decision', [['COMPLETAR', 'Completar este paso'], ['DEVOLVER', 'Devolver al solicitante']], 'COMPLETAR')) +
      '<div data-completar class="space-y-4">' + campos + '</div>' +
      '<p data-aviso-devolver class="hidden rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">La solicitud vuelve <b>directo al solicitante</b>: ' +
      'tendrá que montar todo de nuevo y Gerencia administrativa deberá aprobarla otra vez. Explica en el comentario qué debe corregir.</p>';
  }

  function bindDevolucion(form) {
    mostrarSi(form, 'decision', 'COMPLETAR', '[data-completar]');
    const aviso = form.querySelector('[data-aviso-devolver]');
    form.querySelectorAll('[name="decision"]').forEach(function (r) {
      r.addEventListener('change', function () {
        const dev = form.elements.decision.value === 'DEVOLVER';
        aviso.classList.toggle('hidden', !dev);
        if (form.elements.comentario) form.elements.comentario.required = dev;
      });
    });
  }

  function devuelve(form) { return !!form.elements.decision && form.elements.decision.value === 'DEVOLVER'; }

  FORMS.APROBAR = {
    html: function (S, paso) {
      let resumen = '';
      if (S.VALOR_LEGALIZADO !== null && S.VALOR_LEGALIZADO !== undefined) {
        const info = Gastos.saldo(S.SALDO_LEGALIZACION, null, S.TIPO === 'LEG_VIATICOS');
        resumen = '<div class="rounded-lg border p-3 text-sm ' + info.cls + '">Anticipo ' + Gastos.moneda(S.VALOR_ANTICIPO) + ' · legalizado ' +
          Gastos.moneda(S.VALOR_LEGALIZADO) + '<br><b>' + esc(info.titulo) + '</b></div>';
      }
      return resumen + campo('Decisión', radios('decision', [['APROBAR', 'Aprobar'], ['DEVOLVER', 'Devolver para corrección'], ['RECHAZAR', 'Rechazar']])) +
        '<p class="text-xs text-slate-500">«Devolver para corrección» regresa la solicitud al solicitante con tu comentario para que cambie lo necesario (por ejemplo, un valor) y la vuelva a enviar.</p>' +
        areaComentario(false, 'Comentario (opcional)');
    },
  };

  /** Aprobación del jefe directo del solicitante (solo viáticos): antes de Gerencia administrativa. */
  FORMS.APROBAR_JEFE = {
    html: function (S, paso, opc) {
      return '<div class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">Apruebas como <b>jefe directo</b> de ' + esc(S.SOLICITANTE || 'el solicitante') +
        '. Cuando apruebes, la solicitud pasa a Gerencia administrativa.</div>' + FORMS.APROBAR.html(S, paso, opc);
    },
  };

  FORMS.CONTABILIZAR = {
    html: function (S) {
      const dif = (Number(S.VALOR_ANTICIPO) || 0) - (Number(S.VALOR_TOTAL) || 0);
      const info = Number(S.REQUIERE_ANTICIPO) && S.VALOR_ANTICIPO && S.VALOR_TOTAL
        ? '<div class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Consolidación: anticipo ' + Gastos.moneda(S.VALOR_ANTICIPO) +
          ' vs factura ' + Gastos.moneda(S.VALOR_TOTAL) + ' → diferencia <b>' + Gastos.moneda(Math.abs(dif)) + '</b> ' +
          (dif > 0 ? '(a favor de la empresa)' : dif < 0 ? '(a favor del tercero)' : '(cuadrado)') + '</div>' : '';
      const adjunto = campo('Soporte (opcional): adjunta un archivo o pega un pantallazo', soporte('soporte', false));
      const coment = areaComentario(false, 'Comentario (opcional; obligatorio si devuelves)');
      // Si la solicitud ya tiene número de contabilización (p. ej. el del anticipo), este paso es la COMPENSACIÓN:
      // el número de compensación se digita (no se trae por defecto).
      if (S.NUM_CONTABILIZACION) {
        return conDevolucion(info + '<div class="grid gap-4 sm:grid-cols-2">' +
          campo('Número de contabilización', '<input value="' + esc(S.NUM_CONTABILIZACION) + '" readonly class="' + C.input + ' bg-slate-50">') +
          campo('Número de compensación (opcional)', input('num_compensacion', '', 'maxlength="30"')) + '</div>' + adjunto) + coment;
      }
      return conDevolucion(info + '<div class="grid gap-4 sm:grid-cols-2">' +
        campo('Número de contabilización (solo números, máx. 10 dígitos)', input('num_contabilizacion', '', 'required inputmode="numeric" maxlength="10" pattern="[0-9]{1,10}" title="Solo números, máximo 10 dígitos"')) +
        campo('Causación de compensación (si aplica)', input('num_compensacion', '', 'maxlength="30"')) + '</div>' + adjunto) + coment;
    },
    bind: function (form) { bindPegar(form); bindDevolucion(form); },
    validar: function (form) {
      if (devuelve(form)) return;
      const n = form.elements.num_contabilizacion;
      if (n && !RE_CONTAB.test(n.value.trim())) return 'El número de contabilización debe ser solo números y tener máximo 10 dígitos.';
    },
  };

  /** «Roma» / «Fondo N.º 123» / «Tarjeta ****1234 · titular · banco». */
  function fondoTexto(S, opc) {
    const n = Object.assign({}, (opc && opc.fondos) || {}, S.fondos || {})[S.FONDO] || S.FONDO;
    if (S.FONDO === 'TARJETA') {
      return n + (S.TARJETA_ULTIMOS4 ? ' ****' + S.TARJETA_ULTIMOS4 : '') + (S.TARJETA_TITULAR ? ' · titular ' + S.TARJETA_TITULAR : '') + (S.TARJETA_BANCO ? ' · ' + S.TARJETA_BANCO : '');
    }
    return n + (S.FONDO_NUMERO ? ' N.º ' + S.FONDO_NUMERO : '');
  }

  FORMS.PAGAR = {
    html: function (S, paso, opc) {
      const hoy = Gastos.isoFecha(new Date());
      const fondo = S.FONDO && listaFondos(S, opc)[S.FONDO]
        ? '<div class="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">El pago sale de: <b>' + esc(fondoTexto(S, opc)) + '</b>.</div>' : '';
      // El soporte de pago solo se sube si el solicitante indicó que lo requiere.
      const req = valorSoporte(S);
      const adjunto = req === 'SI'
        ? campo('Soporte de pago — obligatorio (el solicitante lo pidió): adjunta un archivo (PDF o imagen) o pega un pantallazo', soporte('comprobante', true))
        : req === 'NO'
          ? '<div class="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">El solicitante indicó que <b>no requiere soporte de pago</b>: no hay que subirlo.</div>'
          : campo('Soporte de pago (opcional): adjunta un archivo (PDF o imagen) o pega un pantallazo', soporte('comprobante', false));
      return conDevolucion(fondo + '<div class="grid gap-4 sm:grid-cols-2">' +
        campo('Número de comprobante ZP', input('num_comprobante_zp', '', 'required maxlength="30"')) +
        campo('Fecha de pago', input('fecha_pago', hoy, 'type="date" required')) + '</div>' + adjunto) +
        areaComentario(false, 'Comentario (opcional; obligatorio si devuelves)');
    },
    bind: function (form) { bindPegar(form); bindDevolucion(form); },
  };

  /** Tesorería evidencia la devolución al empleado del saldo a su favor (legalización de viáticos). */
  FORMS.PAGAR_SALDO = {
    html: function (S) {
      const saldo = Math.abs(Number(S.SALDO_LEGALIZACION || 0));
      return conDevolucion('<div class="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">Saldo a favor del empleado: <b>' + Gastos.moneda(saldo) + '</b>' +
          (S.TERCERO_NOMBRE ? ' · ' + esc(S.TERCERO_NOMBRE) + (S.TERCERO_NIT ? ' (C.C. ' + esc(S.TERCERO_NIT) + ')' : '') : '') +
          (S.NUM_COMPENSACION ? '<br>Compensación de Contabilidad N.º ' + esc(S.NUM_COMPENSACION) : '') + '</div>' +
        '<div class="grid gap-4 sm:grid-cols-2">' +
          campo('Número del comprobante de la devolución', input('num_comprobante_saldo', S.NUM_COMPROBANTE_SALDO, 'required maxlength="30"')) +
          campo('Fecha de la devolución', input('fecha_pago_saldo', S.FECHA_PAGO_SALDO || Gastos.isoFecha(new Date()), 'type="date" required')) + '</div>' +
        campo('Soporte de la transferencia al empleado — obligatorio: adjunta un archivo (PDF o imagen) o pega un pantallazo', soporte('soporte_saldo', true))) +
        areaComentario(false, 'Comentario (opcional; obligatorio si devuelves)');
    },
    bind: function (form) { bindPegar(form); bindDevolucion(form); },
  };

  /** Convierte en select2 los selects de centro de costos que aún no lo sean. */
  function activarSelect2(root) {
    if (!window.jQuery || !jQuery.fn.select2) return;
    jQuery(root).find('select[name="centro_costos"], select[name$="[centro_costo]"]').each(function () {
      if (!jQuery(this).hasClass('select2-hidden-accessible')) jQuery(this).select2({ width: '100%', placeholder: 'Selecciona…' });
    });
  }

  /** Comportamientos comunes a todos los formularios que llevan bloque de tercero. */
  function enlazar(form, accion, S, opc) {
    bindTercero(form);
    const f = FORMS[accion];
    if (f && f.bind) f.bind(form, S, opc);
    initSelect2(form);
  }

  return { FORMS: FORMS, enlazar: enlazar, siguiente: siguiente, abrirModal: abrirModal, verFormato: verFormato,
    avisosF023: avisosF023, avisosF024: avisosF024, cajaAvisos: cajaAvisos, filasLegalizacion: filasLegalizacion,
    codigos: codigos, fondoTexto: fondoTexto, RE_CONTAB: RE_CONTAB, senalarInvalido: senalarInvalido };
})();

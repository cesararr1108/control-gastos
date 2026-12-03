<?php
/**
 * Solicitudes de gasto: creación (con copia de los pasos del flujo), consulta y listados.
 * La lógica de avance entre pasos vive en GasMotor.
 */
class GasSolicitudModel
{
    /** Columnas de la solicitud; las fechas salen como texto AAAA-MM-DD [HH:MM:SS]. */
    const COLS = "s.ID, s.CODIGO, s.TIPO, s.FLUJO_ID, s.USUARIO_ID, s.ORGANIZACION_VENTA, s.OFICINA_VENTAS, s.ID_DPTO,
        s.ESTADO, s.PASO_ACTUAL, s.MOTIVO_CIERRE, s.PROCESO_ID, s.PROCESO, s.DESCRIPCION, s.REQUIERE_SOPORTE_PAGO,
        s.COTIZACION_ELEGIDA, s.REQUIERE_ANTICIPO, s.TIPO_ANTICIPO, s.VALOR_ANTICIPO, s.VALOR_TOTAL,
        s.TERCERO_NIT, s.TERCERO_NOMBRE, s.TERCERO_CELULAR, s.TERCERO_EMAIL, s.CARGO, s.CENTRO_COSTOS,
        s.VIATICOS_DESTINO, CONVERT(varchar(10), s.VIATICOS_FECHA_INICIO, 120) AS VIATICOS_FECHA_INICIO,
        CONVERT(varchar(10), s.VIATICOS_FECHA_FIN, 120) AS VIATICOS_FECHA_FIN, s.VIATICOS_MOTIVO,
        s.VIATICOS_TEL_FIJO, s.VIATICOS_RUTA_SALIDA, s.VIATICOS_TIPO_SALIDA, s.VIATICOS_RUTA_REGRESO, s.VIATICOS_TIPO_REGRESO, s.VIATICOS_ACEPTA_DESCUENTO,
        s.NUM_PRELIMINAR, CONVERT(varchar(10), s.FECHA_FACTURA, 120) AS FECHA_FACTURA, s.PAGO_FONDO, s.FONDO, s.FONDO_NUMERO, s.VALOR_LEGALIZADO, s.RETEFUENTE_LEGALIZACION, s.SALDO_LEGALIZACION, s.NUM_CONTABILIZACION, s.NUM_COMPENSACION, s.NUM_COMPROBANTE_ZP,
        CONVERT(varchar(10), s.FECHA_PAGO, 120) AS FECHA_PAGO,
        s.TARJETA_ULTIMOS4, s.TARJETA_TITULAR, s.TARJETA_BANCO,
        s.NUM_COMPROBANTE_SALDO, CONVERT(varchar(10), s.FECHA_PAGO_SALDO, 120) AS FECHA_PAGO_SALDO,
        CONVERT(varchar(19), s.FECHA_CREACION, 120) AS FECHA_CREACION,
        CONVERT(varchar(19), s.FECHA_MODIFICACION, 120) AS FECHA_MODIFICACION,
        CONVERT(varchar(19), s.FECHA_FIN, 120) AS FECHA_FIN";

    /** Campos bit que deben llegar al navegador como 0/1/null (no como "0" texto). */
    private static $BITS = array('REQUIERE_SOPORTE_PAGO', 'REQUIERE_ANTICIPO', 'VIATICOS_ACEPTA_DESCUENTO', 'PAGO_FONDO');

    /* ------------------------------------------------------------------ crear */

    /** Flujos entre los que puede elegir el usuario para un tipo (según su organización). */
    public static function variantes($tipo, $u)
    {
        if (!isset(GasCatalogo::tipos()[$tipo])) {
            throw new GasError('Tipo de solicitud inválido.');
        }
        return GasFlujoModel::disponibles($tipo, $u['org']);
    }

    /**
     * Crea un BORRADOR del tipo indicado con el flujo elegido (o el único disponible para la organización
     * del usuario) y deja el primer paso listo para llenar. Devuelve el ID.
     * El borrador no tiene código, no notifica a nadie y solo lo ve su dueño: la solicitud «nace» cuando el
     * solicitante completa el primer paso y la envía (GasMotor::ejecutar → enviar). Si lo abandona o lo
     * descarta no queda ninguna solicitud cancelada.
     */
    public static function crear($tipo, $u, $flujoId = null, $oficina = null)
    {
        $tipos = GasCatalogo::tipos();
        if (!isset($tipos[$tipo])) {
            throw new GasError('Tipo de solicitud inválido.');
        }
        // Toda solicitud lleva la oficina que el solicitante elige (de su organización).
        $oficina = GasListasModel::oficinaValida($oficina, $u);
        $flujo = GasFlujoModel::resolver($tipo, $u['org'], $flujoId);
        if (!$flujo) {
            throw new GasError('No hay un flujo activo de ' . $tipos[$tipo]['nombre'] . ' para tu organización. Pide al administrador que lo configure.');
        }
        foreach ($flujo['pasos'] as $p) {
            if (($p['RESPONSABLE_TIPO'] === 'ROL' && !$p['ROL_ID']) || ($p['RESPONSABLE_TIPO'] === 'USUARIO' && !$p['USUARIO_ID'])) {
                throw new GasError('El flujo tiene pasos sin responsable («' . $p['NOMBRE'] . '»). Pide al administrador que lo complete.');
            }
        }

        GasDb::begin();
        try {
            // FACTURA y LEG_VIATICOS nunca tienen anticipo (LEG_VIATICOS se legaliza con el formato de viáticos y
            // anticipo en cero); ANTICIPO siempre; COTIZACION se decide en el flujo.
            $viat   = $tipo === GasCatalogo::TIPO_LEG_VIATICOS;
            $reqAnt = ($tipo === GasCatalogo::TIPO_FACTURA || $viat) ? '0' : ($tipo === GasCatalogo::TIPO_ANTICIPO ? '1' : 'NULL');
            $id = GasDb::insert(
                'INSERT INTO T_GAS_SOLICITUDES (ESTADO, TIPO, FLUJO_ID, USUARIO_ID, ORGANIZACION_VENTA, OFICINA_VENTAS, ID_DPTO, REQUIERE_ANTICIPO, TIPO_ANTICIPO, VALOR_ANTICIPO) VALUES (\'BORRADOR\', '
                . GasDb::str($tipo) . ', ' . (int) $flujo['ID'] . ', ' . (int) $u['id'] . ', ' . GasDb::str($u['org']) . ', '
                . GasDb::str($oficina) . ', ' . GasDb::int($u['dpto']) . ', ' . $reqAnt . ', ' . ($viat ? "'VIATICOS', 0" : 'NULL, NULL') . ')'
            );
            // Copia de los pasos: la solicitud queda inmune a cambios posteriores del flujo.
            foreach ($flujo['pasos'] as $p) {
                GasDb::query(
                    'INSERT INTO T_GAS_SOLICITUD_PASOS (SOLICITUD_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION) VALUES ('
                    . $id . ', ' . (int) $p['ORDEN'] . ', ' . GasDb::str($p['ACCION']) . ', ' . GasDb::str($p['NOMBRE']) . ', '
                    . GasDb::str($p['RESPONSABLE_TIPO']) . ', ' . GasDb::int($p['ROL_ID']) . ', ' . GasDb::int($p['USUARIO_ID']) . ', '
                    . GasDb::str($p['CONDICION']) . ')'
                );
            }
            GasMotor::activarSiguiente($id, 0);
            GasDb::commit();
        } catch (Exception $e) {
            GasDb::rollback();
            throw $e;
        }
        return $id;
    }

    /* --------------------------------------------------------------- consultar */

    /** Fila de la solicitud (sin detalle) o null. */
    public static function fila($id, $bloquear = false)
    {
        $row = GasDb::row('SELECT ' . self::COLS . ' FROM T_GAS_SOLICITUDES s ' . ($bloquear ? 'WITH (UPDLOCK, ROWLOCK)' : '')
            . ' WHERE s.ID = ' . GasDb::int($id));
        return $row ? self::normalizar($row) : null;
    }

    /** Solicitud completa con pasos, archivos, cotizaciones y viáticos. */
    public static function obtener($id)
    {
        $s = self::fila($id);
        if (!$s) {
            return null;
        }
        $sid = (int) $s['ID'];

        $sol = GasDb::row("SELECT LTRIM(RTRIM(NOMBRES)) + ' ' + LTRIM(RTRIM(APELLIDOS)) AS N, EMAIL FROM T_USUARIOS WHERE ID = " . (int) $s['USUARIO_ID']);
        $s['SOLICITANTE']       = $sol ? $sol['N'] : '';
        $s['SOLICITANTE_EMAIL'] = $sol ? $sol['EMAIL'] : '';

        $fn = GasDb::scalar('SELECT NOMBRE FROM T_GAS_FLUJOS WHERE ID = ' . GasDb::int($s['FLUJO_ID']));
        $s['FLUJO_NOMBRE'] = $fn ? $fn : '';

        $ofi = GasDb::scalar('SELECT TOP 1 DESCRIPCION FROM T_OFICINAS_VENTAS WHERE OFICINA_VENTAS = ' . GasDb::str($s['OFICINA_VENTAS']));
        $s['OFICINA_NOMBRE'] = $ofi ? $ofi : '';

        $s['pasos'] = GasDb::all(
            "SELECT p.ID, p.ORDEN, p.ACCION, p.NOMBRE, p.RESPONSABLE_TIPO, p.ROL_ID, p.USUARIO_ID, p.CONDICION, p.ESTADO,
                    p.EJECUTADO_POR, p.DECISION, p.COMENTARIO,
                    CONVERT(varchar(19), p.FECHA_INICIO, 120) AS FECHA_INICIO, CONVERT(varchar(19), p.FECHA_FIN, 120) AS FECHA_FIN,
                    r.TITULO AS ROL_NOMBRE,
                    LTRIM(RTRIM(ur.NOMBRES)) + ' ' + LTRIM(RTRIM(ur.APELLIDOS)) AS USUARIO_NOMBRE,
                    LTRIM(RTRIM(ue.NOMBRES)) + ' ' + LTRIM(RTRIM(ue.APELLIDOS)) AS EJECUTOR_NOMBRE
               FROM T_GAS_SOLICITUD_PASOS p
               LEFT JOIN T_ROLES r ON r.ID = p.ROL_ID
               LEFT JOIN T_USUARIOS ur ON ur.ID = p.USUARIO_ID
               LEFT JOIN T_USUARIOS ue ON ue.ID = p.EJECUTADO_POR
              WHERE p.SOLICITUD_ID = " . $sid . ' ORDER BY p.ORDEN'
        );
        foreach ($s['pasos'] as $i => $p) {
            $s['pasos'][$i]['RESPONSABLE'] = self::etiquetaResponsable($p, $s);
        }

        $s['archivos'] = GasDb::all(
            "SELECT a.ID, a.PASO_ORDEN, a.CATEGORIA, a.NOMBRE_ORIGINAL, a.DESCRIPCION, a.TAMANO, CONVERT(varchar(19), a.FECHA, 120) AS FECHA
               FROM T_GAS_ARCHIVOS a WHERE a.SOLICITUD_ID = " . $sid . ' ORDER BY a.ID'
        );
        $s['cotizaciones'] = GasDb::all(
            'SELECT NUMERO, PROVEEDOR, VALOR, ARCHIVO_ID FROM T_GAS_COTIZACIONES WHERE SOLICITUD_ID = ' . $sid . ' ORDER BY NUMERO'
        );
        // Topes de viáticos del nivel del SOLICITANTE (para que Gerencia compare lo pedido).
        $s['topes'] = null;
        if (isset($s['TIPO_ANTICIPO']) && $s['TIPO_ANTICIPO'] === 'VIATICOS') {
            $rolSol = GasDb::scalar('SELECT ROLES_ID FROM T_USUARIOS WHERE ID = ' . (int) $s['USUARIO_ID']);
            $s['topes'] = $rolSol !== null ? GasListasModel::topesViaticos($rolSol) : null;
        }
        $s['eventos'] = GasDb::all(
            "SELECT e.TIPO, e.PASO_ORDEN, e.PASO_NOMBRE, e.DESTINO_ORDEN, e.DESTINO_NOMBRE, e.COMENTARIO,
                    CONVERT(varchar(19), e.FECHA, 120) AS FECHA,
                    LTRIM(RTRIM(u.NOMBRES)) + ' ' + LTRIM(RTRIM(u.APELLIDOS)) AS USUARIO
               FROM T_GAS_SOLICITUD_EVENTOS e LEFT JOIN T_USUARIOS u ON u.ID = e.USUARIO_ID
              WHERE e.SOLICITUD_ID = " . $sid . ' ORDER BY e.ID DESC'
        );
        $s['legalizacion'] = GasDb::all(
            'SELECT CONVERT(varchar(10), FECHA, 120) AS FECHA, CENTRO_COSTO, NUM_DOCUMENTO, DETALLE, TIPO_GASTO, VALOR, RETEFUENTE, ARCHIVO_ID
               FROM T_GAS_LEGALIZACION_DETALLE WHERE SOLICITUD_ID = ' . $sid . ' ORDER BY FECHA, ID'
        );
        $s['viaticos'] = GasDb::all(
            'SELECT CONCEPTO, DESCRIPCION, CANTIDAD, VALOR_UNITARIO, VALOR_TOTAL FROM T_GAS_VIATICOS_DETALLE WHERE SOLICITUD_ID = ' . $sid . ' ORDER BY ID'
        );
        // Reparto por centro de costo: ETAPA = ANTICIPO (anticipo por factura) o LEGALIZACION (legalización con factura).
        $s['centros'] = GasDb::all(
            'SELECT LTRIM(RTRIM(CENTRO_COSTO)) AS CENTRO, VALOR, ETAPA FROM T_GAS_CENTROS_SOLICITUD WHERE SOLICITUD_ID = ' . $sid . ' ORDER BY ID'
        );
        // Opciones de «¿De dónde sale el pago?» con el nombre de la empresa de la organización de la solicitud.
        $s['fondos'] = GasCatalogo::fondos($s['ORGANIZACION_VENTA']);
        // Códigos de los formatos de viáticos de la organización de la solicitud.
        $s['formatos'] = GasConfig::formatosViaticos($s['ORGANIZACION_VENTA']);
        return $s;
    }

    /** Texto legible de quién debe ejecutar el paso. */
    public static function etiquetaResponsable($paso, $sol)
    {
        switch ($paso['RESPONSABLE_TIPO']) {
            case 'SOLICITANTE':
                return 'Solicitante' . (!empty($sol['SOLICITANTE']) ? ' (' . $sol['SOLICITANTE'] . ')' : '');
            case 'USUARIO':
                return isset($paso['USUARIO_NOMBRE']) ? $paso['USUARIO_NOMBRE'] : 'Usuario';
            default:
                return isset($paso['ROL_NOMBRE']) && $paso['ROL_NOMBRE'] !== null ? $paso['ROL_NOMBRE'] : 'Rol sin asignar';
        }
    }

    /** Pasos de aprobación que cualquier administrador puede ejecutar (si no es el solicitante). */
    public static $ACCIONES_APROBACION = array('AUTORIZAR_COTIZACION', 'APROBAR');

    /** Caché por petición: ID de usuario => ¿su rol es de gerente administrativo? */
    private static $solicitanteGerente = array();

    /** ¿El solicitante de la solicitud es gerente administrativo? */
    public static function solicitanteEsGerente($sol)
    {
        $id = (int) $sol['USUARIO_ID'];
        if (!isset(self::$solicitanteGerente[$id])) {
            $rol = GasDb::scalar('SELECT ROLES_ID FROM T_USUARIOS WHERE ID = ' . $id);
            self::$solicitanteGerente[$id] = $rol !== null && GasSesion::esRolGerente($rol);
        }
        return self::$solicitanteGerente[$id];
    }

    /** ¿La solicitud es de la sede del usuario? Los gerentes administrativos solo trabajan con la suya; los demás, con todas. */
    public static function enMiSede($sol, $u)
    {
        $ofi = GasSesion::oficinaRestringida($u);
        return $ofi === null || (int) $sol['USUARIO_ID'] === (int) $u['id'] || trim((string) $sol['OFICINA_VENTAS']) === $ofi;
    }

    /**
     * ¿El usuario debe ejecutar este paso?
     *  - Un gerente administrativo solo actúa en las solicitudes de su sede (y en las propias).
     *  - Paso del jefe directo: lo ejecuta cualquiera de los roles jefe del solicitante (T_ROLES_JEFES_DIRECTOS);
     *    un administrador total (rol 1) puede suplirlo.
     *  - Pasos de aprobación: un administrador puede aprobar salvo su propia solicitud. Si el solicitante
     *    es un gerente administrativo, se aprueba él mismo o lo hace un administrador total (rol 1).
     */
    public static function esResponsable($paso, $sol, $u)
    {
        $propia = (int) $sol['USUARIO_ID'] === (int) $u['id'];
        if (!self::enMiSede($sol, $u)) {
            return false;
        }
        if ($paso['RESPONSABLE_TIPO'] === 'JEFE') {
            return GasJefesModel::esJefeDe($u, $sol) || (!$propia && GasSesion::esAdminTotal($u));
        }
        if (isset($paso['ACCION']) && in_array($paso['ACCION'], self::$ACCIONES_APROBACION, true)) {
            $deGerencia = $paso['RESPONSABLE_TIPO'] !== 'ROL' || GasSesion::esRolGerente($paso['ROL_ID']);
            if ($deGerencia && self::solicitanteEsGerente($sol)) {
                return $propia || GasSesion::esAdminTotal($u);
            }
            if (!$propia && GasSesion::esAdmin($u)) {
                return true;
            }
        }
        switch ($paso['RESPONSABLE_TIPO']) {
            case 'SOLICITANTE': return $propia;
            case 'ROL':         return $paso['ROL_ID'] !== null && (int) $paso['ROL_ID'] === (int) $u['rolId'];
            case 'USUARIO':     return $paso['USUARIO_ID'] !== null && (int) $paso['USUARIO_ID'] === (int) $u['id'];
        }
        return false;
    }

    /**
     * ¿Puede ver la solicitud? Solicitante, administradores y gerentes administrativos (todas), jefe directo,
     * cualquier responsable/ejecutor de sus pasos y quien la devolvió para corrección.
     */
    public static function puedeVer($sol, $u)
    {
        if ($sol['ESTADO'] === 'BORRADOR') {
            return (int) $sol['USUARIO_ID'] === (int) $u['id'];
        }
        // Solicitante, administradores y gerentes (el historial les muestra todo; actuar sigue limitado a su sede) y
        // el jefe directo del solicitante (cada jefe ve lo suyo y lo de sus subordinados).
        if ((int) $sol['USUARIO_ID'] === (int) $u['id'] || GasSesion::esAdmin($u) || GasJefesModel::esJefeDe($u, $sol)) {
            return true;
        }
        if ((int) GasDb::scalar('SELECT COUNT(*) FROM T_GAS_SOLICITUD_EVENTOS WHERE SOLICITUD_ID = ' . (int) $sol['ID'] . ' AND USUARIO_ID = ' . (int) $u['id']) > 0) {
            return true;
        }
        // El jefe de área ve las solicitudes en las que intervino alguien de su equipo.
        if (GasEquipoModel::intervinoEquipo($u, $sol['ID'])) {
            return true;
        }
        $pasos = isset($sol['pasos']) ? $sol['pasos'] : GasDb::all(
            'SELECT ACCION, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, EJECUTADO_POR FROM T_GAS_SOLICITUD_PASOS WHERE SOLICITUD_ID = ' . (int) $sol['ID']
        );
        foreach ($pasos as $p) {
            if (self::esResponsable($p, $sol, $u) || (isset($p['EJECUTADO_POR']) && (int) $p['EJECUTADO_POR'] === (int) $u['id'])) {
                return true;
            }
        }
        return false;
    }

    /* ---------------------------------------------------------------- listados */

    /** FROM común de listados, tarjetas y exportación: la solicitud y su paso en curso. */
    const FROM_LISTA = "FROM T_GAS_SOLICITUDES s
                  LEFT JOIN T_GAS_SOLICITUD_PASOS ps ON ps.SOLICITUD_ID = s.ID AND ps.ESTADO = 'ACTUAL'
                  LEFT JOIN T_ROLES pr ON pr.ID = ps.ROL_ID
                  LEFT JOIN T_USUARIOS su ON su.ID = s.USUARIO_ID
                  LEFT JOIN T_ROLES sr ON sr.ID = su.ROLES_ID
                  LEFT JOIN T_GAS_FLUJOS fl ON fl.ID = s.FLUJO_ID";

    /** Acciones que cuentan como "por aprobar", "en contabilidad" y "en tesorería". */
    const ACC_APROBAR = "'APROBAR','AUTORIZAR_COTIZACION','APROBAR_JEFE'";

    /**
     * Condiciones de los filtros comunes (arreglo de SQL):
     *  estado, tipo, paso (nombre del paso en curso), q (código / NIT / tercero / preliminar / paso),
     *  desde / hasta (AAAA-MM-DD, fecha de creación) y org (organización de venta).
     */
    private static function filtros($f, $admin = false)
    {
        $w = array();
        // Persona: el solicitante; los administradores también buscan entre quienes intervinieron en la solicitud.
        if (!empty($f['persona'])) {
            $q   = str_replace(array('[', '%', '_'), array('[[]', '[%]', '[_]'), trim($f['persona']));
            $lit = GasDb::str('%' . $q . '%');
            $nom = function ($a) use ($lit) {
                return "LTRIM(RTRIM($a.NOMBRES)) + ' ' + LTRIM(RTRIM($a.APELLIDOS)) LIKE $lit";
            };
            $c = $nom('su');
            if ($admin) {
                $c .= ' OR EXISTS (SELECT 1 FROM T_GAS_SOLICITUD_LOG lg JOIN T_USUARIOS lu ON lu.ID = lg.USUARIO_ID WHERE lg.SOLICITUD_ID = s.ID AND ' . $nom('lu') . ')';
            }
            $w[] = '(' . $c . ')';
        }
        if (!empty($f['estado']) && in_array($f['estado'], array('EN_CURSO', 'FINALIZADA', 'RECHAZADA', 'CANCELADA'), true)) {
            $w[] = 's.ESTADO = ' . GasDb::str($f['estado']);
        }
        $tipos = GasCatalogo::tipos();
        if (!empty($f['tipo']) && isset($tipos[$f['tipo']])) {
            $w[] = 's.TIPO = ' . GasDb::str($f['tipo']);
        }
        // Tarjetas de resumen de la bandeja (mismas condiciones que self::estadisticas()).
        $tarjetas = array(
            'enCurso'      => "s.ESTADO = 'EN_CURSO'",
            'aprobar'      => "s.ESTADO = 'EN_CURSO' AND ps.ACCION IN (" . self::ACC_APROBAR . ')',
            'contabilidad' => "s.ESTADO = 'EN_CURSO' AND ps.ACCION = 'CONTABILIZAR'",
            'tesoreria'    => "s.ESTADO = 'EN_CURSO' AND ps.ACCION = 'PAGAR'",
            'finalizadas'  => "s.ESTADO = 'FINALIZADA'",
            'cerradas'     => "s.ESTADO IN ('RECHAZADA', 'CANCELADA')",
        );
        if (!empty($f['tarjeta']) && isset($tarjetas[$f['tarjeta']])) {
            $w[] = $tarjetas[$f['tarjeta']];
        }
        if (!empty($f['paso'])) {
            $w[] = "s.ESTADO = 'EN_CURSO' AND ps.NOMBRE = " . GasDb::str($f['paso'], 120);
        }
        if (!empty($f['q'])) {
            $q   = str_replace(array('[', '%', '_'), array('[[]', '[%]', '[_]'), trim($f['q']));
            $lit = GasDb::str('%' . $q . '%');
            $w[] = "(s.CODIGO LIKE $lit OR s.TERCERO_NIT LIKE $lit OR s.TERCERO_NOMBRE LIKE $lit OR s.NUM_PRELIMINAR LIKE $lit OR ps.NOMBRE LIKE $lit)";
        }
        if (!empty($f['desde']) && GasDb::fecha($f['desde']) !== 'NULL') {
            $w[] = 's.FECHA_CREACION >= ' . GasDb::fecha($f['desde']);
        }
        if (!empty($f['hasta']) && GasDb::fecha($f['hasta']) !== 'NULL') {
            $w[] = 's.FECHA_CREACION < DATEADD(day, 1, ' . GasDb::fecha($f['hasta']) . ')';
        }
        if (!empty($f['org'])) {
            $w[] = 's.ORGANIZACION_VENTA = ' . GasDb::str($f['org'], 4);
        }
        if (!empty($f['oficina'])) {
            $w[] = 'LTRIM(RTRIM(s.OFICINA_VENTAS)) = ' . GasDb::str(trim($f['oficina']), 4);
        }
        return $w;
    }

    /**
     * Restricción de sede: el gerente administrativo solo ve las solicitudes de su oficina (y las que él
     * mismo hizo). Devuelve la condición SQL o null si el usuario ve todas.
     */
    private static function condicionSede($u)
    {
        $ofi = GasSesion::oficinaRestringida($u);
        return $ofi === null ? null : '(LTRIM(RTRIM(s.OFICINA_VENTAS)) = ' . GasDb::lit($ofi) . ' OR s.USUARIO_ID = ' . (int) $u['id'] . ')';
    }

    /**
     * Solicitudes en las que participó el usuario: las que creó, aquellas en las que ejecutó un paso
     * o las que devolvió para corrección. Es el alcance del historial para quien no es administrador.
     */
    public static function condicionParticipo($uid)
    {
        $uid = (int) $uid;
        return "(s.USUARIO_ID = $uid"
             . " OR EXISTS (SELECT 1 FROM T_GAS_SOLICITUD_PASOS px WHERE px.SOLICITUD_ID = s.ID AND px.EJECUTADO_POR = $uid)"
             . " OR EXISTS (SELECT 1 FROM T_GAS_SOLICITUD_EVENTOS ex WHERE ex.SOLICITUD_ID = s.ID AND ex.USUARIO_ID = $uid))";
    }

    /** Solicitudes de los subordinados: las de usuarios cuyo rol tiene como jefe directo el rol $rolId (alias su = solicitante). */
    public static function condicionSubordinados($rolId)
    {
        return 'su.ROLES_ID IN (SELECT jd.ID_ROL FROM T_ROLES_JEFES_DIRECTOS jd WHERE jd.ID_ROL_JEFE = ' . (int) $rolId . ')';
    }

    /** Pasos (ACCION) que cuentan para cada columna «quién intervino» del historial. */
    private static $AREAS_QUIEN = array(
        'JEFE'         => array('APROBAR_JEFE'),
        'CONTABILIDAD' => array('CONTABILIZAR'),
        'TESORERIA'    => array('PAGAR', 'PAGAR_SALDO'),
    );

    private static $columnasQuien = array();

    /**
     * Columnas «quién intervino» que el usuario puede ver. Administradores y Gerencia: Jefe directo (ventas, solo
     * viáticos), Contabilidad y Tesorería. Un usuario de Contabilidad solo ve la de Contabilidad; uno de Tesorería, la
     * de Tesorería; los demás ninguna (solo ven «Mi intervención»). Se aplica en el servidor: lo que no puede ver no se envía.
     */
    public static function columnasQuien($u)
    {
        $k = (int) $u['id'];
        if (!isset(self::$columnasQuien[$k])) {
            $cols = array();
            if (GasSesion::esAdmin($u)) {
                $cols = array_keys(self::$AREAS_QUIEN);
            } else {
                foreach (array('CONTABILIDAD', 'TESORERIA') as $a) {
                    $acc = implode(',', array_map(array('GasDb', 'str'), self::$AREAS_QUIEN[$a]));
                    if ((int) GasDb::scalar("SELECT COUNT(*) FROM T_GAS_FLUJO_PASOS WHERE RESPONSABLE_TIPO = 'ROL' AND ROL_ID = " . (int) $u['rolId'] . " AND ACCION IN ($acc)") > 0) {
                        $cols[] = $a;
                    }
                }
            }
            self::$columnasQuien[$k] = $cols;
        }
        return self::$columnasQuien[$k];
    }

    /**
     * SQL de las columnas «quién intervino»: una subconsulta por área visible (QUIEN_<AREA>) y MI_INTERVENCION
     * (lo que el usuario hizo en la solicitud). Empieza con coma; alias s = solicitud.
     */
    private static function sqlQuien($u)
    {
        $sql = '';
        foreach (self::columnasQuien($u) as $a) {
            $acc = implode(',', array_map(array('GasDb', 'str'), self::$AREAS_QUIEN[$a]));
            $sql .= ", (SELECT TOP 1 LTRIM(RTRIM(qu.NOMBRES)) + ' ' + LTRIM(RTRIM(qu.APELLIDOS)) FROM T_GAS_SOLICITUD_PASOS qp
                         JOIN T_USUARIOS qu ON qu.ID = qp.EJECUTADO_POR
                        WHERE qp.SOLICITUD_ID = s.ID AND qp.ACCION IN ($acc) AND qp.ESTADO IN ('COMPLETADO','RECHAZADO')
                        ORDER BY qp.ORDEN DESC) AS QUIEN_$a";
        }
        // El CAST a varchar es necesario: FOR XML devuelve nvarchar(max) y mssql_ (DB-Library) no lo soporta.
        $sql .= ", CAST(STUFF((SELECT '; ' + mp.NOMBRE FROM T_GAS_SOLICITUD_PASOS mp WHERE mp.SOLICITUD_ID = s.ID AND mp.EJECUTADO_POR = " . (int) $u['id']
              . " AND mp.ESTADO IN ('COMPLETADO','RECHAZADO') ORDER BY mp.ORDEN FOR XML PATH('')), 1, 2, '') AS varchar(400)) AS MI_PASOS";
        return $sql;
    }

    /** Texto de «Mi intervención» a partir de la fila (solicitó y/o los pasos que el usuario ejecutó). */
    private static function miIntervencion(&$row, $u)
    {
        $partes = array();
        if ((int) $row['SOLICITANTE_ID'] === (int) $u['id']) {
            $partes[] = 'Solicitó';
        }
        if (!empty($row['MI_PASOS'])) {
            $partes[] = $row['MI_PASOS'];
        }
        $row['MI_INTERVENCION'] = implode(' · ', $partes);
        unset($row['MI_PASOS'], $row['SOLICITANTE_ID']);
    }

    /**
     * ORDER BY pedido por el usuario (columna y sentido desde una lista cerrada) o '' si no pidió ninguno.
     * Termina con coma para anteponerlo al desempate por ID.
     */
    private static function ordenSql($f, $u)
    {
        $map = array('codigo' => 's.ID', 'tercero' => 's.TERCERO_NOMBRE', 'oficina' => 'OFICINA_NOMBRE', 'proceso' => 's.PROCESO',
                     'valor' => 'COALESCE(s.VALOR_TOTAL, s.VALOR_ANTICIPO)', 'estado' => 's.ESTADO', 'paso' => 'ps.NOMBRE', 'creada' => 's.FECHA_CREACION');
        foreach (self::columnasQuien($u) as $a) {
            $map['quien_' . $a] = 'QUIEN_' . $a;
        }
        $k = isset($f['orden']) ? (string) $f['orden'] : '';
        if (!isset($map[$k])) {
            return '';
        }
        return $map[$k] . ' ' . (isset($f['dir']) && strtolower($f['dir']) === 'desc' ? 'DESC' : 'ASC') . ', ';
    }

    /**
     * Listado paginado.
     * $vista: 'pendientes' (me toca actuar) | 'mias' | 'historial' (filtra por fechas: los administradores
     *         ven todas; los demás, las que solicitaron o en las que intervinieron)
     * $f: filtros de self::filtros() + pagina, porPagina
     * Devuelve array(filas, total, pagina, paginas, porPagina).
     */
    public static function listar($vista, $f, $u)
    {
        $uid = (int) $u['id'];
        $rid = (int) $u['rolId'];
        $w   = array('1 = 1');

        // Los borradores solo los ve su dueño (vista «borradores»); no cuentan en ninguna otra lista.
        $w[] = $vista === 'borradores' ? "s.ESTADO = 'BORRADOR' AND s.USUARIO_ID = $uid" : "s.ESTADO <> 'BORRADOR'";

        // Una tarjeta del resumen cuenta sobre todas las solicitudes (administradores) o sobre las propias.
        if (!empty($f['tarjeta'])) {
            $vista = GasSesion::esAdmin($u) ? 'todas' : 'mias';
        }
        // La sede limita lo que el gerente administrativo atiende; el historial muestra todo a GA y administradores.
        if ($vista !== 'historial' && ($sede = self::condicionSede($u)) !== null) {
            $w[] = $sede;
        }
        switch ($vista) {
            case 'pendientes':
                $w[] = "s.ESTADO = 'EN_CURSO' AND ps.ID IS NOT NULL AND ("
                     . self::condicionPendiente($u) . ')';
                break;
            case 'historial':
                if (!GasSesion::esAdmin($u)) {
                    $w[] = self::condicionParticipo($uid) . ' OR ' . self::condicionSubordinados($rid);
                    $w[count($w) - 1] = '(' . $w[count($w) - 1] . ')';
                }
                break;
            case 'borradores':
                break;
            case 'todas':
                if (!GasSesion::esAdmin($u)) {
                    throw new GasError('No tienes permiso para ver todas las solicitudes.');
                }
                break;
            default: // mias
                $w[] = "s.USUARIO_ID = $uid";
        }
        $where = implode(' AND ', array_merge($w, self::filtros($f, GasSesion::esAdmin($u))));
        $from  = self::FROM_LISTA;

        $porPagina = max(5, min(50, (int) (isset($f['porPagina']) ? $f['porPagina'] : 15)));
        $total     = (int) GasDb::scalar("SELECT COUNT(*) $from WHERE $where");
        $paginas   = max(1, (int) ceil($total / $porPagina));
        $pagina    = max(1, min($paginas, (int) (isset($f['pagina']) ? $f['pagina'] : 1)));

        $rows = GasDb::all(
            "SELECT s.ID, s.CODIGO, s.TIPO, s.ESTADO, s.PROCESO, LTRIM(RTRIM(s.OFICINA_VENTAS)) AS OFICINA,
                    (SELECT TOP 1 LTRIM(RTRIM(o.DESCRIPCION)) FROM T_OFICINAS_VENTAS o
                      WHERE LTRIM(RTRIM(o.OFICINA_VENTAS)) = LTRIM(RTRIM(s.OFICINA_VENTAS))) AS OFICINA_NOMBRE, s.TERCERO_NIT, s.TERCERO_NOMBRE,
                    COALESCE(s.VALOR_TOTAL, s.VALOR_ANTICIPO) AS VALOR,
                    CONVERT(varchar(19), s.FECHA_CREACION, 120) AS FECHA_CREACION,
                    CONVERT(varchar(19), s.FECHA_MODIFICACION, 120) AS FECHA_MODIFICACION,
                    DATEDIFF(MINUTE, s.FECHA_MODIFICACION, GETDATE()) AS MIN_DESDE_CAMBIO,
                    LTRIM(RTRIM(su.NOMBRES)) + ' ' + LTRIM(RTRIM(su.APELLIDOS)) AS SOLICITANTE,
                    ps.NOMBRE AS PASO_NOMBRE, ps.RESPONSABLE_TIPO AS PASO_RESP_TIPO, pr.TITULO AS PASO_ROL, s.USUARIO_ID AS SOLICITANTE_ID"
                    . self::sqlQuien($u) . "
               $from WHERE $where
              ORDER BY " . (($ord = self::ordenSql($f, $u)) !== '' ? $ord : ($vista === 'pendientes' ? 's.FECHA_MODIFICACION DESC, ' : '')) . "s.ID DESC
             OFFSET " . (($pagina - 1) * $porPagina) . " ROWS FETCH NEXT $porPagina ROWS ONLY"
        );
        foreach ($rows as $i => $r) {
            self::miIntervencion($rows[$i], $u);
        }
        return array('filas' => $rows, 'total' => $total, 'pagina' => $pagina, 'paginas' => $paginas, 'porPagina' => $porPagina,
                     'columnas' => self::columnasQuien($u));
    }

    /**
     * Condición SQL «el paso en curso (ps) le toca al usuario». Es la misma regla de esResponsable():
     *  - el solicitante, el rol o el usuario asignado al paso;
     *  - el jefe directo del solicitante en los pasos del jefe (el administrador total puede suplirlo);
     *  - un administrador en los pasos de aprobación ajenos;
     *  - si el solicitante es un gerente administrativo, sus pasos de Gerencia los aprueba él mismo
     *    o el administrador total (rol 1), nadie más.
     * La sede se filtra aparte (condicionSede).
     */
    private static function condicionPendiente($u)
    {
        $uid   = (int) $u['id'];
        $rid   = (int) $u['rolId'];
        $total = GasSesion::esAdminTotal($u);
        $apr   = "ps.ACCION IN ('AUTORIZAR_COTIZACION','APROBAR')";
        $ids   = implode(',', array_map('intval', GasSesion::rolesGerente()));
        // G: paso de aprobación de Gerencia de una solicitud que hizo un gerente administrativo.
        $G = $ids === '' ? '1 = 0'
            : "$apr AND (ps.RESPONSABLE_TIPO <> 'ROL' OR ISNULL(ps.ROL_ID, 0) IN ($ids)) AND ISNULL(su.ROLES_ID, 0) IN ($ids)";
        $base = "(ps.RESPONSABLE_TIPO = 'SOLICITANTE' AND s.USUARIO_ID = $uid)"
              . " OR (ps.RESPONSABLE_TIPO = 'ROL' AND ps.ROL_ID = $rid)"
              . " OR (ps.RESPONSABLE_TIPO = 'USUARIO' AND ps.USUARIO_ID = $uid)";
        $jefe = "ps.RESPONSABLE_TIPO = 'JEFE' AND (" . GasJefesModel::condicionSqlJefe($rid) . ($total ? " OR s.USUARIO_ID <> $uid" : '') . ')';
        $aprueba = GasSesion::esAdmin($u) ? " OR ($apr AND s.USUARIO_ID <> $uid)" : '';
        $dueno   = $total ? '1 = 1' : "s.USUARIO_ID = $uid";
        return "($jefe) OR (($G) AND $dueno) OR (NOT ($G) AND (($base)$aprueba))";
    }

    /** Cuántas solicitudes esperan al usuario (para la insignia de la bandeja). */
    public static function contarPendientes($u)
    {
        $r = self::listar('pendientes', array('porPagina' => 5), $u);
        return $r['total'];
    }

    /** Cuántas solicitudes del usuario siguen en curso (insignia de «Mis solicitudes»). */
    public static function contarMias($u)
    {
        return (int) GasDb::scalar("SELECT COUNT(*) FROM T_GAS_SOLICITUDES WHERE ESTADO = 'EN_CURSO' AND USUARIO_ID = " . (int) $u['id']);
    }

    /** Cuántos borradores tiene el usuario (insignia de la pestaña «Borradores»). */
    public static function contarBorradores($u)
    {
        return (int) GasDb::scalar("SELECT COUNT(*) FROM T_GAS_SOLICITUDES WHERE ESTADO = 'BORRADOR' AND USUARIO_ID = " . (int) $u['id']);
    }

    /**
     * Tarjetas de resumen. Los administradores ven todas las solicitudes; los demás, las suyas.
     * "Por aprobar", "Contabilidad" y "Tesorería" se cuentan por la ACCION del paso en curso,
     * así valen para cualquier flujo.
     */
    public static function estadisticas($u)
    {
        $w = (GasSesion::esAdmin($u) ? '1 = 1' : 's.USUARIO_ID = ' . (int) $u['id']) . " AND s.ESTADO <> 'BORRADOR'";
        if (($sede = self::condicionSede($u)) !== null) {
            $w .= ' AND ' . $sede;
        }
        $r = GasDb::row(
            "SELECT COUNT(*) AS TOTAL,
                    SUM(CASE WHEN s.ESTADO = 'EN_CURSO' THEN 1 ELSE 0 END) AS EN_CURSO,
                    SUM(CASE WHEN s.ESTADO = 'EN_CURSO' AND ps.ACCION IN (" . self::ACC_APROBAR . ") THEN 1 ELSE 0 END) AS POR_APROBAR,
                    SUM(CASE WHEN s.ESTADO = 'EN_CURSO' AND ps.ACCION = 'CONTABILIZAR' THEN 1 ELSE 0 END) AS CONTABILIDAD,
                    SUM(CASE WHEN s.ESTADO = 'EN_CURSO' AND ps.ACCION IN ('PAGAR','PAGAR_SALDO') THEN 1 ELSE 0 END) AS TESORERIA,
                    SUM(CASE WHEN s.ESTADO = 'FINALIZADA' THEN 1 ELSE 0 END) AS FINALIZADAS,
                    SUM(CASE WHEN s.ESTADO IN ('RECHAZADA', 'CANCELADA') THEN 1 ELSE 0 END) AS CERRADAS
               FROM T_GAS_SOLICITUDES s
               LEFT JOIN T_GAS_SOLICITUD_PASOS ps ON ps.SOLICITUD_ID = s.ID AND ps.ESTADO = 'ACTUAL'
              WHERE $w"
        );
        $out = array('todas' => GasSesion::esAdmin($u));
        foreach (array('TOTAL', 'EN_CURSO', 'POR_APROBAR', 'CONTABILIDAD', 'TESORERIA', 'FINALIZADAS', 'CERRADAS') as $k) {
            $out[$k] = $r && $r[$k] !== null ? (int) $r[$k] : 0;
        }
        return $out;
    }

    /**
     * Datos del dashboard (administradores): cantidad y valor por tipo, por rol del solicitante
     * y por rol + tipo, con los filtros de fecha / organización / estado.
     * Valor = valor del preliminar o, si aún no hay, el del anticipo.
     */
    public static function dashboard($f, $u = null)
    {
        $w     = self::filtros(array_intersect_key($f, array_flip(array('desde', 'hasta', 'org', 'estado', 'oficina'))));
        $w[]   = "s.ESTADO <> 'BORRADOR'";
        if ($u !== null && ($sede = self::condicionSede($u)) !== null) {
            $w[] = $sede;
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $from  = "FROM T_GAS_SOLICITUDES s
                  LEFT JOIN T_USUARIOS su ON su.ID = s.USUARIO_ID
                  LEFT JOIN T_ROLES sr ON sr.ID = su.ROLES_ID";
        $valor = 'SUM(COALESCE(s.VALOR_TOTAL, s.VALOR_ANTICIPO, 0))';
        $rol   = "COALESCE(sr.TITULO, 'Sin rol')";
        return array(
            'porTipo'    => GasDb::all("SELECT s.TIPO, COUNT(*) AS CANT, $valor AS VALOR $from $where GROUP BY s.TIPO ORDER BY CANT DESC"),
            'porRol'     => GasDb::all("SELECT $rol AS ROL, COUNT(*) AS CANT, $valor AS VALOR $from $where GROUP BY $rol ORDER BY CANT DESC"),
            'porProceso' => GasDb::all("SELECT COALESCE(NULLIF(LTRIM(RTRIM(s.PROCESO)), ''), 'Sin proceso') AS PROCESO, COUNT(*) AS CANT, $valor AS VALOR
                                         $from $where GROUP BY COALESCE(NULLIF(LTRIM(RTRIM(s.PROCESO)), ''), 'Sin proceso') ORDER BY CANT DESC"),
            'porRolTipo' => GasDb::all("SELECT $rol AS ROL, s.TIPO, COUNT(*) AS CANT, $valor AS VALOR $from $where GROUP BY $rol, s.TIPO ORDER BY 1, 2"),
            'porEstado'  => GasDb::all("SELECT s.ESTADO, COUNT(*) AS CANT $from $where GROUP BY s.ESTADO"),
            // Tiempo de respuesta (minutos HÁBILES: sin fines de semana ni festivos, ver FN_GAS_MIN_HABILES): entre que el paso quedó pendiente y quien lo ejecutó lo resolvió,
            // agrupado por el rol de quien lo ejecutó (se excluyen los pasos que el sistema registró solo).
            'tiempos'    => GasDb::all(
                "SELECT COALESCE(er.TITULO, 'Sin rol') AS ROL, COUNT(*) AS PASOS,
                        AVG(CAST(dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, p.FECHA_FIN) AS float)) AS MIN_PROMEDIO,
                        MAX(dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, p.FECHA_FIN)) AS MIN_MAXIMO
                   FROM T_GAS_SOLICITUDES s
                   JOIN T_GAS_SOLICITUD_PASOS p ON p.SOLICITUD_ID = s.ID
                   JOIN T_USUARIOS eu ON eu.ID = p.EJECUTADO_POR
                   LEFT JOIN T_ROLES er ON er.ID = eu.ROLES_ID
                  $where " . ($where ? 'AND' : 'WHERE') . " p.ESTADO IN ('COMPLETADO','RECHAZADO')
                    AND p.FECHA_INICIO IS NOT NULL AND p.FECHA_FIN IS NOT NULL
                    AND (p.COMENTARIO IS NULL OR p.COMENTARIO NOT LIKE 'Registrado al definir%')
                  GROUP BY COALESCE(er.TITULO, 'Sin rol') ORDER BY MIN_PROMEDIO DESC"
            ),
            'tiemposArea' => self::tiemposPorArea($where),
        );
    }

    /**
     * Tiempo de respuesta de cada área (Gerencia administrativa, Contabilidad, Tesorería; ver
     * GasCatalogo::areasRespuesta) por el proceso que montó la solicitud (Mercadeo, Tecnología…):
     * minutos desde que el paso le llega al área hasta que lo resuelve (aprobado, realizado o
     * rechazado). Excluye los pasos que el sistema registró solo.
     * Filas: AREA, PROCESO, PASOS, MIN_PROMEDIO, MIN_MAXIMO.
     */
    private static function tiemposPorArea($where)
    {
        $caso = 'CASE';
        foreach (GasCatalogo::areasRespuesta() as $clave => $a) {
            $caso .= ' WHEN p.ACCION IN (' . implode(',', array_map(array('GasDb', 'str'), $a['acciones'])) . ') THEN ' . GasDb::str($clave);
        }
        $caso .= ' END';
        $proceso = "COALESCE(NULLIF(LTRIM(RTRIM(s.PROCESO)), ''), 'Sin proceso')";
        return GasDb::all(
            "SELECT $caso AS AREA, $proceso AS PROCESO, COUNT(*) AS PASOS,
                    AVG(CAST(dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, p.FECHA_FIN) AS float)) AS MIN_PROMEDIO,
                    MAX(dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, p.FECHA_FIN)) AS MIN_MAXIMO
               FROM T_GAS_SOLICITUDES s
               JOIN T_GAS_SOLICITUD_PASOS p ON p.SOLICITUD_ID = s.ID
              $where " . ($where ? 'AND' : 'WHERE') . " p.FECHA_INICIO IS NOT NULL AND p.FECHA_FIN IS NOT NULL
                AND p.ESTADO IN ('COMPLETADO','RECHAZADO') AND p.EJECUTADO_POR IS NOT NULL AND $caso IS NOT NULL
                AND (p.COMENTARIO IS NULL OR p.COMENTARIO NOT LIKE 'Registrado al definir%')
              GROUP BY $caso, $proceso"
        );
    }

    /**
     * Filas del historial para descargar en Excel (máx. 20.000), con los mismos filtros del listado.
     * Quien no es administrador solo descarga las solicitudes en las que participó.
     */
    public static function exportar($f, $u)
    {
        $w     = self::filtros($f, GasSesion::esAdmin($u));
        $w[]   = "s.ESTADO <> 'BORRADOR'";
        if (!GasSesion::esAdmin($u)) {
            $w[] = '(' . self::condicionParticipo($u['id']) . ' OR ' . self::condicionSubordinados($u['rolId']) . ')';
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $rows = GasDb::all(
            "SELECT TOP 20000 s.CODIGO, s.TIPO, fl.NOMBRE AS FLUJO, s.ESTADO, ps.NOMBRE AS PASO_ACTUAL,
                    CASE ps.RESPONSABLE_TIPO WHEN 'SOLICITANTE' THEN 'Solicitante' ELSE pr.TITULO END AS RESPONSABLE_ACTUAL,
                    LTRIM(RTRIM(su.NOMBRES)) + ' ' + LTRIM(RTRIM(su.APELLIDOS)) AS SOLICITANTE, sr.TITULO AS ROL_SOLICITANTE,
                    LTRIM(RTRIM(s.ORGANIZACION_VENTA)) AS ORGANIZACION, LTRIM(RTRIM(s.OFICINA_VENTAS)) AS OFICINA,
                    s.PROCESO, s.DESCRIPCION, s.TERCERO_NIT, s.TERCERO_NOMBRE, s.CARGO, s.CENTRO_COSTOS,
                    s.TIPO_ANTICIPO, s.VALOR_ANTICIPO, s.VALOR_TOTAL, s.VALOR_LEGALIZADO, s.RETEFUENTE_LEGALIZACION, s.SALDO_LEGALIZACION, s.NUM_PRELIMINAR,
                    CASE s.FONDO WHEN 'ROMA' THEN (CASE LTRIM(RTRIM(s.ORGANIZACION_VENTA)) WHEN '1000' THEN 'MULTIDROGAS' ELSE 'Roma' END) WHEN 'FONDO' THEN 'Fondo ' + ISNULL(s.FONDO_NUMERO, '') WHEN 'NOTA' THEN 'Nota ' + ISNULL(s.FONDO_NUMERO, '')
                         WHEN 'TARJETA' THEN 'Tarjeta ****' + ISNULL(s.TARJETA_ULTIMOS4, '')
                         WHEN 'FONDO_ROMA' THEN 'Fondo Roma' WHEN 'FONDO_PROVEEDORES' THEN 'Fondo proveedores' ELSE '' END AS FONDO,
                    s.TARJETA_TITULAR, s.TARJETA_BANCO,
                    CASE s.REQUIERE_SOPORTE_PAGO WHEN 1 THEN 'Sí' WHEN 0 THEN 'No' ELSE '' END AS REQUIERE_SOPORTE_PAGO,
                    CAST(STUFF((SELECT '; ' + CASE c.ETAPA WHEN 'ANTICIPO' THEN 'Anticipo ' ELSE '' END + LTRIM(RTRIM(c.CENTRO_COSTO)) + ': ' + CONVERT(varchar(30), c.VALOR)
                             FROM T_GAS_CENTROS_SOLICITUD c WHERE c.SOLICITUD_ID = s.ID
                              ORDER BY c.ID FOR XML PATH('')), 1, 2, '') AS varchar(2000)) AS CENTROS_REPARTO,
                    CONVERT(varchar(10), s.FECHA_FACTURA, 120) AS FECHA_FACTURA,
                    s.NUM_CONTABILIZACION, s.NUM_COMPENSACION, s.NUM_COMPROBANTE_ZP,
                    CONVERT(varchar(10), s.FECHA_PAGO, 120) AS FECHA_PAGO,
                    s.NUM_COMPROBANTE_SALDO, CONVERT(varchar(10), s.FECHA_PAGO_SALDO, 120) AS FECHA_PAGO_SALDO,
                    CONVERT(varchar(19), s.FECHA_CREACION, 120) AS FECHA_CREACION,
                    CONVERT(varchar(19), s.FECHA_FIN, 120) AS FECHA_FIN, s.MOTIVO_CIERRE, s.USUARIO_ID AS SOLICITANTE_ID"
                    . self::sqlQuien($u) . "
               " . self::FROM_LISTA . " $where
              ORDER BY s.ID DESC"
        );
        foreach ($rows as $i => $r) {
            self::miIntervencion($rows[$i], $u);
        }
        return $rows;
    }

    /* ---------------------------------------------------------------- internos */

    /** Fuerza los campos bit a 0/1/null y recorta CHAR de longitud fija. */
    public static function normalizar($row)
    {
        foreach (self::$BITS as $b) {
            if (array_key_exists($b, $row) && $row[$b] !== null) {
                $row[$b] = (int) $row[$b];
            }
        }
        foreach (array('ORGANIZACION_VENTA', 'OFICINA_VENTAS') as $c) {
            if (isset($row[$c])) {
                $row[$c] = trim($row[$c]);
            }
        }
        return $row;
    }
}

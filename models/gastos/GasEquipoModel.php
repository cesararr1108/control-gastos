<?php
/**
 * Vista de equipo: cada jefe ve lo que hizo la gente de SU área (los usuarios cuyo rol lo tiene como jefe
 * directo en T_ROLES_JEFES_DIRECTOS, solo un nivel): solicitudes que hicieron, pasos que atendieron,
 * lo que tienen pendiente y cuánto tardan, en minutos HÁBILES (sin fines de semana ni festivos).
 * Los datos salen de T_GAS_SOLICITUD_LOG (registro permanente) y de los pasos en curso.
 */
class GasEquipoModel
{
    /** Eventos que cuentan como «atendió un paso» (no el envío ni la cancelación del propio solicitante). */
    const EVENTOS_ATENCION = "'COMPLETADO','APROBADO','RECHAZADO','DEVUELTO'";

    private static $equipo = array();

    /** Personas a cargo del usuario: array(array(ID, NOMBRE, ROL, ROL_ID), …). Vacío si no es jefe. */
    public static function miembros($u)
    {
        $rid = (int) $u['rolId'];
        if ($rid <= 0) {
            return array();
        }
        if (!isset(self::$equipo[$rid])) {
            self::$equipo[$rid] = GasDb::all(
                "SELECT u.ID, LTRIM(RTRIM(u.NOMBRES)) + ' ' + LTRIM(RTRIM(u.APELLIDOS)) AS NOMBRE, r.TITULO AS ROL, u.ROLES_ID AS ROL_ID
                   FROM T_USUARIOS u LEFT JOIN T_ROLES r ON r.ID = u.ROLES_ID
                  WHERE u.ESTADO = 'A' AND u.ROLES_ID IN (SELECT jd.ID_ROL FROM T_ROLES_JEFES_DIRECTOS jd WHERE jd.ID_ROL_JEFE = $rid)
                  ORDER BY u.NOMBRES, u.APELLIDOS"
            );
            // Un usuario nunca es parte de su propio equipo.
            self::$equipo[$rid] = array_values(array_filter(self::$equipo[$rid], function ($m) use ($u) {
                return (int) $m['ID'] !== (int) $u['id'];
            }));
        }
        return self::$equipo[$rid];
    }

    public static function tieneEquipo($u)
    {
        return count(self::miembros($u)) > 0;
    }

    private static function ids($u)
    {
        return array_map(function ($m) { return (int) $m['ID']; }, self::miembros($u));
    }

    /** ¿Alguien del equipo del usuario intervino (registro de actividad) en la solicitud? */
    public static function intervinoEquipo($u, $solId)
    {
        $ids = self::ids($u);
        if (!$ids) {
            return false;
        }
        return (int) GasDb::scalar('SELECT COUNT(*) FROM T_GAS_SOLICITUD_LOG WHERE SOLICITUD_ID = ' . (int) $solId . ' AND USUARIO_ID IN (' . implode(',', $ids) . ')') > 0;
    }

    /** Rango de fechas (AAAA-MM-DD) como condiciones SQL sobre la columna dada. */
    private static function rango($f, $col)
    {
        $w = array();
        if (!empty($f['desde']) && GasDb::fecha($f['desde']) !== 'NULL') {
            $w[] = "$col >= " . GasDb::fecha($f['desde']);
        }
        if (!empty($f['hasta']) && GasDb::fecha($f['hasta']) !== 'NULL') {
            $w[] = "$col < DATEADD(day, 1, " . GasDb::fecha($f['hasta']) . ')';
        }
        return $w ? ' AND ' . implode(' AND ', $w) : '';
    }

    /**
     * Resumen por persona del equipo. Cada fila: ID, NOMBRE, ROL, CREADAS, EN_CURSO, FINALIZADAS, RECHAZADAS, CANCELADAS,
     * ATENDIDOS, APROBADOS, RECHAZADOS, DEVUELTOS, MIN_PROMEDIO, MIN_MAXIMO (minutos hábiles por paso atendido),
     * PENDIENTES (pasos que hoy le esperan) y MIN_PENDIENTE_MAX (el más antiguo, en minutos hábiles).
     */
    public static function resumen($u, $f)
    {
        $miembros = self::miembros($u);
        if (!$miembros) {
            return array('miembros' => array());
        }
        $ids = implode(',', self::ids($u));
        $out = array();
        foreach ($miembros as $m) {
            $out[(int) $m['ID']] = array_merge($m, array('CREADAS' => 0, 'EN_CURSO' => 0, 'FINALIZADAS' => 0, 'RECHAZADAS' => 0, 'CANCELADAS' => 0,
                'ATENDIDOS' => 0, 'APROBADOS' => 0, 'RECHAZADOS' => 0, 'DEVUELTOS' => 0, 'MIN_PROMEDIO' => null, 'MIN_MAXIMO' => null,
                'PENDIENTES' => 0, 'MIN_PENDIENTE_MAX' => null));
        }
        // Solicitudes que hicieron (no cuentan los borradores).
        foreach (GasDb::all("SELECT s.USUARIO_ID, s.ESTADO, COUNT(*) AS N FROM T_GAS_SOLICITUDES s
                              WHERE s.USUARIO_ID IN ($ids) AND s.ESTADO <> 'BORRADOR'" . self::rango($f, 's.FECHA_CREACION') . ' GROUP BY s.USUARIO_ID, s.ESTADO') as $r) {
            $k = (int) $r['USUARIO_ID'];
            $out[$k]['CREADAS'] += (int) $r['N'];
            $col = array('EN_CURSO' => 'EN_CURSO', 'FINALIZADA' => 'FINALIZADAS', 'RECHAZADA' => 'RECHAZADAS', 'CANCELADA' => 'CANCELADAS');
            if (isset($col[$r['ESTADO']])) {
                $out[$k][$col[$r['ESTADO']]] = (int) $r['N'];
            }
        }
        // Pasos que atendieron y cuánto tardaron en resolverlos.
        foreach (GasDb::all("SELECT l.USUARIO_ID, COUNT(*) AS N,
                                    SUM(CASE WHEN l.EVENTO IN ('COMPLETADO','APROBADO') THEN 1 ELSE 0 END) AS APROBADOS,
                                    SUM(CASE WHEN l.EVENTO = 'RECHAZADO' THEN 1 ELSE 0 END) AS RECHAZADOS,
                                    SUM(CASE WHEN l.EVENTO = 'DEVUELTO' THEN 1 ELSE 0 END) AS DEVUELTOS,
                                    AVG(CAST(dbo.FN_GAS_MIN_HABILES(l.FECHA_INICIO, l.FECHA) AS float)) AS MIN_PROMEDIO,
                                    MAX(dbo.FN_GAS_MIN_HABILES(l.FECHA_INICIO, l.FECHA)) AS MIN_MAXIMO
                               FROM T_GAS_SOLICITUD_LOG l
                              WHERE l.USUARIO_ID IN ($ids) AND l.EVENTO IN (" . self::EVENTOS_ATENCION . ') AND l.FECHA_INICIO IS NOT NULL'
                           . self::rango($f, 'l.FECHA') . ' GROUP BY l.USUARIO_ID') as $r) {
            $k = (int) $r['USUARIO_ID'];
            $out[$k]['ATENDIDOS']    = (int) $r['N'];
            $out[$k]['APROBADOS']    = (int) $r['APROBADOS'];
            $out[$k]['RECHAZADOS']   = (int) $r['RECHAZADOS'];
            $out[$k]['DEVUELTOS']    = (int) $r['DEVUELTOS'];
            $out[$k]['MIN_PROMEDIO'] = $r['MIN_PROMEDIO'] === null ? null : (float) $r['MIN_PROMEDIO'];
            $out[$k]['MIN_MAXIMO']   = $r['MIN_MAXIMO'] === null ? null : (int) $r['MIN_MAXIMO'];
        }
        // Lo que tienen pendiente hoy: pasos en curso que les corresponden (como solicitante, por usuario asignado o por su rol).
        foreach (GasDb::all("SELECT u.ID AS USUARIO_ID, COUNT(*) AS N, MAX(dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, GETDATE())) AS MIN_MAX
                               FROM T_USUARIOS u
                               JOIN T_GAS_SOLICITUD_PASOS p ON p.ESTADO = 'ACTUAL'
                                AND ((p.RESPONSABLE_TIPO = 'ROL' AND p.ROL_ID = u.ROLES_ID) OR (p.RESPONSABLE_TIPO = 'USUARIO' AND p.USUARIO_ID = u.ID)
                                  OR p.RESPONSABLE_TIPO = 'SOLICITANTE')
                               JOIN T_GAS_SOLICITUDES s ON s.ID = p.SOLICITUD_ID AND s.ESTADO = 'EN_CURSO'
                                AND (p.RESPONSABLE_TIPO <> 'SOLICITANTE' OR s.USUARIO_ID = u.ID)
                              WHERE u.ID IN ($ids) GROUP BY u.ID") as $r) {
            $k = (int) $r['USUARIO_ID'];
            $out[$k]['PENDIENTES']        = (int) $r['N'];
            $out[$k]['MIN_PENDIENTE_MAX'] = $r['MIN_MAX'] === null ? null : (int) $r['MIN_MAX'];
        }
        return array('miembros' => array_values($out));
    }

    /**
     * Actividad de una persona del equipo: cada acción suya (paso atendido, envío, devolución, cancelación) con la
     * solicitud y los minutos hábiles que tardó. Lanza GasError si no es de su equipo.
     */
    public static function actividad($u, $usuarioId, $f)
    {
        $usuarioId = (int) $usuarioId;
        if (!in_array($usuarioId, self::ids($u), true)) {
            throw new GasError('Esa persona no es de tu equipo.');
        }
        $filas = GasDb::all(
            "SELECT TOP 300 l.SOLICITUD_ID, s.CODIGO, s.TIPO, s.ESTADO, l.EVENTO, l.PASO_NOMBRE, l.COMENTARIO,
                    CONVERT(varchar(19), l.FECHA, 120) AS FECHA,
                    CASE WHEN l.FECHA_INICIO IS NULL THEN NULL ELSE dbo.FN_GAS_MIN_HABILES(l.FECHA_INICIO, l.FECHA) END AS MIN_HABILES,
                    LTRIM(RTRIM(su.NOMBRES)) + ' ' + LTRIM(RTRIM(su.APELLIDOS)) AS SOLICITANTE
               FROM T_GAS_SOLICITUD_LOG l
               JOIN T_GAS_SOLICITUDES s ON s.ID = l.SOLICITUD_ID
               LEFT JOIN T_USUARIOS su ON su.ID = s.USUARIO_ID
              WHERE l.USUARIO_ID = $usuarioId" . self::rango($f, 'l.FECHA') . ' ORDER BY l.FECHA DESC, l.ID DESC'
        );
        $pendientes = GasDb::all(
            "SELECT s.ID AS SOLICITUD_ID, s.CODIGO, s.TIPO, p.NOMBRE AS PASO_NOMBRE, CONVERT(varchar(19), p.FECHA_INICIO, 120) AS DESDE,
                    dbo.FN_GAS_MIN_HABILES(p.FECHA_INICIO, GETDATE()) AS MIN_HABILES
               FROM T_USUARIOS u
               JOIN T_GAS_SOLICITUD_PASOS p ON p.ESTADO = 'ACTUAL'
                AND ((p.RESPONSABLE_TIPO = 'ROL' AND p.ROL_ID = u.ROLES_ID) OR (p.RESPONSABLE_TIPO = 'USUARIO' AND p.USUARIO_ID = u.ID) OR p.RESPONSABLE_TIPO = 'SOLICITANTE')
               JOIN T_GAS_SOLICITUDES s ON s.ID = p.SOLICITUD_ID AND s.ESTADO = 'EN_CURSO' AND (p.RESPONSABLE_TIPO <> 'SOLICITANTE' OR s.USUARIO_ID = u.ID)
              WHERE u.ID = $usuarioId ORDER BY p.FECHA_INICIO"
        );
        return array('actividad' => $filas, 'pendientes' => $pendientes);
    }
}

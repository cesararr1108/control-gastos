<?php
/**
 * Registro de actividad de las solicitudes (T_GAS_SOLICITUD_LOG): quién hizo qué y cuándo.
 * Solo se inserta, nunca se borra: al devolver una solicitud los pasos se reinician, pero este registro
 * conserva quién atendió cada paso y cuánto tardó (base de la línea de tiempo y de la vista de equipo).
 */
class GasLog
{
    /**
     * Anota un evento. Un fallo del registro no debe impedir la operación principal: se deja en el log de PHP.
     * @param string     $evento ENVIADA | COMPLETADO | APROBADO | RECHAZADO | DEVUELTO | CANCELADA
     * @param array|null $paso   fila del paso (ORDEN, NOMBRE, ACCION, FECHA_INICIO) o null
     */
    public static function registrar($solId, $evento, $paso, $u, $comentario = null)
    {
        try {
            $ini = $evento === 'ENVIADA' ? 'GETDATE()' : ($paso && !empty($paso['FECHA_INICIO']) ? GasDb::str($paso['FECHA_INICIO']) : 'NULL');
            GasDb::query(
                'INSERT INTO T_GAS_SOLICITUD_LOG (SOLICITUD_ID, EVENTO, PASO_ORDEN, PASO_NOMBRE, ACCION, USUARIO_ID, ROL_ID, COMENTARIO, FECHA_INICIO) VALUES ('
                . (int) $solId . ', ' . GasDb::str($evento) . ', ' . ($paso ? GasDb::int($paso['ORDEN']) : 'NULL') . ', '
                . ($paso ? GasDb::str($paso['NOMBRE'], 120) : 'NULL') . ', ' . ($paso && isset($paso['ACCION']) ? GasDb::str($paso['ACCION']) : 'NULL') . ', '
                . (int) $u['id'] . ', ' . ($u['rolId'] ? (int) $u['rolId'] : 'NULL') . ', ' . GasDb::str($comentario, 500) . ', ' . $ini . ')'
            );
        } catch (Exception $e) {
            error_log('[gastos] registro de actividad: ' . $e->getMessage());
        }
    }

    /**
     * Recorrido de una solicitud para la línea de tiempo: eventos en orden, con los minutos hábiles que
     * tardó cada paso (desde que le llegó hasta que se resolvió) y los que pasaron desde el evento anterior.
     */
    public static function recorrido($solId)
    {
        return GasDb::all(
            "SELECT l.ID, l.EVENTO, l.PASO_ORDEN, l.PASO_NOMBRE, l.ACCION, l.COMENTARIO,
                    CONVERT(varchar(19), l.FECHA_INICIO, 120) AS FECHA_INICIO, CONVERT(varchar(19), l.FECHA, 120) AS FECHA,
                    LTRIM(RTRIM(u.NOMBRES)) + ' ' + LTRIM(RTRIM(u.APELLIDOS)) AS USUARIO, r.TITULO AS ROL,
                    CASE WHEN l.FECHA_INICIO IS NULL THEN NULL ELSE dbo.FN_GAS_MIN_HABILES(l.FECHA_INICIO, l.FECHA) END AS MIN_HABILES
               FROM T_GAS_SOLICITUD_LOG l
               LEFT JOIN T_USUARIOS u ON u.ID = l.USUARIO_ID
               LEFT JOIN T_ROLES r ON r.ID = l.ROL_ID
              WHERE l.SOLICITUD_ID = " . (int) $solId . ' ORDER BY l.FECHA, l.ID'
        );
    }
}

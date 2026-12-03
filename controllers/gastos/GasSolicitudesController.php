<?php
/**
 * Endpoints de solicitudes. Cada método recibe ($u usuario, $in POST/GET, $files) y devuelve datos.
 */
class GasSolicitudesController
{
    /** Flujos disponibles para un tipo (para elegir al crear). */
    public static function variantes($u, $in, $files)
    {
        return GasSolicitudModel::variantes(isset($in['tipo']) ? $in['tipo'] : '', $u);
    }

    /** Crea una solicitud del tipo indicado (con el flujo elegido, si hay varios) y devuelve su ID. */
    public static function crear($u, $in, $files)
    {
        $id = GasSolicitudModel::crear(isset($in['tipo']) ? $in['tipo'] : '', $u, isset($in['flujo_id']) ? (int) $in['flujo_id'] : null,
            isset($in['oficina']) ? $in['oficina'] : null);
        return array('id' => $id);
    }

    /** Listado paginado. vista: pendientes | mias | historial. */
    public static function listar($u, $in, $files)
    {
        $vista = isset($in['vista']) ? $in['vista'] : 'mias';
        return GasSolicitudModel::listar($vista, $in, $u);
    }

    /** Detalle + permisos del usuario sobre el paso en curso. */
    public static function obtener($u, $in, $files)
    {
        $s = GasSolicitudModel::obtener(isset($in['id']) ? $in['id'] : 0);
        if (!$s) {
            throw new GasError('Solicitud no encontrada.');
        }
        if (!GasSolicitudModel::puedeVer($s, $u)) {
            throw new GasError('No tienes acceso a esta solicitud.');
        }
        $actual = null;
        foreach ($s['pasos'] as $p) {
            if ($p['ESTADO'] === 'ACTUAL') {
                $actual = $p;
            }
        }
        $s['puedeActuar']   = in_array($s['ESTADO'], array('BORRADOR', 'EN_CURSO'), true) && $actual && GasSolicitudModel::esResponsable($actual, $s, $u);
        // Un borrador solo lo descarta su dueño; una solicitud enviada, su dueño o un administrador de la sede.
        $s['puedeCancelar'] = ($s['ESTADO'] === 'BORRADOR' && (int) $s['USUARIO_ID'] === (int) $u['id'])
            || ($s['ESTADO'] === 'EN_CURSO' && ((int) $s['USUARIO_ID'] === (int) $u['id'] || (GasSesion::esAdmin($u) && GasSolicitudModel::enMiSede($s, $u))));
        $s['pasoActual']    = $actual;
        return $s;
    }

    /**
     * Recorrido de la solicitud para la línea de tiempo: cada acción (quién, cuándo, cuánto tardó en días hábiles),
     * el paso que está esperando y el tiempo total.
     */
    public static function recorrido($u, $in, $files)
    {
        $s = GasSolicitudModel::obtener(isset($in['id']) ? $in['id'] : 0);
        if (!$s) {
            throw new GasError('Solicitud no encontrada.');
        }
        if (!GasSolicitudModel::puedeVer($s, $u)) {
            throw new GasError('No tienes acceso a esta solicitud.');
        }
        $actual = null;
        foreach ($s['pasos'] as $p) {
            if ($p['ESTADO'] === 'ACTUAL') {
                $actual = array('NOMBRE' => $p['NOMBRE'], 'RESPONSABLE' => $p['RESPONSABLE'], 'DESDE' => $p['FECHA_INICIO'],
                    'MIN_HABILES' => (int) GasDb::scalar('SELECT dbo.FN_GAS_MIN_HABILES(' . GasDb::str($p['FECHA_INICIO']) . ', GETDATE())'));
            }
        }
        $fin = $s['FECHA_FIN'] ? GasDb::str($s['FECHA_FIN']) : 'GETDATE()';
        return array(
            'ID' => (int) $s['ID'], 'CODIGO' => $s['CODIGO'], 'TIPO' => $s['TIPO'], 'ESTADO' => $s['ESTADO'], 'SOLICITANTE' => $s['SOLICITANTE'],
            'FECHA_CREACION' => $s['FECHA_CREACION'], 'FECHA_FIN' => $s['FECHA_FIN'], 'MOTIVO_CIERRE' => $s['MOTIVO_CIERRE'],
            'TOTAL_MIN_HABILES' => (int) GasDb::scalar('SELECT dbo.FN_GAS_MIN_HABILES(' . GasDb::str($s['FECHA_CREACION']) . ', ' . $fin . ')'),
            'eventos' => GasLog::recorrido($s['ID']), 'actual' => $actual,
        );
    }

    /** Ejecuta el paso en curso (multipart: campos + PDF). */
    public static function ejecutar($u, $in, $files)
    {
        GasMotor::ejecutar(isset($in['id']) ? $in['id'] : 0, $u, $in, $files);
        return array('id' => (int) $in['id']);
    }

    /** Guarda el avance de la legalización de viáticos sin enviarla (el paso no cambia). */
    public static function borrador($u, $in, $files)
    {
        return GasMotor::guardarBorrador(isset($in['id']) ? $in['id'] : 0, $u, $in, $files);
    }

    public static function cancelar($u, $in, $files)
    {
        GasMotor::cancelar(isset($in['id']) ? $in['id'] : 0, $u, isset($in['motivo']) ? $in['motivo'] : '');
        return array('id' => (int) $in['id']);
    }

    /** Tarjetas de resumen de la bandeja. */
    public static function estadisticas($u, $in, $files)
    {
        return GasSolicitudModel::estadisticas($u);
    }

    /** Dashboard (solo administradores; ver api.php). */
    public static function dashboard($u, $in, $files)
    {
        return GasSolicitudModel::dashboard($in, $u);
    }

    /** Historial para Excel (los administradores, todo; los demás, donde participaron). */
    public static function exportar($u, $in, $files)
    {
        return GasSolicitudModel::exportar($in, $u);
    }

    /** Solo el número de pendientes (insignia del menú). */
    public static function contador($u, $in, $files)
    {
        return array('pendientes' => GasSolicitudModel::contarPendientes($u), 'mias' => GasSolicitudModel::contarMias($u),
            'borradores' => GasSolicitudModel::contarBorradores($u));
    }
}

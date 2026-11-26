<?php
/**
 * Configuración de la aprobación del jefe directo (solo administradores; ver api.php).
 */
class GasJefesController
{
    /** Roles con jefe directo y si requieren su aprobación. */
    public static function listar($u, $in, $files)
    {
        return GasJefesModel::configuracion();
    }

    /** Guarda qué roles requieren la aprobación del jefe (roles[] = IDs marcados). */
    public static function guardar($u, $in, $files)
    {
        GasJefesModel::guardar(isset($in['roles']) ? $in['roles'] : array(), $u['id']);
        return GasJefesModel::configuracion();
    }
}

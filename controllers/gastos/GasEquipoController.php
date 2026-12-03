<?php
/** Vista de equipo del jefe de área (ver GasEquipoModel). */
class GasEquipoController
{
    /** Resumen por persona del equipo del usuario (filtros desde / hasta). */
    public static function resumen($u, $in, $files)
    {
        return GasEquipoModel::resumen($u, $in);
    }

    /** Detalle de una persona del equipo: su actividad y lo que tiene pendiente. */
    public static function actividad($u, $in, $files)
    {
        return GasEquipoModel::actividad($u, isset($in['usuario']) ? $in['usuario'] : 0, $in);
    }
}

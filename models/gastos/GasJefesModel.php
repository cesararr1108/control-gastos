<?php
/**
 * Aprobación del jefe directo (solo viáticos).
 *
 * La tabla de la empresa T_ROLES_JEFES_DIRECTOS (ID_ROL, ID_ROL_JEFE) dice qué roles son jefes de qué
 * roles: un rol puede tener uno o varios jefes y cualquiera de ellos puede aprobar. Por defecto todo rol
 * que tiene jefe necesita su aprobación antes de Gerencia administrativa; los roles que el administrador
 * marque como excepción (T_GAS_JEFE_EXCEPCIONES) se la saltan.
 *
 * El paso del flujo es APROBAR_JEFE (responsable «JEFE», condición JEFE_VIATICOS).
 */
class GasJefesModel
{
    /** Caché por petición: ID de usuario => IDs de los roles jefe. */
    private static $jefes = array();
    /** Caché por petición: ID de rol => bool (¿está exceptuado?). */
    private static $excepciones = null;

    /** Olvida lo consultado en esta petición (tras cambiar la configuración, y en las pruebas). */
    public static function limpiarCache()
    {
        self::$jefes       = array();
        self::$excepciones = null;
    }

    /** IDs de los roles jefe directo del rol del usuario (vacío si su rol no tiene jefe). */
    public static function rolesJefeDeUsuario($usuarioId)
    {
        $id = (int) $usuarioId;
        if (!isset(self::$jefes[$id])) {
            $out  = array();
            $rows = GasDb::all('SELECT DISTINCT j.ID_ROL_JEFE AS ROL FROM T_ROLES_JEFES_DIRECTOS j
                                  JOIN T_USUARIOS u ON u.ROLES_ID = j.ID_ROL WHERE u.ID = ' . $id);
            foreach ($rows as $r) {
                $out[] = (int) $r['ROL'];
            }
            self::$jefes[$id] = $out;
        }
        return self::$jefes[$id];
    }

    /** ¿El usuario $u es jefe directo (por su rol) del solicitante de la solicitud? */
    public static function esJefeDe($u, $sol)
    {
        return in_array((int) $u['rolId'], self::rolesJefeDeUsuario($sol['USUARIO_ID']), true);
    }

    /** Roles que el administrador exceptuó (no necesitan aprobación del jefe). */
    private static function exceptuados()
    {
        if (self::$excepciones === null) {
            self::$excepciones = array();
            try {
                foreach (GasDb::all('SELECT ROL_ID FROM T_GAS_JEFE_EXCEPCIONES') as $r) {
                    self::$excepciones[(int) $r['ROL_ID']] = true;
                }
            } catch (Exception $e) {
                error_log('[gastos] excepciones de jefe directo: ' . $e->getMessage());
            }
        }
        return self::$excepciones;
    }

    /** ¿La solicitud de este usuario debe pasar primero por su jefe directo? (tiene jefe y su rol no está exceptuado) */
    public static function requiereAprobacion($usuarioId)
    {
        if (!self::rolesJefeDeUsuario($usuarioId)) {
            return false;
        }
        $rol = (int) GasDb::scalar('SELECT ROLES_ID FROM T_USUARIOS WHERE ID = ' . (int) $usuarioId);
        $ex  = self::exceptuados();
        return !isset($ex[$rol]);
    }

    /** Condición SQL: «el usuario de sesión $rolId es jefe del solicitante de la fila s» (alias su = T_USUARIOS del solicitante). */
    public static function condicionSqlJefe($rolId)
    {
        return 'EXISTS (SELECT 1 FROM T_ROLES_JEFES_DIRECTOS jd WHERE jd.ID_ROL = su.ROLES_ID AND jd.ID_ROL_JEFE = ' . (int) $rolId . ')';
    }

    /* ----------------------------------------------------- configuración (administradores) */

    /**
     * Roles que tienen jefe en T_ROLES_JEFES_DIRECTOS, con el nombre de sus jefes y si requieren o no
     * la aprobación del jefe. Filas: ROL_ID, ROL, JEFES (texto), REQUIERE (bool).
     */
    public static function configuracion()
    {
        // El CAST a varchar es necesario: FOR XML devuelve nvarchar(max) y mssql_ (DB-Library) no lo soporta.
        $rows = GasDb::all(
            "SELECT r.ID AS ROL_ID, r.TITULO AS ROL,
                    CAST(STUFF((SELECT ', ' + CAST(LTRIM(RTRIM(rj.TITULO)) AS varchar(100)) FROM T_ROLES_JEFES_DIRECTOS j2
                             JOIN T_ROLES rj ON rj.ID = j2.ID_ROL_JEFE WHERE j2.ID_ROL = r.ID
                            ORDER BY rj.TITULO FOR XML PATH('')), 1, 2, '') AS varchar(500)) AS JEFES,
                    CASE WHEN e.ROL_ID IS NULL THEN 1 ELSE 0 END AS REQUIERE
               FROM T_ROLES r
               LEFT JOIN T_GAS_JEFE_EXCEPCIONES e ON e.ROL_ID = r.ID
              WHERE EXISTS (SELECT 1 FROM T_ROLES_JEFES_DIRECTOS j WHERE j.ID_ROL = r.ID)
              ORDER BY r.TITULO"
        );
        foreach ($rows as $i => $r) {
            $rows[$i]['ROL_ID']   = (int) $r['ROL_ID'];
            $rows[$i]['REQUIERE'] = (int) $r['REQUIERE'] === 1;
        }
        return $rows;
    }

    /**
     * Guarda los roles que SÍ requieren la aprobación del jefe: los demás roles con jefe quedan como
     * excepción. $requieren = IDs de rol marcados. Solo se toca a los roles que tienen jefe.
     */
    public static function guardar($requieren, $usuarioId)
    {
        $marcados = array();
        foreach (is_array($requieren) ? $requieren : array() as $id) {
            $marcados[(int) $id] = true;
        }
        $roles = GasDb::all('SELECT DISTINCT ID_ROL FROM T_ROLES_JEFES_DIRECTOS WHERE ID_ROL IS NOT NULL');
        GasDb::begin();
        try {
            foreach ($roles as $r) {
                $rol = (int) $r['ID_ROL'];
                GasDb::query('DELETE FROM T_GAS_JEFE_EXCEPCIONES WHERE ROL_ID = ' . $rol);
                if (!isset($marcados[$rol])) {
                    GasDb::query('INSERT INTO T_GAS_JEFE_EXCEPCIONES (ROL_ID, USUARIO_ID) VALUES (' . $rol . ', ' . GasDb::int($usuarioId) . ')');
                }
            }
            GasDb::commit();
        } catch (Exception $e) {
            GasDb::rollback();
            throw $e;
        }
        self::limpiarCache();
    }
}

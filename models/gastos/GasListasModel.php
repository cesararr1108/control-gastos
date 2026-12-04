<?php
/**
 * Listas de apoyo para los formularios: roles, oficinas, procesos, terceros y usuarios.
 */
class GasListasModel
{
    public static function roles()
    {
        return GasDb::all('SELECT ID, TITULO FROM T_ROLES ORDER BY TITULO');
    }

    /** Organizaciones de venta (1000, 2000…) para asignar flujos por organización. */
    public static function organizaciones()
    {
        $rows = GasDb::all('SELECT DISTINCT LTRIM(RTRIM(ORGANIZACION_VENTAS)) AS ORG FROM T_OFICINAS_VENTAS
                             WHERE ORGANIZACION_VENTAS IS NOT NULL ORDER BY ORG');
        $out = array();
        foreach ($rows as $r) {
            $out[] = $r['ORG'];
        }
        return $out;
    }

    /**
     * Oficinas de venta (T_OFICINAS_VENTAS) para el select de la solicitud y el filtro del inicio.
     * Son las de la organización del usuario (el administrador total, con $todas, ve las de todas las
     * organizaciones); el gerente administrativo solo tiene la suya. Filas: OFICINA, DESCRIPCION.
     */
    public static function oficinas($u, $todas = false)
    {
        $w = array('OFICINA_VENTAS IS NOT NULL');
        $org = trim((string) $u['org']);
        if (!($todas && GasSesion::esAdminTotal($u))) {
            $w[] = 'LTRIM(RTRIM(ORGANIZACION_VENTAS)) = ' . GasDb::str($org);
        }
        $ofi = GasSesion::oficinaRestringida($u);
        if ($ofi !== null) {
            $w[] = 'LTRIM(RTRIM(OFICINA_VENTAS)) = ' . GasDb::str($ofi);
        }
        return GasDb::all('SELECT DISTINCT LTRIM(RTRIM(OFICINA_VENTAS)) AS OFICINA, LTRIM(RTRIM(DESCRIPCION)) AS DESCRIPCION
                             FROM T_OFICINAS_VENTAS WHERE ' . implode(' AND ', $w) . ' ORDER BY DESCRIPCION');
    }

    /** Valida la oficina elegida al crear una solicitud (obligatoria y de la organización del usuario). Devuelve su código. */
    /**
     * Oficinas de venta que se pueden elegir al CREAR una solicitud: las de TODAS las organizaciones, sin
     * restricción de sede. Filas: OFICINA, DESCRIPCION, ORGANIZACION.
     */
    public static function oficinasCrear()
    {
        return GasDb::all('SELECT DISTINCT LTRIM(RTRIM(OFICINA_VENTAS)) AS OFICINA, LTRIM(RTRIM(DESCRIPCION)) AS DESCRIPCION, LTRIM(RTRIM(ORGANIZACION_VENTAS)) AS ORGANIZACION
                             FROM T_OFICINAS_VENTAS WHERE OFICINA_VENTAS IS NOT NULL ORDER BY ORGANIZACION, DESCRIPCION');
    }

    public static function oficinaValida($oficina, $u)
    {
        $o = trim((string) $oficina);
        if ($o === '') {
            throw new GasError('Selecciona la oficina de la solicitud.');
        }
        foreach (self::oficinasCrear() as $r) {
            if ($r['OFICINA'] === $o) {
                return $o;
            }
        }
        throw new GasError('La oficina elegida no es válida.');
    }

    /** Centros de costos (T_CENTROS_COSTOS: CENTRO, DESCRIPCION) para el select. */
    public static function centrosCostos()
    {
        return GasDb::all('SELECT LTRIM(RTRIM(CENTRO)) AS CENTRO, LTRIM(RTRIM(DESCRIPCION)) AS DESCRIPCION
                             FROM T_CENTROS_COSTOS WHERE CENTRO IS NOT NULL ORDER BY CENTRO');
    }

    /** ¿Existe el centro de costos en T_CENTROS_COSTOS? */
    public static function centroExiste($centro)
    {
        return (int) GasDb::scalar('SELECT COUNT(*) FROM T_CENTROS_COSTOS WHERE LTRIM(RTRIM(CENTRO)) = ' . GasDb::str($centro, 40)) > 0;
    }

    /** Departamentos/procesos (T_CAL_PROCESOS) de la organización del usuario; si no hay, todos. */
    public static function procesos($org)
    {
        $rows = array();
        if ($org !== '') {
            $rows = GasDb::all('SELECT ID, PROCESO FROM T_CAL_PROCESOS WHERE ORGANIZACION = ' . GasDb::str($org) . ' ORDER BY PROCESO');
        }
        return $rows ? $rows : GasDb::all('SELECT ID, PROCESO FROM T_CAL_PROCESOS ORDER BY PROCESO');
    }

    /**
     * Busca terceros en T_TERCEROS por NIT (solo dígitos) o por razón social/nombre.
     * Devuelve NIT, razón social, celular y correo listos para autocompletar.
     */
    public static function terceros($q)
    {
        $q = trim($q);
        if (strlen($q) < 3) {
            return array();
        }
        $esc = str_replace(array('[', '%', '_'), array('[[]', '[%]', '[_]'), $q);
        if (ctype_digit($q)) {
            $where = 'NIT LIKE ' . GasDb::str($esc . '%');
        } else {
            $lit   = GasDb::str('%' . $esc . '%');
            $where = "(RAZON_COMERCIAL LIKE $lit OR NOMBRES LIKE $lit)";
        }
        $rows = GasDb::all(
            "SELECT TOP 15 LTRIM(RTRIM(NIT)) AS NIT,
                    COALESCE(NULLIF(LTRIM(RTRIM(RAZON_COMERCIAL)), ''), LTRIM(RTRIM(NOMBRES))) AS NOMBRE,
                    COALESCE(NULLIF(LTRIM(RTRIM(TELEFONO1)), ''), LTRIM(RTRIM(TELEFONO2))) AS CELULAR,
                    LTRIM(RTRIM(EMAIL)) AS EMAIL
               FROM T_TERCEROS
              WHERE $where AND ISNULL(BORRADO, 0) = 0
              ORDER BY NIT"
        );
        return $rows;
    }

    /** Datos del usuario de la sesión para prellenar "datos de quien solicita" (F-FR-023). */
    public static function usuario($id)
    {
        // ROL: nombre del rol del usuario; es el «Cargo» del formato de solicitud de anticipo de viáticos.
        return GasDb::row("SELECT LTRIM(RTRIM(u.NOMBRES)) + ' ' + LTRIM(RTRIM(u.APELLIDOS)) AS NOMBRE, LTRIM(RTRIM(u.IDENTIFICACION)) AS IDENTIFICACION,
                                  LTRIM(RTRIM(u.CELULAR)) AS CELULAR, LTRIM(RTRIM(u.EMAIL)) AS EMAIL, LTRIM(RTRIM(u.EXT)) AS EXT,
                                  LTRIM(RTRIM(r.TITULO)) AS ROL
                             FROM T_USUARIOS u LEFT JOIN T_ROLES r ON r.ID = u.ROLES_ID WHERE u.ID = " . (int) $id);
    }

    /**
     * Topes de viáticos del nivel de un rol (T_ROLES_GASTOS_INFO + T_GAS_TOPES_VIATICOS), del año
     * más reciente que no sea posterior al actual. Devuelve null si el rol no tiene nivel o las
     * tablas no existen (los topes son una ayuda: nunca deben romper la pantalla).
     */
    public static function topesViaticos($rolId)
    {
        try {
            $nivel = GasDb::scalar('SELECT TOP 1 NIVEL FROM T_ROLES_GASTOS_INFO WHERE ROL = ' . (int) $rolId);
            if ($nivel === null) {
                return null;
            }
            $nivel = (int) $nivel;
            $anio  = GasDb::scalar('SELECT MAX(ANIO) FROM T_GAS_TOPES_VIATICOS WHERE ANIO <= YEAR(GETDATE())');
            if (!$anio) {
                return null;
            }
            $rows = GasDb::all('SELECT NIVEL, CONCEPTO, VALOR FROM T_GAS_TOPES_VIATICOS WHERE ANIO = ' . (int) $anio
                . ' AND NIVEL IN (0, ' . $nivel . ')');
        } catch (Exception $e) {
            error_log('[gastos] topes de viaticos: ' . $e->getMessage());
            return null;
        }
        $niveles = GasCatalogo::nivelesGasto();
        $t = array('nivel' => $nivel, 'nivelNombre' => isset($niveles[$nivel]) ? $niveles[$nivel] : 'Nivel ' . $nivel,
                   'anio' => (int) $anio, 'DESAYUNO' => 0, 'ALMUERZO' => 0, 'CENA' => 0, 'HOTEL' => 0, 'HOTEL_DESAYUNO' => 0);
        foreach ($rows as $r) {
            $t[trim($r['CONCEPTO'])] = (float) $r['VALOR'];
        }
        $t['DIA'] = $t['DESAYUNO'] + $t['ALMUERZO'] + $t['CENA'];
        return $t;
    }

    /** Usuarios activos por login o nombre (para asignar un paso a una persona concreta). */
    public static function usuarios($q)
    {
        $q = trim($q);
        if (strlen($q) < 3) {
            return array();
        }
        $esc = str_replace(array('[', '%', '_'), array('[[]', '[%]', '[_]'), $q);
        $lit = GasDb::str('%' . $esc . '%');
        return GasDb::all(
            "SELECT TOP 20 ID, LOGIN, LTRIM(RTRIM(NOMBRES)) + ' ' + LTRIM(RTRIM(APELLIDOS)) AS NOMBRE
               FROM T_USUARIOS
              WHERE ESTADO = 'A' AND (LOGIN LIKE $lit OR NOMBRES LIKE $lit OR APELLIDOS LIKE $lit)
              ORDER BY NOMBRES"
        );
    }
}

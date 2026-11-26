/* =====================================================================================
   Migración: aprobación del jefe directo en viáticos, oficina en toda solicitud,
   legalización sin anticipo (solo viáticos) y devolución desde Contabilidad / Tesorería.
   Re-ejecutable. No toca las solicitudes en curso (cada una conserva su copia de los pasos).
   ===================================================================================== */
SET NOCOUNT ON;

/* 1. Jefes directos por rol (la tabla de la empresa). Solo se crea si no existe.
      Un rol puede tener uno o varios jefes: a todos les aparece la solicitud y cualquiera aprueba. */
IF OBJECT_ID('dbo.T_ROLES_JEFES_DIRECTOS') IS NULL
CREATE TABLE dbo.T_ROLES_JEFES_DIRECTOS (
  ID_ROL      int,
  ID_ROL_JEFE int
);
GO

/* 2. Roles que el administrador exceptúa de la aprobación del jefe (pantalla «Jefes directos»).
      Por defecto TODO rol que tenga jefe en T_ROLES_JEFES_DIRECTOS requiere su aprobación. */
IF OBJECT_ID('dbo.T_GAS_JEFE_EXCEPCIONES') IS NULL
CREATE TABLE dbo.T_GAS_JEFE_EXCEPCIONES (
  ROL_ID     int      NOT NULL,                       -- T_ROLES.ID que se salta la aprobación del jefe
  USUARIO_ID int      NULL,                           -- quién lo configuró
  FECHA      datetime NOT NULL DEFAULT GETDATE(),
  CONSTRAINT PK_T_GAS_JEFE_EXCEPCIONES PRIMARY KEY CLUSTERED (ROL_ID)
);
GO

/* 3. El paso «Aprobación del jefe directo» (APROBAR_JEFE, responsable JEFE, condición JEFE_VIATICOS)
      se agrega justo ANTES de cada aprobación de Gerencia (APROBAR) de los flujos de ANTICIPO y de
      FACTURA (legalización sin anticipo). La condición lo omite si no es viáticos, si el rol del
      solicitante no tiene jefe o si el administrador lo exceptuó. Los flujos que ya tienen el paso no se tocan.
      Si prefieres armarlo a mano: pantalla «Flujos» > Agregar paso > «Aprobación del jefe directo». */
IF OBJECT_ID('tempdb..#pasos_jefe') IS NOT NULL DROP TABLE #pasos_jefe;

SELECT p.FLUJO_ID,
       p.ORDEN + (SELECT COUNT(*) FROM dbo.T_GAS_FLUJO_PASOS a
                   WHERE a.FLUJO_ID = p.FLUJO_ID AND a.ACCION = 'APROBAR' AND a.ORDEN <= p.ORDEN) AS ORDEN,
       p.ACCION, p.NOMBRE, p.RESPONSABLE_TIPO, p.ROL_ID, p.USUARIO_ID, p.CONDICION
  INTO #pasos_jefe
  FROM dbo.T_GAS_FLUJO_PASOS p
  JOIN dbo.T_GAS_FLUJOS f ON f.ID = p.FLUJO_ID
 WHERE f.TIPO IN ('ANTICIPO', 'FACTURA')
   AND EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJO_PASOS x WHERE x.FLUJO_ID = p.FLUJO_ID AND x.ACCION = 'APROBAR')
   AND NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJO_PASOS y WHERE y.FLUJO_ID = p.FLUJO_ID AND y.ACCION = 'APROBAR_JEFE');

INSERT INTO #pasos_jefe (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION)
SELECT p.FLUJO_ID,
       p.ORDEN + (SELECT COUNT(*) FROM dbo.T_GAS_FLUJO_PASOS a
                   WHERE a.FLUJO_ID = p.FLUJO_ID AND a.ACCION = 'APROBAR' AND a.ORDEN <= p.ORDEN) - 1,
       'APROBAR_JEFE', 'Aprobación del jefe directo', 'JEFE', NULL, NULL, 'JEFE_VIATICOS'
  FROM dbo.T_GAS_FLUJO_PASOS p
 WHERE p.ACCION = 'APROBAR' AND p.FLUJO_ID IN (SELECT DISTINCT FLUJO_ID FROM #pasos_jefe);

BEGIN TRANSACTION;
  DELETE FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID IN (SELECT DISTINCT FLUJO_ID FROM #pasos_jefe);
  INSERT INTO dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION)
  SELECT FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION
    FROM #pasos_jefe ORDER BY FLUJO_ID, ORDEN;
COMMIT TRANSACTION;

SELECT f.ID AS FLUJO_ID, f.TIPO, f.NOMBRE AS FLUJO, p.ORDEN, p.ACCION, p.NOMBRE AS PASO, p.RESPONSABLE_TIPO, p.CONDICION
  FROM dbo.T_GAS_FLUJO_PASOS p JOIN dbo.T_GAS_FLUJOS f ON f.ID = p.FLUJO_ID
 WHERE f.ID IN (SELECT DISTINCT FLUJO_ID FROM #pasos_jefe)
 ORDER BY f.ID, p.ORDEN;
DROP TABLE #pasos_jefe;
GO

/* 4. La oficina de cada solicitud ya se guardaba en T_GAS_SOLICITUDES.OFICINA_VENTAS (la del usuario);
      ahora el solicitante la elige al crearla. Un índice acelera el filtro del inicio y la vista por sede
      del gerente administrativo. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUDES_OFICINA' AND object_id = OBJECT_ID('dbo.T_GAS_SOLICITUDES'))
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUDES_OFICINA ON dbo.T_GAS_SOLICITUDES (OFICINA_VENTAS);
GO

PRINT 'Migración lista.';

/* =====================================================================================
   Migración: el jefe directo también aprueba la LEGALIZACIÓN DE VIÁTICOS SIN ANTICIPO.
   Agrega el paso «Aprobación del jefe directo» (APROBAR_JEFE, condición JEFE_VIATICOS) justo ANTES de la
   aprobación de Gerencia (APROBAR) en todos los flujos activos o inactivos de tipo LEG_VIATICOS que no lo tengan.
   La condición lo omite si el rol del solicitante no tiene jefe en T_ROLES_JEFES_DIRECTOS o si el administrador
   lo exceptuó (pantalla «Jefes directos»).
   Re-ejecutable. No toca las solicitudes en curso: cada una conserva su copia de los pasos.
   ===================================================================================== */
SET NOCOUNT ON;

IF OBJECT_ID('tempdb..#pasos_leg') IS NOT NULL DROP TABLE #pasos_leg;

-- Pasos de los flujos LEG_VIATICOS que tienen APROBAR y aún no tienen APROBAR_JEFE, con la posición nueva
SELECT p.FLUJO_ID,
       p.ORDEN + (SELECT COUNT(*) FROM dbo.T_GAS_FLUJO_PASOS a
                   WHERE a.FLUJO_ID = p.FLUJO_ID AND a.ACCION = 'APROBAR' AND a.ORDEN <= p.ORDEN) AS ORDEN,
       p.ACCION, p.NOMBRE, p.RESPONSABLE_TIPO, p.ROL_ID, p.USUARIO_ID, p.CONDICION
  INTO #pasos_leg
  FROM dbo.T_GAS_FLUJO_PASOS p
  JOIN dbo.T_GAS_FLUJOS f ON f.ID = p.FLUJO_ID
 WHERE f.TIPO = 'LEG_VIATICOS'
   AND EXISTS     (SELECT 1 FROM dbo.T_GAS_FLUJO_PASOS x WHERE x.FLUJO_ID = p.FLUJO_ID AND x.ACCION = 'APROBAR')
   AND NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJO_PASOS y WHERE y.FLUJO_ID = p.FLUJO_ID AND y.ACCION = 'APROBAR_JEFE');

-- El paso del jefe, justo antes de cada APROBAR
INSERT INTO #pasos_leg (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION)
SELECT p.FLUJO_ID,
       p.ORDEN + (SELECT COUNT(*) FROM dbo.T_GAS_FLUJO_PASOS a
                   WHERE a.FLUJO_ID = p.FLUJO_ID AND a.ACCION = 'APROBAR' AND a.ORDEN <= p.ORDEN) - 1,
       'APROBAR_JEFE', 'Aprobación del jefe directo', 'JEFE', NULL, NULL, 'JEFE_VIATICOS'
  FROM dbo.T_GAS_FLUJO_PASOS p
 WHERE p.ACCION = 'APROBAR' AND p.FLUJO_ID IN (SELECT DISTINCT FLUJO_ID FROM #pasos_leg);

BEGIN TRANSACTION;
  DELETE FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID IN (SELECT DISTINCT FLUJO_ID FROM #pasos_leg);
  INSERT INTO dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION)
  SELECT FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, USUARIO_ID, CONDICION
    FROM #pasos_leg ORDER BY FLUJO_ID, ORDEN;
COMMIT TRANSACTION;

-- Resultado: pasos de los flujos de legalización de viáticos
SELECT f.ID AS FLUJO_ID, f.NOMBRE AS FLUJO, f.ORGANIZACION_VENTA, p.ORDEN, p.ACCION, p.NOMBRE AS PASO, p.RESPONSABLE_TIPO, p.CONDICION
  FROM dbo.T_GAS_FLUJO_PASOS p JOIN dbo.T_GAS_FLUJOS f ON f.ID = p.FLUJO_ID
 WHERE f.TIPO = 'LEG_VIATICOS' ORDER BY f.ID, p.ORDEN;
DROP TABLE #pasos_leg;
GO
PRINT 'Migración lista.';

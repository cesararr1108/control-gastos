/* =====================================================================================
   ELIMINAR SOLICITUDES (TICKETS) CANCELADAS - Control de gastos
   Borra: las solicitudes con ESTADO = 'CANCELADA' y todos sus datos (pasos/rutas, eventos,
          notificaciones, archivos, cotizaciones, detalle de viáticos, legalización y centros).
   NO borra: solicitudes en otros estados, flujos, topes ni tablas de la empresa.
   Uso: 1) ejecútalo tal cual: muestra lo que borraría y hace ROLLBACK (no cambia nada).
        2) cambia  @CONFIRMAR = 0  por  @CONFIRMAR = 1  y vuelve a ejecutarlo para borrar de verdad.
   Después borra a mano los PDF de uploads/gastos/ de esas solicitudes (la BD ya no los referencia).
   ===================================================================================== */
DECLARE @CONFIRMAR bit = 0;   -- <<< 1 = borrar de verdad

SET NOCOUNT ON;
BEGIN TRY
  BEGIN TRAN;

  -- Solicitudes a borrar
  DECLARE @ids TABLE (ID int PRIMARY KEY);
  INSERT @ids (ID) SELECT ID FROM dbo.T_GAS_SOLICITUDES WHERE ESTADO = 'CANCELADA';

  SELECT s.ID, s.CODIGO, s.TIPO, s.MOTIVO_CIERRE
    FROM dbo.T_GAS_SOLICITUDES s JOIN @ids i ON i.ID = s.ID
   ORDER BY s.ID;                                   -- lista de lo que se borrará

  -- Hijas primero (FK hacia T_GAS_SOLICITUDES / T_GAS_ARCHIVOS)
  DELETE FROM dbo.T_GAS_COTIZACIONES            WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_LEGALIZACION_DETALLE    WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_VIATICOS_DETALLE        WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_CENTROS_SOLICITUD') IS NOT NULL
    DELETE FROM dbo.T_GAS_CENTROS_SOLICITUD     WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_NOTIFICACIONES') IS NOT NULL
    DELETE FROM dbo.T_GAS_NOTIFICACIONES        WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_SOLICITUD_LOG') IS NOT NULL
    DELETE FROM dbo.T_GAS_SOLICITUD_LOG         WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUD_EVENTOS       WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_ARCHIVOS                WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUD_PASOS         WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUDES             WHERE ID IN (SELECT ID FROM @ids);

  SELECT (SELECT COUNT(*) FROM @ids) AS CANCELADAS_ELIMINADAS,
         (SELECT COUNT(*) FROM dbo.T_GAS_SOLICITUDES) AS SOLICITUDES_QUE_QUEDAN;

  IF @CONFIRMAR = 1
  BEGIN
    COMMIT TRAN;
    PRINT 'LISTO: solicitudes canceladas eliminadas.';
  END
  ELSE
  BEGIN
    ROLLBACK TRAN;
    PRINT 'SIMULACION: no se borro nada. Cambia @CONFIRMAR a 1 para borrar de verdad.';
  END
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRAN;
  PRINT 'ERROR, no se borro nada: ' + ERROR_MESSAGE();
END CATCH

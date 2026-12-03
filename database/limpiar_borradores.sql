/* =====================================================================================
   LIMPIEZA DE BORRADORES ABANDONADOS - Control de gastos
   Borra los borradores (ESTADO = 'BORRADOR') que llevan más de @DIAS días sin tocarse, con todos sus datos.
   Pensado para programarse como tarea del Agente SQL (p. ej. cada noche). No toca solicitudes ya enviadas.
   Los PDF que se hubieran subido al borrador quedan en uploads/gastos/ (o en el FTP): la BD ya no los referencia.
   ===================================================================================== */
DECLARE @DIAS int = 7;   -- <<< días sin movimiento antes de borrar el borrador

SET NOCOUNT ON;
BEGIN TRY
  BEGIN TRAN;

  DECLARE @ids TABLE (ID int PRIMARY KEY);
  INSERT @ids (ID)
  SELECT ID FROM dbo.T_GAS_SOLICITUDES
   WHERE ESTADO = 'BORRADOR'
     AND COALESCE(FECHA_MODIFICACION, FECHA_CREACION) < DATEADD(DAY, -@DIAS, GETDATE());

  DELETE FROM dbo.T_GAS_COTIZACIONES         WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_LEGALIZACION_DETALLE WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_VIATICOS_DETALLE     WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_CENTROS_SOLICITUD') IS NOT NULL DELETE FROM dbo.T_GAS_CENTROS_SOLICITUD WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_NOTIFICACIONES')    IS NOT NULL DELETE FROM dbo.T_GAS_NOTIFICACIONES    WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  IF OBJECT_ID('dbo.T_GAS_SOLICITUD_LOG')     IS NOT NULL DELETE FROM dbo.T_GAS_SOLICITUD_LOG     WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUD_EVENTOS    WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_ARCHIVOS             WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUD_PASOS      WHERE SOLICITUD_ID IN (SELECT ID FROM @ids);
  DELETE FROM dbo.T_GAS_SOLICITUDES          WHERE ID IN (SELECT ID FROM @ids) AND ESTADO = 'BORRADOR';

  COMMIT TRAN;
  PRINT 'LISTO: borradores de más de ' + CAST(@DIAS AS varchar(5)) + ' días eliminados: ' + CAST((SELECT COUNT(*) FROM @ids) AS varchar(10));
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRAN;
  PRINT 'ERROR, no se borro nada: ' + ERROR_MESSAGE();
END CATCH

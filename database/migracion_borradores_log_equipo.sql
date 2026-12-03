/* =====================================================================================
   MIGRACION: borradores, registro de actividad, tiempos en días hábiles y vista de equipo
   1) Estado BORRADOR: la solicitud no existe "oficialmente" (sin código, sin notificación, invisible
      para los demás) hasta que el solicitante completa el primer paso y la envía.
   2) T_GAS_SOLICITUD_LOG: registro que NUNCA se borra de quién hizo qué y cuándo (las devoluciones
      reinician los pasos, por eso T_GAS_SOLICITUD_PASOS no sirve para medir a las personas).
   3) FN_GAS_MIN_HABILES: minutos entre dos fechas sin contar sábados, domingos ni festivos (T_FESTIVOS).
   Es seguro ejecutarla más de una vez.
   ===================================================================================== */

/* ---- 1) Estado BORRADOR en la restricción de T_GAS_SOLICITUDES.ESTADO ---- */
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_T_GAS_SOLICITUDES_ESTADO' AND parent_object_id = OBJECT_ID('dbo.T_GAS_SOLICITUDES'))
  ALTER TABLE dbo.T_GAS_SOLICITUDES DROP CONSTRAINT CK_T_GAS_SOLICITUDES_ESTADO;
GO
ALTER TABLE dbo.T_GAS_SOLICITUDES ADD CONSTRAINT CK_T_GAS_SOLICITUDES_ESTADO
  CHECK (ESTADO IN ('BORRADOR','EN_CURSO','FINALIZADA','RECHAZADA','CANCELADA'));
GO

/* ---- 2) Registro de actividad (solo se inserta) ---- */
IF OBJECT_ID('dbo.T_GAS_SOLICITUD_LOG') IS NULL
CREATE TABLE dbo.T_GAS_SOLICITUD_LOG (
  ID             int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID   int          NOT NULL,
  EVENTO         varchar(12)  NOT NULL,      -- ENVIADA | COMPLETADO | APROBADO | RECHAZADO | DEVUELTO | CANCELADA
  PASO_ORDEN     int          NULL,
  PASO_NOMBRE    varchar(120) NULL,
  ACCION         varchar(30)  NULL,
  USUARIO_ID     int          NOT NULL,      -- quien hizo la acción
  ROL_ID         int          NULL,          -- rol que tenía en ese momento
  COMENTARIO     varchar(500) NULL,
  FECHA_INICIO   datetime     NULL,          -- cuándo le llegó el paso (para medir su tiempo de respuesta)
  FECHA          datetime     NOT NULL DEFAULT GETDATE(),
  CONSTRAINT PK_T_GAS_SOLICITUD_LOG PRIMARY KEY CLUSTERED (ID)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUD_LOG_SOL')
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUD_LOG_SOL ON dbo.T_GAS_SOLICITUD_LOG (SOLICITUD_ID, FECHA);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUD_LOG_USU')
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUD_LOG_USU ON dbo.T_GAS_SOLICITUD_LOG (USUARIO_ID, FECHA) INCLUDE (SOLICITUD_ID, EVENTO, FECHA_INICIO);
GO

/* Relleno con lo que ya existe: pasos terminados y devoluciones (solo si el log está vacío). */
IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_SOLICITUD_LOG)
BEGIN
  INSERT dbo.T_GAS_SOLICITUD_LOG (SOLICITUD_ID, EVENTO, PASO_ORDEN, PASO_NOMBRE, ACCION, USUARIO_ID, ROL_ID, COMENTARIO, FECHA_INICIO, FECHA)
  SELECT p.SOLICITUD_ID,
         CASE WHEN p.ORDEN = (SELECT MIN(x.ORDEN) FROM dbo.T_GAS_SOLICITUD_PASOS x WHERE x.SOLICITUD_ID = p.SOLICITUD_ID AND x.RESPONSABLE_TIPO = 'SOLICITANTE' AND x.ESTADO <> 'OMITIDO')
                   AND p.RESPONSABLE_TIPO = 'SOLICITANTE' THEN 'ENVIADA'
              ELSE COALESCE(NULLIF(p.DECISION, ''), CASE p.ESTADO WHEN 'RECHAZADO' THEN 'RECHAZADO' ELSE 'COMPLETADO' END) END,
         p.ORDEN, p.NOMBRE, p.ACCION, p.EJECUTADO_POR, u.ROLES_ID, p.COMENTARIO, p.FECHA_INICIO, p.FECHA_FIN
    FROM dbo.T_GAS_SOLICITUD_PASOS p
    JOIN dbo.T_USUARIOS u ON u.ID = p.EJECUTADO_POR
   WHERE p.ESTADO IN ('COMPLETADO', 'RECHAZADO') AND p.EJECUTADO_POR IS NOT NULL AND p.FECHA_FIN IS NOT NULL
     AND (p.COMENTARIO IS NULL OR p.COMENTARIO NOT LIKE 'Registrado al definir%');

  INSERT dbo.T_GAS_SOLICITUD_LOG (SOLICITUD_ID, EVENTO, PASO_ORDEN, PASO_NOMBRE, ACCION, USUARIO_ID, ROL_ID, COMENTARIO, FECHA_INICIO, FECHA)
  SELECT e.SOLICITUD_ID, 'DEVUELTO', e.PASO_ORDEN, e.PASO_NOMBRE, NULL, e.USUARIO_ID, u.ROLES_ID, e.COMENTARIO, NULL, e.FECHA
    FROM dbo.T_GAS_SOLICITUD_EVENTOS e LEFT JOIN dbo.T_USUARIOS u ON u.ID = e.USUARIO_ID
   WHERE e.TIPO = 'DEVUELTO';

  INSERT dbo.T_GAS_SOLICITUD_LOG (SOLICITUD_ID, EVENTO, PASO_NOMBRE, USUARIO_ID, ROL_ID, COMENTARIO, FECHA)
  SELECT s.ID, 'CANCELADA', 'Cancelada', s.USUARIO_ID, u.ROLES_ID, s.MOTIVO_CIERRE, COALESCE(s.FECHA_FIN, s.FECHA_MODIFICACION, s.FECHA_CREACION)
    FROM dbo.T_GAS_SOLICITUDES s LEFT JOIN dbo.T_USUARIOS u ON u.ID = s.USUARIO_ID
   WHERE s.ESTADO = 'CANCELADA';
END
GO

/* ---- 3) Minutos hábiles entre dos fechas: sin sábados, domingos ni festivos de T_FESTIVOS.FECHA ---- */
IF OBJECT_ID('dbo.FN_GAS_MIN_HABILES') IS NOT NULL DROP FUNCTION dbo.FN_GAS_MIN_HABILES;
GO
CREATE FUNCTION dbo.FN_GAS_MIN_HABILES (@ini datetime, @fin datetime)
RETURNS int
AS
BEGIN
  IF @ini IS NULL OR @fin IS NULL OR @fin <= @ini RETURN 0;
  DECLARE @total int = DATEDIFF(MINUTE, @ini, @fin);
  DECLARE @dias  int = DATEDIFF(DAY, @ini, @fin) + 1;
  IF @dias > 3660 SET @dias = 3660;                          -- tope de seguridad (10 años)
  DECLARE @d0 datetime = CAST(CAST(@ini AS date) AS datetime);
  DECLARE @inhabil int;

  SELECT @inhabil = ISNULL(SUM(DATEDIFF(MINUTE,
            CASE WHEN x.D > @ini THEN x.D ELSE @ini END,
            CASE WHEN DATEADD(DAY, 1, x.D) < @fin THEN DATEADD(DAY, 1, x.D) ELSE @fin END)), 0)
    FROM (SELECT TOP (@dias) DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, @d0) AS D
            FROM sys.all_columns a CROSS JOIN sys.all_columns b) x
   WHERE DATEDIFF(DAY, '19000101', x.D) % 7 IN (5, 6)          -- 1900-01-01 fue lunes: 5 = sábado, 6 = domingo
      OR EXISTS (SELECT 1 FROM dbo.T_FESTIVOS f WHERE CAST(f.FECHA AS date) = CAST(x.D AS date));

  RETURN @total - @inhabil;
END
GO

/* Prueba rápida (opcional): de viernes 17:00 a lunes 09:00 deben salir 960 min (16 h) si el lunes no es festivo.
   SELECT dbo.FN_GAS_MIN_HABILES('2026-12-04 17:00', '2026-12-07 09:00') AS MIN_HABILES;   -- 4 y 7 dic 2026: viernes y lunes */

/* ============================================================================
   CONTROL DE GASTOS - Esquema SQL Server 2019
   Tablas con prefijo T_GAS_. Se apoya en las tablas existentes:
   T_USUARIOS, T_ROLES, T_TERCEROS, T_OFICINAS_VENTAS, T_CAL_PROCESOS.
   Ejecutar una sola vez. Es re-ejecutable: cada objeto se crea solo si no existe.
   ============================================================================ */

/* ----------------------------------------------------------------------------
   1. CONFIGURACION DE FLUJOS (lo que arma el administrador)
   ---------------------------------------------------------------------------- */

/* Un flujo = tipo + organizacion (1000, 2000...; NULL = todas). Vale para todas las oficinas
   de la organizacion. Puede haber varias variantes activas del mismo tipo (p. ej. "Cotizacion"
   y "Cotizacion - preliminar"): al crear la solicitud el usuario elige. Un flujo de una
   organizacion con el MISMO NOMBRE que uno general lo reemplaza. OFICINA_VENTAS ya no se usa. */
IF OBJECT_ID('dbo.T_GAS_FLUJOS') IS NULL
CREATE TABLE dbo.T_GAS_FLUJOS (
  ID                 int IDENTITY(1,1) NOT NULL,
  TIPO               varchar(20)  NOT NULL,            -- COTIZACION | ANTICIPO | FACTURA | LEG_VIATICOS
  NOMBRE             varchar(120) NOT NULL,
  ORGANIZACION_VENTA char(4)      NULL,
  OFICINA_VENTAS     char(4)      NULL,
  ACTIVO             bit          NOT NULL DEFAULT 1,
  FECHA_CREACION     datetime     NOT NULL DEFAULT getdate(),
  FECHA_MODIFICACION datetime     NULL,
  USUARIO_ID         int          NULL,                -- T_USUARIOS.ID de quien lo guardo
  CONSTRAINT PK_T_GAS_FLUJOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT CK_T_GAS_FLUJOS_TIPO CHECK (TIPO IN ('COTIZACION','ANTICIPO','FACTURA','LEG_VIATICOS'))
);
GO

/* Pasos ordenados de un flujo. ACCION define QUE hace el paso (formulario y efecto);
   RESPONSABLE_* define QUIEN lo ejecuta; CONDICION define CUANDO aplica. */
IF OBJECT_ID('dbo.T_GAS_FLUJO_PASOS') IS NULL
CREATE TABLE dbo.T_GAS_FLUJO_PASOS (
  ID               int IDENTITY(1,1) NOT NULL,
  FLUJO_ID         int          NOT NULL,
  ORDEN            int          NOT NULL,
  ACCION           varchar(30)  NOT NULL,   -- ver GasCatalogo::acciones()
  NOMBRE           varchar(120) NOT NULL,   -- texto que ve el usuario
  RESPONSABLE_TIPO varchar(12)  NOT NULL DEFAULT 'ROL',  -- SOLICITANTE | ROL | USUARIO
  ROL_ID           int          NULL,       -- T_ROLES.ID (si RESPONSABLE_TIPO = ROL)
  USUARIO_ID       int          NULL,       -- T_USUARIOS.ID (si RESPONSABLE_TIPO = USUARIO)
  CONDICION        varchar(30)  NOT NULL DEFAULT 'SIEMPRE',
  CONSTRAINT PK_T_GAS_FLUJO_PASOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_FLUJO_PASOS_FLUJO FOREIGN KEY (FLUJO_ID) REFERENCES dbo.T_GAS_FLUJOS (ID),
  CONSTRAINT UQ_T_GAS_FLUJO_PASOS_ORDEN UNIQUE (FLUJO_ID, ORDEN)
);
GO

/* ----------------------------------------------------------------------------
   2. SOLICITUDES
   ---------------------------------------------------------------------------- */

IF OBJECT_ID('dbo.T_GAS_SOLICITUDES') IS NULL
CREATE TABLE dbo.T_GAS_SOLICITUDES (
  ID                   int IDENTITY(1,1) NOT NULL,
  CODIGO               varchar(20)   NULL,                -- COT-000001 / ANT-000001 / FAC-000001
  TIPO                 varchar(20)   NOT NULL,
  FLUJO_ID             int           NULL,                -- flujo con el que se creo (referencia)
  USUARIO_ID           int           NOT NULL,            -- solicitante (T_USUARIOS.ID)
  ORGANIZACION_VENTA   char(4)       NULL,
  OFICINA_VENTAS       char(4)       NULL,
  ID_DPTO              int           NULL,
  ESTADO               varchar(12)   NOT NULL DEFAULT 'EN_CURSO',  -- BORRADOR | EN_CURSO | FINALIZADA | RECHAZADA | CANCELADA
  PASO_ACTUAL          int           NULL,                -- ORDEN del paso en curso
  MOTIVO_CIERRE        varchar(500)  NULL,                -- comentario de rechazo / cancelacion

  /* Datos generales */
  PROCESO_ID           int           NULL,                -- T_CAL_PROCESOS.ID
  PROCESO              varchar(100)  NULL,                -- copia del nombre (historico)
  DESCRIPCION          varchar(500)  NULL,
  REQUIERE_SOPORTE_PAGO bit          NULL,
  COTIZACION_ELEGIDA   tinyint       NULL,                -- 1..3

  /* Anticipo */
  REQUIERE_ANTICIPO    bit           NULL,
  TIPO_ANTICIPO        varchar(12)   NULL,                -- COTIZACION | FACTURA | VIATICOS
  VALOR_ANTICIPO       numeric(15,2) NULL,
  VALOR_TOTAL          numeric(15,2) NULL,                -- valor del preliminar / factura

  /* Tercero */
  TERCERO_NIT          varchar(16)   NULL,
  TERCERO_NOMBRE       varchar(150)  NULL,                -- razon social
  TERCERO_CELULAR      varchar(20)   NULL,
  TERCERO_EMAIL        varchar(100)  NULL,
  CARGO                varchar(80)   NULL,
  CENTRO_COSTOS        varchar(40)   NULL,

  /* Cabecera del formulario de viaticos */
  VIATICOS_DESTINO      varchar(100) NULL,
  VIATICOS_FECHA_INICIO date         NULL,
  VIATICOS_FECHA_FIN    date         NULL,
  VIATICOS_MOTIVO       varchar(300) NULL,
  VIATICOS_TEL_FIJO     varchar(20)  NULL,
  VIATICOS_RUTA_SALIDA  varchar(150) NULL,
  VIATICOS_TIPO_SALIDA  varchar(10)  NULL,         -- AEREO | TERRESTRE
  VIATICOS_RUTA_REGRESO varchar(150) NULL,
  VIATICOS_TIPO_REGRESO varchar(10)  NULL,
  VIATICOS_ACEPTA_DESCUENTO bit      NULL,         -- autorizacion art. 150 y 151 CST (formato F-FR-023)

  /* Numeros que montan los responsables */
  FECHA_FACTURA        date          NULL,
  PAGO_FONDO           bit           NULL,                -- el pago del preliminar sale de un fondo
  FONDO                varchar(20)   NULL,                -- ROMA | FONDO | NOTA | TARJETA (antes FONDO_ROMA | FONDO_PROVEEDORES)
  FONDO_NUMERO         varchar(30)   NULL,                -- número del fondo o de la nota (cuando FONDO es FONDO o NOTA)
  VALOR_LEGALIZADO     numeric(15,2) NULL,                -- total legalizado (anticipo por viaticos)
  RETEFUENTE_LEGALIZACION numeric(15,2) NULL,             -- retefuente descontada en la legalizacion (F-FR-024)
  SALDO_LEGALIZACION   numeric(15,2) NULL,                -- anticipo - legalizado: >0 a favor de la empresa, <0 a favor del tercero
  NUM_PRELIMINAR       varchar(30)   NULL,
  NUM_CONTABILIZACION  varchar(30)   NULL,
  NUM_COMPENSACION     varchar(30)   NULL,
  NUM_COMPROBANTE_ZP   varchar(30)   NULL,
  FECHA_PAGO           date          NULL,
  TARJETA_ULTIMOS4     char(4)       NULL,                -- pago con tarjeta (FONDO = TARJETA)
  TARJETA_TITULAR      varchar(150)  NULL,
  TARJETA_BANCO        varchar(80)   NULL,
  NUM_COMPROBANTE_SALDO varchar(30)  NULL,                -- devolucion del saldo a favor del empleado (viaticos)
  FECHA_PAGO_SALDO     date          NULL,

  FECHA_CREACION       datetime      NOT NULL DEFAULT getdate(),
  FECHA_MODIFICACION   datetime      NULL,
  FECHA_FIN            datetime      NULL,
  CONSTRAINT PK_T_GAS_SOLICITUDES PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT CK_T_GAS_SOLICITUDES_ESTADO CHECK (ESTADO IN ('BORRADOR','EN_CURSO','FINALIZADA','RECHAZADA','CANCELADA'))
);
GO
/* Instalaciones anteriores: fecha de la factura del preliminar. */
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'FECHA_FACTURA') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD FECHA_FACTURA date NULL;
GO
/* Instalaciones anteriores: legalizacion del anticipo por viaticos. */
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'VALOR_LEGALIZADO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD VALOR_LEGALIZADO numeric(15,2) NULL;
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'SALDO_LEGALIZACION') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD SALDO_LEGALIZACION numeric(15,2) NULL;
/* Instalaciones anteriores: fondo del que sale el pago del preliminar. */
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'PAGO_FONDO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD PAGO_FONDO bit NULL;
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'FONDO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD FONDO varchar(20) NULL;
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'FONDO_NUMERO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD FONDO_NUMERO varchar(30) NULL;
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'RETEFUENTE_LEGALIZACION') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD RETEFUENTE_LEGALIZACION numeric(15,2) NULL;
/* Formato F-FR-023 (solicitud de viaticos). */
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'VIATICOS_TEL_FIJO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD VIATICOS_TEL_FIJO varchar(20) NULL, VIATICOS_RUTA_SALIDA varchar(150) NULL,
    VIATICOS_TIPO_SALIDA varchar(10) NULL, VIATICOS_RUTA_REGRESO varchar(150) NULL, VIATICOS_TIPO_REGRESO varchar(10) NULL,
    VIATICOS_ACEPTA_DESCUENTO bit NULL;
/* Pago con tarjeta y devolucion del saldo al empleado. */
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'TARJETA_ULTIMOS4') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD TARJETA_ULTIMOS4 char(4) NULL, TARJETA_TITULAR varchar(150) NULL, TARJETA_BANCO varchar(80) NULL;
IF COL_LENGTH('dbo.T_GAS_SOLICITUDES', 'NUM_COMPROBANTE_SALDO') IS NULL
  ALTER TABLE dbo.T_GAS_SOLICITUDES ADD NUM_COMPROBANTE_SALDO varchar(30) NULL, FECHA_PAGO_SALDO date NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUDES_USUARIO')
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUDES_USUARIO ON dbo.T_GAS_SOLICITUDES (USUARIO_ID, ESTADO);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUDES_ESTADO')
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUDES_ESTADO ON dbo.T_GAS_SOLICITUDES (ESTADO, TIPO);
GO

/* Copia (snapshot) de los pasos del flujo al crear la solicitud. Asi editar un flujo
   NO altera las solicitudes que ya estan en curso. Tambien guarda quien hizo cada paso. */
IF OBJECT_ID('dbo.T_GAS_SOLICITUD_PASOS') IS NULL
CREATE TABLE dbo.T_GAS_SOLICITUD_PASOS (
  ID               int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID     int          NOT NULL,
  ORDEN            int          NOT NULL,
  ACCION           varchar(30)  NOT NULL,
  NOMBRE           varchar(120) NOT NULL,
  RESPONSABLE_TIPO varchar(12)  NOT NULL,
  ROL_ID           int          NULL,
  USUARIO_ID       int          NULL,
  CONDICION        varchar(30)  NOT NULL DEFAULT 'SIEMPRE',
  ESTADO           varchar(12)  NOT NULL DEFAULT 'PENDIENTE',  -- PENDIENTE | ACTUAL | COMPLETADO | OMITIDO | RECHAZADO
  EJECUTADO_POR    int          NULL,      -- T_USUARIOS.ID
  DECISION         varchar(12)  NULL,      -- COMPLETADO | APROBADO | RECHAZADO
  COMENTARIO       varchar(500) NULL,
  FECHA_INICIO     datetime     NULL,
  FECHA_FIN        datetime     NULL,
  CONSTRAINT PK_T_GAS_SOLICITUD_PASOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_SOL_PASOS_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID),
  CONSTRAINT UQ_T_GAS_SOL_PASOS_ORDEN UNIQUE (SOLICITUD_ID, ORDEN)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOL_PASOS_PENDIENTES')
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOL_PASOS_PENDIENTES ON dbo.T_GAS_SOLICITUD_PASOS (ESTADO, ROL_ID)
  INCLUDE (SOLICITUD_ID, ORDEN, RESPONSABLE_TIPO, USUARIO_ID);
GO

/* Historial de devoluciones para corrección (Gerencia devuelve al solicitante con comentario). */
IF OBJECT_ID('dbo.T_GAS_SOLICITUD_EVENTOS') IS NULL
CREATE TABLE dbo.T_GAS_SOLICITUD_EVENTOS (
  ID             int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID   int          NOT NULL,
  TIPO           varchar(12)  NOT NULL,      -- DEVUELTO
  PASO_ORDEN     int          NOT NULL,      -- paso desde el que se devolvio
  PASO_NOMBRE    varchar(120) NULL,
  DESTINO_ORDEN  int          NULL,          -- paso del solicitante al que volvio
  DESTINO_NOMBRE varchar(120) NULL,
  USUARIO_ID     int          NOT NULL,      -- quien devolvio
  COMENTARIO     varchar(500) NULL,
  FECHA          datetime     NOT NULL DEFAULT GETDATE(),
  CONSTRAINT PK_T_GAS_SOLICITUD_EVENTOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_EVENTOS_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID)
);
GO

/* Topes de viaticos por nivel (tabla "Auxilio de alimentacion y hospedaje"). NIVEL viene de
   T_ROLES_GASTOS_INFO (1 gerentes de proceso, 2 coordinadores, 3 auxiliares); NIVEL = 0 aplica a
   todos (tarifas de hotel). Para un ano nuevo basta insertar sus filas: se usa el ano mas reciente
   que no sea posterior al actual. */
IF OBJECT_ID('dbo.T_GAS_TOPES_VIATICOS') IS NULL
CREATE TABLE dbo.T_GAS_TOPES_VIATICOS (
  ID        int IDENTITY(1,1) NOT NULL,
  ANIO      int           NOT NULL,
  NIVEL     int           NOT NULL,     -- 0 = todos los niveles
  CONCEPTO  varchar(20)   NOT NULL,     -- DESAYUNO | ALMUERZO | CENA | HOTEL | HOTEL_DESAYUNO
  VALOR     numeric(15,2) NOT NULL,
  CONSTRAINT PK_T_GAS_TOPES_VIATICOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT UQ_T_GAS_TOPES_VIATICOS UNIQUE (ANIO, NIVEL, CONCEPTO)
);
GO
IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_TOPES_VIATICOS WHERE ANIO = 2026)
INSERT dbo.T_GAS_TOPES_VIATICOS (ANIO, NIVEL, CONCEPTO, VALOR) VALUES
  (2026, 1, 'DESAYUNO', 10000), (2026, 1, 'ALMUERZO', 31000), (2026, 1, 'CENA', 25000),   -- gerentes de proceso: 66.000/dia
  (2026, 2, 'DESAYUNO', 10000), (2026, 2, 'ALMUERZO', 25000), (2026, 2, 'CENA', 20000),   -- coordinadores: 55.000/dia
  (2026, 3, 'DESAYUNO', 10000), (2026, 3, 'ALMUERZO', 21000), (2026, 3, 'CENA', 17000),   -- auxiliares: 48.000/dia
  (2026, 0, 'HOTEL', 110000), (2026, 0, 'HOTEL_DESAYUNO', 120000);                        -- tarifa unica de hotel
GO

/* ----------------------------------------------------------------------------
   3. ARCHIVOS, COTIZACIONES Y VIATICOS
   ---------------------------------------------------------------------------- */

/* Todos los PDF. El archivo fisico va en uploads/gastos/ (fuera de acceso web directo). */
IF OBJECT_ID('dbo.T_GAS_ARCHIVOS') IS NULL
CREATE TABLE dbo.T_GAS_ARCHIVOS (
  ID              int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID    int          NOT NULL,
  PASO_ORDEN      int          NULL,
  CATEGORIA       varchar(20)  NOT NULL,   -- COTIZACION | FACTURA | LEGALIZACION | SOPORTE_PAGO | PRELIMINAR | COMPROBANTE | CONTRATO | REINTEGRO | SOPORTE_CONTAB | FORMATO_FIRMADO | FINIQUITO | DEVOLUCION_SALDO | SOPORTE_GASTO
  NOMBRE_ORIGINAL varchar(200) NOT NULL,
  RUTA            varchar(255) NOT NULL,   -- ruta en el FTP (web/gastos/archivo) o nombre del archivo dentro de uploads/gastos/
  TAMANO          int          NOT NULL,
  USUARIO_ID      int          NOT NULL,
  FECHA           datetime     NOT NULL DEFAULT getdate(),
  CONSTRAINT PK_T_GAS_ARCHIVOS PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_ARCHIVOS_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_ARCHIVOS_SOL')
  CREATE NONCLUSTERED INDEX IX_T_GAS_ARCHIVOS_SOL ON dbo.T_GAS_ARCHIVOS (SOLICITUD_ID);
GO

/* Las tres cotizaciones de un flujo de cotizacion. */
IF OBJECT_ID('dbo.T_GAS_COTIZACIONES') IS NULL
CREATE TABLE dbo.T_GAS_COTIZACIONES (
  ID           int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID int           NOT NULL,
  NUMERO       tinyint       NOT NULL,        -- 1, 2 o 3
  PROVEEDOR    varchar(150)  NULL,
  VALOR        numeric(15,2) NULL,
  ARCHIVO_ID   int           NOT NULL,
  CONSTRAINT PK_T_GAS_COTIZACIONES PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_COT_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID),
  CONSTRAINT FK_T_GAS_COT_ARCH FOREIGN KEY (ARCHIVO_ID) REFERENCES dbo.T_GAS_ARCHIVOS (ID),
  CONSTRAINT UQ_T_GAS_COT UNIQUE (SOLICITUD_ID, NUMERO)
);
GO

/* Lineas del formulario de gastos de viaje (anticipo por viaticos). */
IF OBJECT_ID('dbo.T_GAS_VIATICOS_DETALLE') IS NULL
CREATE TABLE dbo.T_GAS_VIATICOS_DETALLE (
  ID             int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID   int           NOT NULL,
  CONCEPTO       varchar(30)   NOT NULL,   -- ver GasCatalogo::conceptosViaticos()
  DESCRIPCION    varchar(200)  NULL,
  CANTIDAD       numeric(9,2)  NOT NULL,   -- dias / noches / unidades
  VALOR_UNITARIO numeric(15,2) NOT NULL,
  VALOR_TOTAL    numeric(15,2) NOT NULL,
  CONSTRAINT PK_T_GAS_VIATICOS_DETALLE PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_VIAT_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID)
);
GO

/* Lineas del formato de legalizacion de viaticos (F-FR-024). Cada gasto va en una columna del
   formato (TIPO_GASTO). Los soportes (facturas y, si hay reintegro, su comprobante) se suben en un
   solo PDF (T_GAS_ARCHIVOS, CATEGORIA = LEGALIZACION). */
IF OBJECT_ID('dbo.T_GAS_LEGALIZACION_DETALLE') IS NULL
CREATE TABLE dbo.T_GAS_LEGALIZACION_DETALLE (
  ID             int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID   int           NOT NULL,
  FECHA          date          NOT NULL,
  CENTRO_COSTO   varchar(40)   NOT NULL,
  NUM_DOCUMENTO  varchar(30)   NULL,       -- "Doc": n.o de factura o recibo
  DETALLE        varchar(200)  NOT NULL,   -- "Ciudad y detalles"
  TIPO_GASTO     varchar(12)   NOT NULL,   -- TRANSP | BUS_TAXIS | HOTEL | ALIMENT | ATENCION | GASOLINA | SERVICIOS | OTROS
  VALOR          numeric(15,2) NOT NULL,
  RETEFUENTE     numeric(15,2) NOT NULL DEFAULT 0,
  ARCHIVO_ID     int           NULL,       -- soporte propio de la fila (PDF o foto, CATEGORIA = SOPORTE_GASTO)
  CONSTRAINT PK_T_GAS_LEGALIZACION_DETALLE PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_LEGAL_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID),
  CONSTRAINT FK_T_GAS_LEGAL_ARCH FOREIGN KEY (ARCHIVO_ID) REFERENCES dbo.T_GAS_ARCHIVOS (ID)
);
GO
IF COL_LENGTH('dbo.T_GAS_LEGALIZACION_DETALLE', 'ARCHIVO_ID') IS NULL
  ALTER TABLE dbo.T_GAS_LEGALIZACION_DETALLE ADD ARCHIVO_ID int NULL;
GO

/* Reparto del valor de la factura entre centros de costo (legalizacion con factura). */
IF OBJECT_ID('dbo.T_GAS_CENTROS_SOLICITUD') IS NULL
CREATE TABLE dbo.T_GAS_CENTROS_SOLICITUD (
  ID           int IDENTITY(1,1) NOT NULL,
  SOLICITUD_ID int           NOT NULL,
  CENTRO_COSTO varchar(40)   NOT NULL,      -- T_CENTROS_COSTOS.CENTRO
  VALOR        numeric(15,2) NOT NULL,
  CONSTRAINT PK_T_GAS_CENTROS_SOLICITUD PRIMARY KEY CLUSTERED (ID),
  CONSTRAINT FK_T_GAS_CENTROS_SOL FOREIGN KEY (SOLICITUD_ID) REFERENCES dbo.T_GAS_SOLICITUDES (ID)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_CENTROS_SOL')
  CREATE NONCLUSTERED INDEX IX_T_GAS_CENTROS_SOL ON dbo.T_GAS_CENTROS_SOLICITUD (SOLICITUD_ID);
GO
/* Etapa del reparto: ANTICIPO (anticipo por factura) o LEGALIZACION (legalización con factura). */
IF COL_LENGTH('dbo.T_GAS_CENTROS_SOLICITUD', 'ETAPA') IS NULL
  ALTER TABLE dbo.T_GAS_CENTROS_SOLICITUD ADD ETAPA varchar(12) NOT NULL CONSTRAINT DF_T_GAS_CENTROS_ETAPA DEFAULT 'LEGALIZACION';
GO
/* Qué soporte es cada archivo (p. ej. «14/11/2026 · Hotel Cali» en la legalización de viáticos). */
IF COL_LENGTH('dbo.T_GAS_ARCHIVOS', 'DESCRIPCION') IS NULL
  ALTER TABLE dbo.T_GAS_ARCHIVOS ADD DESCRIPCION varchar(200) NULL;
/* Soporte (T_GAS_ARCHIVOS.ID) de cada ítem de la legalización de viáticos. */
IF COL_LENGTH('dbo.T_GAS_LEGALIZACION_DETALLE', 'ARCHIVO_ID') IS NULL
  ALTER TABLE dbo.T_GAS_LEGALIZACION_DETALLE ADD ARCHIVO_ID int NULL;
GO

/* ----------------------------------------------------------------------------
   Aprobación del jefe directo (solo viáticos).
   T_ROLES_JEFES_DIRECTOS es la tabla de la empresa (ID_ROL, ID_ROL_JEFE): un rol puede tener uno o
   varios jefes y cualquiera de ellos aprueba. Por defecto todo rol con jefe requiere su aprobación;
   T_GAS_JEFE_EXCEPCIONES guarda los roles que el administrador exceptúa (pantalla «Jefes directos»).
   ---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.T_ROLES_JEFES_DIRECTOS') IS NULL
CREATE TABLE dbo.T_ROLES_JEFES_DIRECTOS (
  ID_ROL      int,
  ID_ROL_JEFE int
);
GO
IF OBJECT_ID('dbo.T_GAS_JEFE_EXCEPCIONES') IS NULL
CREATE TABLE dbo.T_GAS_JEFE_EXCEPCIONES (
  ROL_ID     int      NOT NULL,                       -- T_ROLES.ID que se salta la aprobación del jefe
  USUARIO_ID int      NULL,                           -- quién lo configuró
  FECHA      datetime NOT NULL DEFAULT GETDATE(),
  CONSTRAINT PK_T_GAS_JEFE_EXCEPCIONES PRIMARY KEY CLUSTERED (ROL_ID)
);
GO
/* Filtro por oficina del inicio y vista por sede del gerente administrativo. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_T_GAS_SOLICITUDES_OFICINA' AND object_id = OBJECT_ID('dbo.T_GAS_SOLICITUDES'))
  CREATE NONCLUSTERED INDEX IX_T_GAS_SOLICITUDES_OFICINA ON dbo.T_GAS_SOLICITUDES (OFICINA_VENTAS);
GO

/* ----------------------------------------------------------------------------
   4. FLUJOS PREDETERMINADOS (generales, para todas las organizaciones)
   Los responsables se buscan por el titulo del rol (T_ROLES.TITULO). Si no hay
   coincidencia queda NULL y se asigna desde la pantalla "Flujos". Una solicitud
   no se puede crear mientras un paso de rol no tenga responsable.
   ---------------------------------------------------------------------------- */
DECLARE @rolGA   int = (SELECT TOP 1 ID FROM dbo.T_ROLES WHERE TITULO LIKE '%GERENCIA%ADMIN%' ORDER BY ID);
DECLARE @rolCont int = (SELECT TOP 1 ID FROM dbo.T_ROLES WHERE TITULO LIKE '%CONTAB%' ORDER BY ID);
DECLARE @rolTes  int = (SELECT TOP 1 ID FROM dbo.T_ROLES WHERE TITULO LIKE '%TESOR%' ORDER BY ID);
DECLARE @f int;

/* COTIZACION: tras autorizar la cotizacion, el solicitante decide si necesita anticipo (paso 3).
   - Con anticipo: GA aprueba el anticipo -> preliminar -> GA aprueba preliminar -> contabiliza -> paga.
   - Con preliminar (sin anticipo): preliminar -> GA aprueba preliminar -> paga -> contabiliza.
   Los pasos 7-10 existen en los dos ordenes; solo aplica el de la rama elegida (los demas se omiten). */
IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJOS WHERE TIPO='COTIZACION' AND ORGANIZACION_VENTA IS NULL AND NOMBRE='Cotizacion (general)')
BEGIN
  INSERT dbo.T_GAS_FLUJOS (TIPO, NOMBRE) VALUES ('COTIZACION', 'Cotizacion (general)');
  SET @f = SCOPE_IDENTITY();
  INSERT dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, CONDICION) VALUES
    (@f,  1, 'SUBIR_COTIZACIONES',   'Subir cotizaciones',                 'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f,  2, 'AUTORIZAR_COTIZACION', 'Autorizar cotizacion',               'ROL',         @rolGA,  'SIEMPRE'),
    (@f,  3, 'DECISION_ANTICIPO',    'Definir anticipo o preliminar',      'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f,  4, 'APROBAR',              'Aprobar anticipo',                   'ROL',         @rolGA,  'ANTICIPO_SI'),
    (@f,  5, 'MONTAR_PRELIMINAR',    'Legalización',                      'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f,  6, 'APROBAR',              'Aprobar preliminar',                 'ROL',         @rolGA,  'SIEMPRE'),
    (@f,  7, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @rolTes, 'ANTICIPO_NO'),
    (@f,  8, 'CONTABILIZAR',         'Contabilizar (en SAP)',              'ROL',         @rolCont,'ANTICIPO_NO'),
    (@f,  9, 'CONTABILIZAR',         'Contabilizar',                       'ROL',         @rolCont,'ANTICIPO_SI'),
    (@f, 10, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @rolTes, 'ANTICIPO_SI');
END

IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJOS WHERE TIPO='ANTICIPO' AND ORGANIZACION_VENTA IS NULL AND NOMBRE='Anticipo (general)')
BEGIN
  INSERT dbo.T_GAS_FLUJOS (TIPO, NOMBRE) VALUES ('ANTICIPO', 'Anticipo (general)');
  SET @f = SCOPE_IDENTITY();
  INSERT dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, CONDICION) VALUES
    (@f, 1, 'SOLICITAR_ANTICIPO',   'Solicitar anticipo',                 'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f, 2, 'APROBAR_JEFE',         'Aprobación del jefe directo',        'JEFE',        NULL,    'JEFE_VIATICOS'),
    (@f, 3, 'APROBAR',              'Aprobar anticipo',                   'ROL',         @rolGA,  'SIEMPRE'),
    (@f, 4, 'MONTAR_PRELIMINAR',    'Legalización',   'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f, 5, 'APROBAR_JEFE',         'Aprobación del jefe directo',        'JEFE',        NULL,    'JEFE_VIATICOS'),
    (@f, 6, 'APROBAR',              'Aprobar preliminar / legalizacion',  'ROL',         @rolGA,  'SIEMPRE'),
    (@f, 7, 'CONTABILIZAR',         'Contabilizar',                       'ROL',         @rolCont,'SIEMPRE'),
    (@f, 8, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @rolTes, 'SIEMPRE'),
    (@f, 9, 'PAGAR_SALDO',          'Devolver saldo al empleado',         'ROL',         @rolTes, 'SALDO_EMPLEADO');
END

IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJOS WHERE TIPO='FACTURA' AND ORGANIZACION_VENTA IS NULL AND NOMBRE='Factura (general)')
BEGIN
  INSERT dbo.T_GAS_FLUJOS (TIPO, NOMBRE) VALUES ('FACTURA', 'Factura (general)');
  SET @f = SCOPE_IDENTITY();
  INSERT dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, CONDICION) VALUES
    (@f, 1, 'MONTAR_PRELIMINAR',    'Legalización',                      'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f, 2, 'APROBAR',              'Aprobar preliminar',                 'ROL',         @rolGA,  'SIEMPRE'),
    (@f, 3, 'CONTABILIZAR',         'Contabilizar',                       'ROL',         @rolCont,'SIEMPRE'),
    (@f, 4, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @rolTes, 'SIEMPRE');
END

/* Legalización de viáticos SIN anticipo: primero el jefe directo (si el rol tiene jefe y no está exceptuado) y luego Gerencia. */
IF NOT EXISTS (SELECT 1 FROM dbo.T_GAS_FLUJOS WHERE TIPO='LEG_VIATICOS' AND ORGANIZACION_VENTA IS NULL AND NOMBRE='Legalización de viáticos (general)')
BEGIN
  INSERT dbo.T_GAS_FLUJOS (TIPO, NOMBRE) VALUES ('LEG_VIATICOS', 'Legalización de viáticos (general)');
  SET @f = SCOPE_IDENTITY();
  INSERT dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, CONDICION) VALUES
    (@f, 1, 'MONTAR_PRELIMINAR',    'Legalización de viáticos',          'SOLICITANTE', NULL,    'SIEMPRE'),
    (@f, 2, 'APROBAR_JEFE',         'Aprobación del jefe directo',        'JEFE',        NULL,    'JEFE_VIATICOS'),
    (@f, 3, 'APROBAR',              'Aprobar legalización',               'ROL',         @rolGA,  'SIEMPRE'),
    (@f, 4, 'CONTABILIZAR',         'Contabilizar',                       'ROL',         @rolCont,'SIEMPRE'),
    (@f, 5, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @rolTes, 'SIEMPRE');
END

/* MIGRACION (instalaciones anteriores). Es idempotente y no toca las solicitudes en curso
   (cada una conserva su propia copia de los pasos).
   1) La variante "Cotizacion - preliminar" se desactiva: ahora la eleccion anticipo/preliminar
      se hace dentro del flujo de cotizacion, despues de autorizar la cotizacion.
   2) Si "Cotizacion (general)" sigue con los 8 pasos originales, se reemplaza por el flujo con
      las dos ramas, conservando los roles que ya tenia asignados. Si alguien lo personalizo,
      no se toca. */
UPDATE dbo.T_GAS_FLUJOS SET ACTIVO = 0, FECHA_MODIFICACION = GETDATE()
 WHERE TIPO = 'COTIZACION' AND NOMBRE = 'Cotizacion - preliminar' AND ACTIVO = 1;

DECLARE @fg int = (SELECT TOP 1 ID FROM dbo.T_GAS_FLUJOS
                    WHERE TIPO = 'COTIZACION' AND ORGANIZACION_VENTA IS NULL AND NOMBRE = 'Cotizacion (general)');
-- Secuencia de acciones del flujo (FOR XML PATH en lugar de STRING_AGG: funciona con cualquier nivel de compatibilidad).
DECLARE @secuencia varchar(500) = STUFF((SELECT ',' + CAST(ACCION AS varchar(30))
                                           FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID = @fg ORDER BY ORDEN
                                            FOR XML PATH('')), 1, 1, '');
IF @fg IS NOT NULL
   AND @secuencia = 'SUBIR_COTIZACIONES,AUTORIZAR_COTIZACION,DECISION_ANTICIPO,APROBAR,MONTAR_PRELIMINAR,APROBAR,CONTABILIZAR,PAGAR'
BEGIN
  DECLARE @gaR int = COALESCE((SELECT ROL_ID FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID = @fg AND ORDEN = 2), @rolGA);
  DECLARE @coR int = COALESCE((SELECT ROL_ID FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID = @fg AND ORDEN = 7), @rolCont);
  DECLARE @teR int = COALESCE((SELECT ROL_ID FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID = @fg AND ORDEN = 8), @rolTes);
  DELETE FROM dbo.T_GAS_FLUJO_PASOS WHERE FLUJO_ID = @fg;
  INSERT dbo.T_GAS_FLUJO_PASOS (FLUJO_ID, ORDEN, ACCION, NOMBRE, RESPONSABLE_TIPO, ROL_ID, CONDICION) VALUES
    (@fg,  1, 'SUBIR_COTIZACIONES',   'Subir cotizaciones',                 'SOLICITANTE', NULL,  'SIEMPRE'),
    (@fg,  2, 'AUTORIZAR_COTIZACION', 'Autorizar cotizacion',               'ROL',         @gaR,  'SIEMPRE'),
    (@fg,  3, 'DECISION_ANTICIPO',    'Definir anticipo o preliminar',      'SOLICITANTE', NULL,  'SIEMPRE'),
    (@fg,  4, 'APROBAR',              'Aprobar anticipo',                   'ROL',         @gaR,  'ANTICIPO_SI'),
    (@fg,  5, 'MONTAR_PRELIMINAR',    'Legalización',                      'SOLICITANTE', NULL,  'SIEMPRE'),
    (@fg,  6, 'APROBAR',              'Aprobar preliminar',                 'ROL',         @gaR,  'SIEMPRE'),
    (@fg,  7, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @teR,  'ANTICIPO_NO'),
    (@fg,  8, 'CONTABILIZAR',         'Contabilizar (en SAP)',              'ROL',         @coR,  'ANTICIPO_NO'),
    (@fg,  9, 'CONTABILIZAR',         'Contabilizar',                       'ROL',         @coR,  'ANTICIPO_SI'),
    (@fg, 10, 'PAGAR',                'Pagar y montar comprobante',         'ROL',         @teR,  'ANTICIPO_SI');
END

/* MIGRACION: en "Anticipo (general)" original, el preliminar y su aprobacion solo aplicaban al
   anticipo por factura. Ahora tambien aplican a viaticos (alli el preliminar es la legalizacion). */
DECLARE @fa int = (SELECT TOP 1 ID FROM dbo.T_GAS_FLUJOS
                    WHERE TIPO = 'ANTICIPO' AND ORGANIZACION_VENTA IS NULL AND NOMBRE = 'Anticipo (general)');
UPDATE dbo.T_GAS_FLUJO_PASOS
   SET CONDICION = 'SIEMPRE',
       NOMBRE = CASE ORDEN WHEN 3 THEN 'Legalización' ELSE 'Aprobar preliminar / legalizacion' END
 WHERE FLUJO_ID = @fa AND ORDEN IN (3, 4) AND CONDICION = 'ANTICIPO_FACTURA'
   AND ACCION IN ('MONTAR_PRELIMINAR', 'APROBAR');
GO

# Flujos del control de gastos

Este documento describe cómo avanza una solicitud de gasto, quién participa en cada paso y
cómo se configuran los flujos por organización. Los flujos que aparecen aquí son los
**predeterminados** que crea `database/gastos.sql`; cada uno se puede cambiar desde la
pantalla **Flujos** sin tocar código.

## 1. Conceptos

| Concepto | Qué es |
|---|---|
| **Tipo de flujo** | `COTIZACION`, `ANTICIPO`, `FACTURA` o `LEG_VIATICOS` (legalización de viáticos sin anticipo). Cada tipo tiene sus propios pasos y son independientes entre sí. |
| **Paso** | Una acción con un responsable y una condición. Se ejecuta en orden. |
| **Acción** | Qué hace el paso (subir cotizaciones, aprobar, contabilizar…). Define el formulario que se muestra. |
| **Responsable** | Quién ejecuta el paso: **el solicitante**, **un rol** (`T_ROLES`) o **un usuario específico**. |
| **Condición** | Cuándo aplica el paso (siempre, solo si hay anticipo, solo si el anticipo es por viáticos…). Si no se cumple, el paso se **omite**. |
| **Alcance** | El flujo aplica a **una organización** (1000, 2000…) o a todas, y vale para todas las oficinas de esa organización. |
| **Variante** | Puede haber varios flujos activos del mismo tipo. Al crear la solicitud el usuario **elige** cuál usar; si solo hay uno, se usa directo. Un flujo de una organización con el **mismo nombre** que uno general lo reemplaza para esa organización. |

### Roles que participan

| Quién | Qué hace |
|---|---|
| **Solicitante** (cualquier usuario, departamento o rol) | Crea la solicitud, sube cotizaciones, define el anticipo y monta el preliminar. |
| **Jefe directo** | Solo viáticos (anticipo o legalización sin anticipo): aprueba antes que Gerencia administrativa (ver §10). Sale de la tabla `T_ROLES_JEFES_DIRECTOS`. |
| **Gerencia administrativa (GA)** | Autoriza cotizaciones y aprueba anticipos y preliminares. Solo ve y aprueba las solicitudes **de su oficina**. Si el solicitante es un GA, **se aprueba él mismo** (o un administrador rol 1). |
| **Contabilidad** | Contabiliza: monta el número de contabilización y, si aplica, la causación de compensación (consolidación anticipo vs. factura legalizada). Puede **devolver** la solicitud al solicitante. |
| **Tesorería** | Paga: monta el número de comprobante ZP, la fecha de pago y el comprobante en PDF. Cierra la solicitud. Puede **devolver** la solicitud al solicitante. |

> Los roles concretos (GA, Contabilidad, Tesorería) se asignan en **Flujos**, por flujo y organización.
> Al ejecutar `gastos.sql` se intentan enlazar por el título del rol (`GERENCIA…ADMIN`, `CONTAB`, `TESOR`).

### Estados

- **Solicitud:** `EN_CURSO` → `FINALIZADA` | `RECHAZADA` | `CANCELADA`.
- **Paso:** `PENDIENTE` → `ACTUAL` → `COMPLETADO` | `RECHAZADO`, o `OMITIDO` si su condición no se cumple.
- Un **rechazo** cierra la solicitud (queda `RECHAZADA` con el comentario del que rechazó).
- El **solicitante** puede cancelar mientras la solicitud siga en curso.

## 2. Flujo de COTIZACIÓN

Un solo flujo. Después de que GA autoriza la cotización, el solicitante decide **si necesita anticipo o si ya
tiene el preliminar**; según eso el flujo sigue por una de dos ramas.

```mermaid
flowchart TD
    A["1. Solicitante<br/>Sube 3 cotizaciones PDF<br/>+ proceso + ¿requiere soporte de pago?"] --> B
    B{"2. GA<br/>Autoriza cotización<br/>elige 1 de 3 + comentario"}
    B -- Rechaza --> X([Rechazada])
    B -- Autoriza --> C
    C{"3. Solicitante<br/>¿Anticipo o ya tiene el preliminar?<br/>+ datos del tercero"}
    C -- "Con anticipo: valor" --> D{"4. GA<br/>Aprueba anticipo"}
    C -- "Con preliminar: registra aquí nº, fecha,<br/>valor y factura PDF (el paso 5 queda hecho)" --> F
    D -- Rechaza --> X
    D -- Aprueba --> E
    E["5. Solicitante<br/>Monta preliminar<br/>(nº, valor, tercero, soporte de pago si aplica)"] --> F
    F{"6. GA<br/>Aprueba preliminar<br/>(valida que la factura coincida con el valor)"}
    F -- Rechaza --> X
    F -- "Aprueba · con preliminar" --> P1
    F -- "Aprueba · con anticipo" --> C1
    P1["7. Tesorería<br/>Paga + comprobante ZP"] --> C2["8. Contabilidad<br/>Contabiliza (SAP)"]
    C1["9. Contabilidad<br/>Contabiliza"] --> P2["10. Tesorería<br/>Paga + comprobante ZP"]
    C2 --> Z([Finalizada])
    P2 --> Z
```

Detalles:

- **Paso 1:** se adjunta **al menos una cotización** en PDF (hasta tres). Por cada PDF que se adjunte, el **proveedor y el valor son obligatorios**. Solo se aceptan **PDF** (extensión, firma `%PDF` y tipo MIME se validan).
- **Paso 3:** el solicitante responde «¿Necesitas anticipo?» y registra los datos del tercero (NIT, razón social, celular, correo, cargo, centro de costos; se pueden traer de `T_TERCEROS`).
  - **Sí:** indica el valor del anticipo (**por cotización**) y sigue la aprobación del anticipo (paso 4).
  - **No, ya tengo el preliminar:** registra ahí mismo el **número de preliminar, la fecha y el valor de la factura y adjunta solo la factura en PDF**. Es lo mismo que pide el paso 5, que queda como realizado, así que la solicitud pasa directo a la aprobación del preliminar por GA (paso 6). Antes de enviar, el sistema avisa a qué paso se pasa y cuáles se omiten.
- **Paso 4:** solo si hay anticipo (`ANTICIPO_SI`); si no, se omite.
- **Paso 5 (solo con anticipo):** número de preliminar, fecha y valor de la factura, factura en PDF (obligatoria) y el soporte de pago si en el paso 1 se marcó *requiere soporte de pago*. Los datos del tercero llegan prellenados con los del paso 3.
- **Paso 6:** GA valida que la factura corresponda al valor aplicado antes de que se pague.
- **Pasos 7 a 10:** el orden final depende de la rama. **Con preliminar** (`ANTICIPO_NO`): primero paga Tesorería (7) y luego contabiliza Contabilidad (8). **Con anticipo** (`ANTICIPO_SI`): primero contabiliza Contabilidad (9) y luego paga Tesorería (10). Los pasos de la otra rama aparecen como «No aplica». El orden de cada rama se puede cambiar en **Flujos**.

## 3. Flujo de ANTICIPO

Hay dos variantes, según el tipo de anticipo que elija el solicitante en el paso 1.

```mermaid
flowchart TD
    A["1. Solicitante<br/>Solicita anticipo + datos del tercero<br/>tipo: FACTURA o VIÁTICOS"] --> B
    B{"2. GA<br/>Aprueba anticipo"}
    B -- Rechaza --> X([Rechazada])
    B -- Aprueba --> C
    C["3. Solicitante<br/>Monta preliminar<br/>(factura, o legalización F-FR-024 si es viáticos)"] --> D
    D{"4. GA<br/>Aprueba preliminar"}
    D -- Rechaza --> X
    D -- Aprueba --> E
    E["5. Contabilidad<br/>Contabiliza"] --> F
    F["6. Tesorería<br/>Paga + comprobante ZP"] --> G
    G{"¿La legalización de viáticos dejó<br/>saldo a favor del empleado?"}
    G -- No --> Z([Finalizada])
    G -- Sí --> H["7. Tesorería<br/>Devuelve el saldo al empleado<br/>(comprobante, fecha y soporte)"] --> Z
```

- **Códigos de los formatos de viáticos** según la organización de la solicitud (`GasConfig::$FORMATOS_VIATICOS`):

  | Organización | Solicitud de anticipo de viáticos | Legalización de solicitud de anticipo de viáticos |
  |---|---|---|
  | 2000 (y las que no estén configuradas) | **F-FR-023** | **F-FR-024** |
  | 1000 | **F-FR-0137** | **F-FR-0138** |

- **Soporte de pago:** al solicitar el anticipo (y en toda solicitud) se indica **si requiere soporte de pago**. Tesorería solo ve el apartado para subirlo, y es obligatorio, si se respondió «Sí».
- **Devolución del saldo al empleado (paso 7, `PAGAR_SALDO`, condición `SALDO_EMPLEADO`):** si la legalización de viáticos deja **saldo a favor del empleado**, después del cruce (compensación) de Contabilidad la solicitud pasa a Tesorería, que evidencia la devolución: número de comprobante, fecha y soporte de la transferencia (obligatorio). Solo entonces finaliza. Si no hay saldo a favor del empleado, el paso se omite y la solicitud finaliza tras el cruce.

- **Por factura:** el solicitante indica el **valor** del anticipo. Después debe montar el preliminar (pasos 3 y 4, condición `ANTICIPO_FACTURA`).
- **Por viáticos:** se diligencia el **formato de solicitud de anticipo de viáticos (F-FR-023 / F-FR-0137)**, que se abre en un **modal** con el diseño del formato impreso:
  - fecha y dependencia;
  - datos de quien solicita (prellenados con los del usuario);
  - motivo de la solicitud y fechas de salida y de regreso;
  - valor presupuestado por concepto y total solicitado;
  - autorización de descuento (art. 150 y 151 CST);
  - **firma del solicitante**: el botón **«Imprimir formato»** imprime el formato con lo diligenciado y la línea de firma.

  El solicitante debe adjuntar, además, **el formato impreso y firmado** y **el finiquito** (PDF o imagen; los dos son obligatorios). Si la solicitud se le devuelve para corrección, no tiene que volver a subirlos.

  Validaciones:
  - la salida no puede ser anterior a hoy y el regreso no puede ser anterior a la salida;
  - «Otros» con valor exige decir cuál;
  - el total debe ser mayor que cero;
  - la autorización es obligatoria.

  El total se recalcula en el servidor.
- **Legalización (viáticos):** en el paso del preliminar, en lugar de la factura y el número de preliminar se diligencia el **formato de legalización (F-FR-024 / F-FR-0138)**, también en un modal con el diseño del formato:
  - filas con fecha, centro de costo, doc y ciudad y detalles;
  - un valor en una o más columnas (Transp, Bus/taxis, Hotel, Aliment, Atención, Gasolina, Servicios, Otros) y el total diario de la fila;
  - una columna **Soporte** por ítem: cada gasto lleva su propio soporte (factura o recibo, PDF o imagen), obligatorio. Al corregir una devolución se conserva el soporte anterior si no se cambia;
  - si el saldo es a favor de la empresa, el comprobante de la transferencia se adjunta aparte.

  El sistema calcula:
  - **retefuente descontada:** 2,5 % de cada valor de hotel o alimentación superior a $110.000;
  - **total cuenta de gastos** = suma − retefuente;
  - **saldo A/F** = suma recibida − total cuenta de gastos. Si es positivo, el saldo es a favor de DF Roma; si es negativo, a favor del empleado.

  Validaciones:
  - cada fecha debe estar dentro del viaje (se admite un día antes y uno después) y no puede ser futura;
  - cada fila necesita detalle y al menos un valor.

  Si pasaron más de 30 días desde el regreso, se muestra una advertencia.

  Solo el solicitante diligencia estos formatos. Gerencia administrativa y los administradores los abren con **«Ver formato»** en solo lectura y, si no aprueban, deben dejar la observación.
- **Topes de viáticos por nivel:** el nivel del solicitante sale de `T_ROLES_GASTOS_INFO` (1 gerentes de proceso, 2 coordinadores, 3 auxiliares). Los valores (desayuno, almuerzo, cena y tarifa única de hotel) están en `T_GAS_TOPES_VIATICOS`, por año. Los topes **advierten, no bloquean**:
  - en el formato de solicitud se muestra la tabla del nivel y se avisa si la alimentación supera *días × tope diario*; si se presupuesta hospedaje, se recuerda que la empresa paga directamente los hoteles y se avisa si supera *noches × tarifa única*;
  - en el de legalización se avisa por cada día en que la alimentación supera el tope diario y por cada hotel sobre la tarifa por noche;
  - Gerencia ve los mismos avisos en el detalle para aprobar o devolver.
- **Anticipo por factura:** el valor del anticipo se reparte entre uno o más **centros de costo** (la suma = valor del anticipo).
- **Cargo** en el formato de solicitud de viáticos: es el **nombre del rol** del solicitante (no se edita).
- **Legalización con factura:** además del número de preliminar (**solo números, máximo 10 dígitos**), la **fecha de factura**, el valor y la factura en PDF, se indica:
  - **de dónde sale el pago**: la empresa por defecto (**Roma** en la org. 2000, **MULTIDROGAS** en la 1000; `GasConfig::$NOMBRE_EMPRESA`), **Fondo** o **Nota** (con su número) o **Tarjeta** (con los **últimos 4 dígitos**, el **titular** y el **banco**). Tesorería lo ve al pagar;
  - **centros de costo**: el valor de la factura se reparte entre uno o más centros (botón **«+ Agregar centro de costo»**); la suma debe ser igual al valor de la factura. Se guarda en `T_GAS_CENTROS_SOLICITUD` (`ETAPA` = `ANTICIPO` o `LEGALIZACION`).
- Los selects de **centro de costo** usan **Select2** (con buscador).
- Al revisar una solicitud, cada adjunto lleva una **etiqueta** que dice qué soporte es (Factura, Contrato, Finiquito, «Soporte del gasto: 14/11/2026 · Hotel Cali»…).

Los valores (tope y tasa de retefuente, días de plazo) se configuran en `GasConfig`.

## 4. Legalización de viáticos sin anticipo (tipo LEG_VIATICOS)

Es un tipo aparte de «Factura» (que sigue igual). Es la legalización directa de un viaje que ya se hizo, **sin haber pedido anticipo**. Solo sirve para viáticos y se
legaliza con el **formato de legalización de viáticos** (F-FR-024 / F-FR-0138, ver §3); el anticipo es cero, así que
todo lo legalizado queda como **saldo a favor del empleado**. **Primero la aprueba el jefe directo del solicitante (si su rol tiene jefe y no está exceptuado; ver §10) y luego Gerencia administrativa.**

```mermaid
flowchart TD
    A["1. Solicitante<br/>Legalización de viáticos (F-FR-024 / F-FR-0138)<br/>+ quién viajó, motivo y fechas del viaje"] --> B
    B{"2. GA<br/>Aprueba la legalización"}
    B -- Rechaza --> X([Rechazada])
    B -- Aprueba --> C
    C["3. Contabilidad<br/>Contabiliza"] --> D
    D["4. Tesorería<br/>Paga al empleado + comprobante ZP"] --> Z([Finalizada])
```

- Al crearla, el solicitante elige la **oficina** (como en toda solicitud).
- Además del formato, el solicitante registra sus datos (nombre, C.C., celular, correo), el **motivo y lugar del viaje**,
  las **fechas de salida y regreso** (el viaje ya debe haber comenzado) y el departamento o proceso.
- Los pasos se configuran en **Flujos**, como en los demás tipos.

## 5. Armar o cambiar un flujo

En **Flujos** (solo roles administradores) se puede:

1. Crear un flujo nuevo o editar uno existente.
2. Elegir el **tipo**, el **nombre** (identifica la variante) y la **organización** (1000, 2000 o todas).
3. Agregar, quitar y **reordenar** pasos.
4. Por paso: elegir la **acción**, ponerle nombre, decidir **quién lo ejecuta** (solicitante, rol o usuario) y **cuándo aplica**.

Reglas:

- El **nombre** no puede repetirse dentro del mismo tipo y organización. Puede haber varias variantes activas del mismo tipo.
- El primer paso debe ser del solicitante (es quien arranca la solicitud).
- Una solicitud **no se puede crear** si su flujo tiene pasos de rol/usuario sin responsable.
- Al crear una solicitud, los pasos se **copian** (`T_GAS_SOLICITUD_PASOS`): cambiar un flujo después **no altera** las solicitudes que ya están en curso.

### Acciones disponibles

| Acción | Ejecuta (sugerido) | Qué registra |
|---|---|---|
| `SUBIR_COTIZACIONES` | Solicitante | 3 PDF, proceso, ¿requiere soporte de pago? |
| `AUTORIZAR_COTIZACION` | Rol (o cualquier administrador, salvo el solicitante) | Cotización elegida, o devolución / rechazo; el comentario es opcional |
| `DECISION_ANTICIPO` | Solicitante | ¿Anticipo? (valor + tercero con centro de costos, select de `T_CENTROS_COSTOS`) o **Legalizar**: el preliminar, la factura, el reparto por centros de costo y, si hay, el contrato (deja hecho el paso «Legalización») |
| `SOLICITAR_ANTICIPO` | Solicitante | Tipo (factura/viáticos), ¿requiere soporte de pago?, valor o formato de solicitud de anticipo de viáticos (F-FR-023 / F-FR-0137) con el formato impreso y firmado y el finiquito (obligatorios), tercero |
| `MONTAR_PRELIMINAR` («Legalización») | Solicitante | ¿Requiere soporte de pago? (si no se preguntó antes), nº de preliminar, fecha y valor de la factura, reparto por **centros de costo** (uno o más, la suma = valor de la factura), de dónde sale el pago (**Roma** por defecto, **Fondo** o **Nota** con su número, **Tarjeta** con últimos 4 dígitos, titular y banco), tercero, factura PDF, contrato u otro documento (opcional). En viáticos: F-FR-024 / F-FR-0138 + PDF de soportes + comprobante de la transferencia si el saldo es a favor de la empresa |
| `APROBAR` | Rol (o cualquier administrador, salvo el solicitante) | Aprobar, devolver o rechazar; el comentario es opcional (sirve para anticipos y legalizaciones) |
| `APROBAR_JEFE` («Aprobación del jefe directo») | El jefe directo del solicitante (responsable `JEFE`) | Solo anticipos por viáticos, antes de Gerencia: aprobar, devolver o rechazar. Condición `JEFE_VIATICOS`. Ver §10 |
| `CONTABILIZAR` | Rol | Completar el paso o **devolver al solicitante** (motivo obligatorio). Nº de contabilización (solo números, máx. 10 dígitos). Si la solicitud ya tiene número, el paso es la **compensación**: el nº de compensación viene por defecto con el de contabilización. Soporte opcional: archivo o pantallazo pegado (Ctrl+V) |
| `PAGAR` | Rol | Completar el paso o **devolver al solicitante** (motivo obligatorio). Nº comprobante ZP, fecha de pago y, **solo si el solicitante indicó que requiere soporte de pago**, el soporte (PDF o imagen; se puede pegar un pantallazo con Ctrl+V) |
| `PAGAR_SALDO` («Devolver saldo al empleado») | Rol (Tesorería) | Solo flujos de anticipo, con la condición `SALDO_EMPLEADO`, después de la compensación: nº del comprobante, fecha y soporte de la devolución al empleado (obligatorio) |

### Condiciones disponibles

`SIEMPRE`, `ANTICIPO_SI`, `ANTICIPO_NO`, `ANTICIPO_FACTURA`, `ANTICIPO_VIATICOS`, `ANTICIPO_COTIZACION`,
`SALDO_EMPLEADO` (la legalización de viáticos dejó saldo a favor del empleado; también en la legalización sin anticipo),
`JEFE_VIATICOS` (anticipo por viáticos de un solicitante cuyo rol tiene jefe directo y no fue exceptuado por el administrador).

Para agregar una **acción nueva** hay que sumar su entrada en `GasCatalogo::acciones()`, un manejador
`hNombreAccion()` en `GasMotor` y su formulario en `lib/js/gastos/pasos.js` (`Pasos.FORMS`).
`php tests/logica.php` verifica que cada acción del catálogo tenga manejador; `php tests/motor.php` recorre flujos
completos con una base de datos simulada (anticipo de viáticos con y sin saldo a favor del empleado, factura con tarjeta y
varios centros de costo, cotización que legaliza directo).

## 6. Historial

La pestaña **Historial** (con su descarga a Excel) está disponible para todos los roles:

- los **administradores y los gerentes administrativos** ven todas las solicitudes (de todas las oficinas);
- los **demás roles** ven las que **solicitaron**, las de sus **subordinados** (si son jefe directo según `T_ROLES_JEFES_DIRECTOS`) y aquellas en las que
  **intervinieron** (ejecutaron un paso: aprobaron, contabilizaron, pagaron… o la devolvieron para corrección).

Las tablas muestran la **oficina** de cada solicitud, y las pestañas «Por atender» y «Mis solicitudes» llevan una insignia con cuántas hay
(las mías que siguen en curso). La limitación por sede del gerente administrativo aplica a lo que atiende («Por atender», tarjetas), no al historial.

## 7. Oficina y sede

- Toda solicitud se crea eligiendo la **oficina** (lista de `T_OFICINAS_VENTAS` de la organización del usuario; por defecto la suya).
- En el inicio hay un filtro por **oficina** (con su etiqueta) junto al de tipo; ya no existe el filtro por paso actual.
- El **gerente administrativo** solo ve, aprueba y exporta las solicitudes **de su oficina** (y las que él mismo hizo). El administrador
  total (rol de `GasConfig::$ROLES_ADMIN`, p. ej. el 1) ve todas.

## 8. Autoaprobación del gerente administrativo

Cuando el solicitante es un gerente administrativo, la aprobación de Gerencia la hace **él mismo** (o un administrador rol 1); ningún otro
gerente la aprueba. Las demás aprobaciones (Contabilidad, Tesorería) siguen igual.

## 9. Devolver desde Contabilidad y Tesorería

Además de completar su paso, Contabilidad y Tesorería (también «Devolver saldo al empleado») pueden **devolver la solicitud**: va **directo al
solicitante** (con el motivo, obligatorio), que debe montar todo de nuevo; los pasos posteriores se repiten, así que Gerencia administrativa
vuelve a aprobar. Se borran el número de contabilización, el de compensación y el pago registrados, para que la nueva vuelta empiece de cero.

## 10. Aprobación del jefe directo (viáticos)

Antes de que Gerencia administrativa apruebe un **anticipo por viáticos** (la solicitud y su legalización) o una **legalización de viáticos sin
anticipo**, debe aprobarlo el **jefe directo** del solicitante (p. ej. a un coordinador comercial lo aprueba el gerente de ventas).

- Los jefes salen de `T_ROLES_JEFES_DIRECTOS (ID_ROL, ID_ROL_JEFE)`. Un rol puede tener **uno o varios jefes**: a todos les aparece la
  solicitud en «Por atender» y **cualquiera** puede aprobar (el administrador rol 1 puede suplirlos).
- Por defecto todo rol con jefe requiere esa aprobación. En el menú **Jefes directos** (solo administradores) se desmarcan los roles que
  deben saltársela (tabla `T_GAS_JEFE_EXCEPCIONES`).
- El paso es `APROBAR_JEFE` (responsable «El jefe directo del solicitante», condición `JEFE_VIATICOS`) y va justo antes de cada
  aprobación de Gerencia. `database/migracion_jefe_oficina.sql` lo agrega a los flujos de anticipo y `database/migracion_jefe_legalizacion.sql` a los de legalización sin anticipo; también se
  puede agregar a mano en **Flujos**. Si el rol no tiene jefe, no es viáticos o fue exceptuado, el paso se omite solo.
- El jefe puede aprobar, **devolver** (vuelve al solicitante) o rechazar.

## 11. Supuestos que conviene confirmar

- **Formulario de gastos de viaje:** las líneas son *concepto / descripción / cantidad / valor unitario*
  con los conceptos de `GasCatalogo::conceptosViaticos()`. Ajustar si el formato oficial pide otros campos.
- **Anticipo en el flujo de cotización:** se asume que, tras aprobar el anticipo, el solicitante monta el
  preliminar y todo se contabiliza y paga al final (como se describió). Si tesorería debe pagar el
  anticipo antes, se agrega un paso `PAGAR` con condición `ANTICIPO_SI` desde **Flujos**.
- **Rechazo:** cierra la solicitud. Si se prefiere "devolver al solicitante para corregir", es un cambio puntual en `GasMotor::ejecutar`.
- **Soporte de pago:** toda solicitud indica si lo requiere (en el primer paso; en el flujo de factura, en la legalización).
  Lo sube **Tesorería al pagar**, y solo si se respondió «Sí». Las solicitudes antiguas sin respuesta lo muestran como opcional.

## Borradores, recorrido y vista de equipo

- **Borrador:** al elegir el tipo de solicitud se abre un *borrador* (estado `BORRADOR`): sin código, sin notificaciones y visible solo para su dueño en la pestaña **Borradores**. La solicitud se registra —recibe su código consecutivo (`COT-000001`…), pasa a `EN_CURSO` y se avisa a quien sigue— cuando el solicitante completa el primer paso y pulsa **Enviar**. «Descartar borrador» lo borra sin dejar rastro. Los borradores abandonados se limpian con `database/limpiar_borradores.sql` (tarea programada).
- **Registro de actividad:** `T_GAS_SOLICITUD_LOG` guarda, sin borrarse nunca, cada envío, aprobación, rechazo, devolución y cancelación con su autor y el paso. Las devoluciones reinician los pasos de la solicitud, pero este registro conserva el historial real.
- **Tiempos en días hábiles:** `dbo.FN_GAS_MIN_HABILES` no cuenta sábados, domingos ni los festivos de `T_FESTIVOS.FECHA`. Se usa en el dashboard, el recorrido y la vista de equipo. Hay que mantener `T_FESTIVOS` al día cada año.
- **Historial con «quién intervino»:** administradores y Gerencia ven quién atendió en Jefe directo (ventas, solo viáticos), Contabilidad y Tesorería; un usuario de Contabilidad o Tesorería ve solo su área; los demás ven únicamente «Mi intervención». El filtrado se hace en el servidor.
- **Ver recorrido:** línea de tiempo con quién intervino, cuándo y cuánto tardó cada paso, y qué paso está esperando.
- **Mi equipo:** cada jefe directo ve a las personas de su área (los roles que lo tienen como jefe en `T_ROLES_JEFES_DIRECTOS`, un solo nivel): solicitudes, pasos atendidos, pendientes y tiempos de respuesta, con el detalle de cada persona.

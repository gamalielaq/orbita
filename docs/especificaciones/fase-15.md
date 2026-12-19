# Fase 15 — Workspaces independientes

## Uso

«Espacios de trabajo» se abre al pasar el puntero por el selector superior, al pulsarlo o desde el acceso lateral. Seleccionar una tarjeta cambia el lienzo y cierra el panel. Escape y el clic exterior lo cierran sin crear espacios. Los favoritos guardados se muestran y pueden filtrarse; su marcado/desmarcado y la eliminación se realizan únicamente desde «Administrar espacios», accesible en el pie del selector.

«Nuevo espacio» abre el creador existente para elegir una carpeta local, comenzar en blanco o reutilizar un proyecto registrado disponible. La búsqueda del creador filtra proyectos por nombre/ruta. Clonación y accesos de favoritos/recientes de **proyectos** siguen como no disponibles; son distintos de los favoritos/recientes reales de **espacios** del selector superior.

- **Abrir carpeta local** solicita una carpeta local existente con el selector nativo. Cancelar conserva el espacio activo. Al aceptar se reutiliza el proyecto de esa ruta canónica o se registra mediante el token de selección existente. El nuevo espacio se activa con ese proyecto y el directorio inicial de sus terminales, respetando la política del perfil elegido. Las terminales se abren bajo demanda.
- **Comenzar desde un lienzo en blanco** activa un lienzo vacío sin proyecto y sin pedir nombre.
- **Proyectos registrados** crea un espacio con ese proyecto sin repetir la selección de carpeta. `/` enfoca la búsqueda; las flechas navegan entre búsqueda y proyectos habilitados; Enter sobre la búsqueda abre el primer resultado disponible. Las flechas sobre otros controles conservan su comportamiento normal.

La barra y la lista muestran el **nombre guardado del espacio**, también cuando está asociado a una carpeta, por decisión expresa al incorporar el administrador. Crear desde una carpeta sigue proponiendo su nombre; los espacios nuevos sin proyecto se llaman «Espacio en blanco». Los nombres repetidos se distinguen visualmente con un ordinal sin alterar los datos anteriores. Renombrar un espacio no cambia nombres/rutas de proyectos ni carpetas físicas. Se conserva el máximo de 16 espacios. Si hay una carpeta pendiente en el formulario de Proyectos, debe completarse o cancelarse para no revocar su selección.

La selección de directorio incluye la huella local que ya usa el registro, si el sistema la ofrece. Se compara al reutilizar una carpeta para detectar una sustitución. Los dos archivos conservan ciclos de guardado independientes. Si se registra el proyecto pero falla la escritura del espacio, el registro se conserva para reintentarlo.

Al volver a un workspace durante la misma ejecución, sus terminales siguen siendo las mismas. Tras cerrar y volver a abrir Órbita se restaura el espacio activo con PTY nuevas; los demás se restauran al visitarlos. El layout no guarda salida, procesos ni comandos para repetir.

## Persistencia y ciclo de vida

- `workspace-collection.cts` valida el catálogo v2 `workspaces.json`, con respaldo `.bak`. Cada entrada contiene un layout v1. Si el catálogo no existe, se importa el layout anterior y su selección de proyecto; `workspace.json` queda intacto. El catálogo se crea con la primera modificación. Un esquema futuro bloquea la escritura; una copia recuperada se usa en solo lectura.
- `workspace-ipc.cts` valida el documento y serializa escritura, confirmación de baja y guardado final. El guardado ordinario no puede omitir workspaces existentes. Tras quitar uno, se cierran sus sesiones y se reconcilian sus asociaciones. El almacenamiento del catálogo y el registro de proyectos siguen siendo archivos independientes.
- En Main, las sesiones y la configuración de terminal terminada se vinculan por workspace y marco. El renderer mantiene montados los espacios visitados, y los oculta e inertiza al alternar. xterm sigue consumiendo y confirmando salida; el espacio oculto no recibe foco ni recalcula su cuadrícula hasta volver a activarse. El portal nativo y los botones del selector consumen los tokens de Órbita y `IconButton` de la API pública de Orbita UI.

### Contención al guardar en Windows

El guardado de la colección sincroniza cada temporal una sola vez. Si el reemplazo por rename devuelve EBUSY o EPERM en Windows, reutiliza el mismo temporal y reintenta tras 20, 40, 80 y 160 ms. Antes de cada intento compara el catálogo y el respaldo con el contenido esperado para esa etapa. Una diferencia, corrupción o versión futura cancela la escritura. Las comprobaciones y el rename son operaciones distintas y no constituyen un bloqueo entre procesos. No se reintentan errores de escritura, sincronización ni falta de espacio.

Actualizar un espacio modifica el estado en memoria antes de programar el guardado. El cierre recoge ese estado aunque falte el debounce de 350 ms. Main serializa el guardado final y rechaza omisiones o reincorporaciones de espacios eliminados. El cierre dispone de 4 s frente a 600 ms de espera programada máxima por guardado de ambos archivos. La cola y la latencia del sistema de archivos pueden exceder ese margen.

## Evidencia histórica en Windows x64 (antes del selector simplificado)

- `npm run build`: Angular, Orbita UI, Main y Preload estrictos. Suite Node conjunta: **32/32** (proyectos, Git, migración/recuperación, persistencia, geometría y cwd).
- `npm run test:workspaces:desktop`: migra un fixture v0.1, abre dos PTY, comprueba salida del proceso mientras su espacio está oculto, alterna repetidamente, conserva IDs, cámara, panel y foco, renombra, cancela y confirma la baja, y reabre con PTY nuevas. El adaptador de confirmación del test es inyectado; no automatiza el diálogo nativo. Muestra de dos PTY: **404 MiB RSS agregados de Electron**, sin contar shells; captura puntual de CPU **0,0 %** en reposo, no una media sostenida.
- Pasaron las regresiones de proyectos/Git, smoke, cuatro PTY, directorios, persistencia en tres procesos y portapapeles (PowerShell, OpenCode, Codex, Pi). El primer intento de persistencia aún observaba el archivo legado; el runner, actualizado para `workspaces.json`, verificó guardado, reapertura y reparación. Un primer test de la cámara leyó antes del repintado; ahora espera el cambio antes de comparar.

Pendientes para validación integral: matriz de 1/4/8 terminales con muestreo sostenido, DPI/diálogo nativo manual y ejecución del candidato empaquetado, sin tocar la instalación existente.

## Adaptación del panel de creación

La referencia original de creación, anterior contenido de `docs/template/code.html`, define un modal de 780px, cabecera de título/subtítulo, Escape/X y retorno al selector, dos columnas 5:7, tarjetas de apertura y clonación deshabilitada, búsqueda/catálogo y pie de navegación. El HTML de esa ruta se reemplazó posteriormente para otras adaptaciones; esta sección describe la referencia de creación original. El creador conserva su adaptación: en ventanas estrechas pasa a una columna; el scroll y la cabecera sticky conservan el acceso a los controles. Se usan los tokens actuales y fuentes/iconos locales, incluidos sus equivalentes claros.

`ModalPanelDirective` centraliza el ciclo nativo y el retorno de foco; `PanelHeader` es presentación opcional, con cierre conectado a la directiva. Se conserva la funcionalidad de carpeta/lienzo y los cambios locales de búsqueda/proyectos registrados. [Evaluación de infraestructura](../arquitectura/orbita-ui.md#creación-de-espacios-y-ciclo-modal--2026-12-18).

El ajuste inicial del creador pasó build estricto, Orbita UI 25/25, consumo APF local y recorrido de Electron con cierre 0 antes de recibir el nuevo alcance del selector. Esos resultados no validan los cambios posteriores de Favoritos/Recientes. No se generó ejecutable ni instalador. La aceptación visual humana, lectores de pantalla y DPI/multimonitor físicos siguen pendientes.

## Selector expandido: Favoritos y Recientes

Referencia: `docs/template/stitch_rbita_spatial_developer_workspace (1)/code.html`. Se conserva la apertura desde el selector superior existente, el Popover conectado de Orbita UI y el creador modal. Dimensiones preferidas **580 × 640 px**, radio de 20px, padding de 12px, dos columnas con gap de 8px, cabecera con filtros y búsqueda, scroll únicamente del contenido y pie fijo. El viewport limita el tamaño; en estrecho los controles se envuelven y las tarjetas pasan a una columna. Superficies, acento, Geist/Geist Mono e iconos proceden de los recursos y tokens actuales.

### Comportamiento acordado

- **Favoritos:** espacios reales ya guardados como favoritos, ordenados A–Z. El selector conserva su presentación y filtro, pero no ofrece estrellas interactivas ni permite marcar/desmarcar. Esa gestión está en «Administrar espacios»; los datos existentes se conservan.
- **Recientes:** los dos últimos espacios abiertos que no son favoritos, en orden de última apertura. Se registra la apertura efectiva al iniciar Órbita, crear o cambiar de espacio, conservando el favorito guardado.
- **Todos los espacios:** los restantes, A–Z. Cada espacio aparece una sola vez en el panel. Los espacios antiguos sin fecha no reciben un historial inventado.
- **Todos / Activos / Favoritos:** filtros operativos combinables con búsqueda por nombre y directorio. «Activos» cuenta espacios con al menos una sesión de terminal viva, independientemente del espacio seleccionado. El check señala el espacio seleccionado; los indicadores y contadores de sesiones son reales.
- **Nuevo espacio:** mantiene el flujo de creación actual y el límite existente de 16 espacios. No se amplía a los 24 datos ficticios de la referencia.
- **Administrar espacios:** abre el administrador modal existente en el mismo documento. Cierra el Popover y conserva el selector superior como destino de retorno de foco.

### Datos y compatibilidad

`WorkspaceEntry.navigation` es opcional y contiene `{ favorite: boolean, lastOpenedAt: number | null }`. Ausente significa sin favorito y fecha desconocida. Core valida estructura, campos permitidos, booleano y timestamp entero no negativo dentro del rango de Date, partiendo de `unknown`. El catálogo IPC sigue en v2 y las columnas SQLite existentes guardan el JSON validado, sin nueva tabla, dependencia, canal ni cambio de esquema SQL.

Se reutilizan el guardado serializado, debounce, guardado final y detección de modificaciones externas. En modo de solo lectura se puede seleccionar, pero no modificar favoritos ni persistir metadatos nuevos. Los JSON anteriores se conservan y sus entradas siguen siendo legibles; no se prometen lecturas de la extensión opcional desde builds antiguos con validadores cerrados.

### Incorporación de Administrar espacios

- [x] Implementar la pantalla de **Administrar espacios** y habilitar el botón del selector, con validación de ejecución pendiente.
- [x] Incorporar allí el **marcado y desmarcado de favoritos**, retirado del selector por indicación expresa. Reutiliza `navigation.favorite`, conservando la última apertura.
- [x] Incorporar allí la **eliminación de espacios**, retirada del selector por indicación expresa. Reutiliza el flujo de confirmación y baja por ID, con aviso y cierre selectivo de sesiones. No elimina archivos físicos del proyecto.
- [ ] Adaptar posteriormente los recorridos automatizados que aún esperan el selector de una columna y la X de eliminación.

### Estado de verificación de este ajuste

Por solicitud expresa, **no se ejecutaron pruebas, compilaciones ni validaciones automatizadas para el selector expandido y su persistencia de navegación**. Quedan pendientes comprobación visual/interactiva, reinicio con favoritos/recientes, compatibilidad de catálogos y regresiones de sesiones. La evidencia del creador y las capturas anteriores no corresponden a este selector nuevo.

## Administrador de espacios

Referencia usada para el administrador: contenido anterior de `docs/template/code.html`, «Administrar espacios de trabajo». Modal centrado de **860 × 640 px**, radio de 20px, encabezado con icono/título/contador/Nuevo espacio/Esc/X, barra de búsqueda y filtros, cuerpo 7:5 con lista e inspector y acciones inferiores. Reutiliza los colores semánticos actuales, Geist/Geist Mono y los iconos locales. El viewport limita sus dimensiones; por debajo de 800px las columnas se apilan con scroll. No se copian los proyectos/contadores ficticios ni se cargan los CDN de la referencia.

### Acciones y estados

- Abrir el administrador inspecciona inicialmente el espacio activo. Elegir una fila **solo cambia el inspector**, no activa otro espacio ni altera sus procesos. «Actual» identifica al espacio activo; el borde de selección identifica la fila inspeccionada.
- Búsqueda por nombre/ruta y atajo `/` fuera de campos editables. Filtros **Todos / Favoritos / Activos / Sin actividad** con cantidades reales; Activos significa al menos una sesión viva y Sin actividad significa cero. Orden visual **Recientes / A–Z / Favoritos**, sin reordenar ni reescribir el catálogo por cambiar el selector de orden.
- El número de proyectos procede del proyecto raíz y de las asociaciones de terminales conocidas, deduplicados por ID; las sesiones proceden del contador vivo existente y el último uso del metadato de apertura.
- **Nombre del espacio:** edición de 1–120 caracteres sin caracteres de control. «Guardar cambios» actualiza `layout.name` y ese nombre se refleja en cabecera, selector, estado vacío y administrador. Los duplicados mantienen la desambiguación visual. No modifica el registro ni el filesystem del proyecto.
- **Favoritos:** las estrellas de las filas guardan inmediatamente el favorito de esa fila mediante el catálogo. El interruptor del inspector pertenece al borrador y se aplica con «Guardar cambios». Ambos usan la misma operación de `WorkspaceCollectionService`; el selector superior sigue sin controles de marcado.
- **Abrir al iniciar Órbita:** reutiliza `Settings.workspace.startupId`. Solo hay un espacio preferido; habilitar otro lo sustituye. Deshabilitar el elegido vuelve a la política existente del último espacio activo. Restaura la distribución, con procesos nuevos y arranque explícito de perfiles/agentes personalizados según las políticas vigentes.
- **Eliminar:** disponible en la fila y en el inspector a través del mismo método. Pide la confirmación nativa existente de Main, conserva la opción Cancelar y exige mantener al menos un espacio. Si se elimina el activo, se selecciona el siguiente del catálogo según la lógica existente y se registra su apertura. Si el eliminado era el preferido de inicio, se intenta limpiar esa preferencia; un fallo se informa y la selección inexistente se ignora al reiniciar.
- **Nuevo espacio:** cierra el administrador y abre el creador actual a través de su controlador existente, sin duplicarlo. El regreso del creador sigue llevando al selector de espacios.

El inspector mantiene un borrador. Antes de cambiar de fila, crear, eliminar o usar una estrella de fila con cambios pendientes, se solicita guardar o **Descartar**. La X/Escape descartan únicamente el borrador no guardado y devuelven el foco al selector superior; el clic exterior cierra solo si no hay borrador pendiente. Durante guardado/eliminación se bloquean acciones y cierre para no repetir solicitudes ni perder el resultado.

### Responsabilidades y persistencia

`features/workspaces/workspace-manager.{ts,html,scss}` contiene presentación, filtros y borrador del administrador. `ApplicationShell` lo compone y coordina su apertura con `WorkspaceSwitcher`. `workspace/workspace-presentation.ts` comparte únicamente la etiqueta temporal de último uso entre ambas vistas.

`ModalPanelDirective` sigue siendo la única responsable de showModal/close, Escape, descarte exterior, estado y retorno de foco. El administrador usa un encabezado nativo personalizado para reproducir título/contador y acciones; su X llama a la misma directiva. No se amplía Orbita UI ni se cambia el encabezado de otros paneles.

`WorkspaceCollectionService.updateDetails` guarda nombre/favorito mediante la cola de modificaciones existente, espera el resultado y preserva las actualizaciones de geometría de terminales durante el IPC. Main/Core conservan las validaciones del catálogo, origen/generación, baja confirmada y transacción SQLite. No hay nuevos canales, tablas, dependencias o cambios de formato.

Catálogo y preferencias son almacenes independientes. Si se guardan nombre/favorito pero falla el espacio de inicio, se comunica el resultado parcial y solo queda pendiente la preferencia en el borrador para reintentar. No se anuncia una transacción conjunta ni se revierten escrituras válidas. El modo de solo lectura deshabilita las escrituras correspondientes.

### Pendientes acordados

- [ ] **Icono:** personalización pendiente; botón visible deshabilitado con explicación.
- [ ] **Cambiar ruta:** pendiente de definir el alcance sobre proyectos compartidos y su selección nativa; botón visible deshabilitado. No modifica directorios ni cwd de terminales existentes.
- [ ] Comprobar posteriormente diseño/foco/teclado, nombres y favoritos persistidos, inicio preferido, fallos parciales, eliminación/cancelación y continuidad de sesiones.

**No se ejecutaron pruebas, compilaciones, validaciones automatizadas ni empaquetado para esta incorporación**, conforme a la indicación vigente. La implementación y sus estados están pendientes de comprobación en ejecución; los resultados históricos anteriores no la validan.

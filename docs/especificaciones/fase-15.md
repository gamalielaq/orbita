# Fase 15 — Workspaces independientes

## Uso

«Tus espacios de trabajo» se abre al pasar el puntero por el selector superior, al pulsarlo o desde el acceso lateral. Seleccionar una tarjeta cambia el lienzo y cierra el panel. Escape y el clic exterior lo cierran sin crear espacios. La X de una tarjeta inactiva solicita confirmar la eliminación y el cierre de sus sesiones. No elimina archivos del proyecto. La información de worktrees utiliza únicamente el resultado de Git disponible en el panel de proyectos, sin iniciar consultas.

«Nuevo espacio de trabajo» ofrece dos acciones operativas. Clonación, búsqueda, favoritos y recientes se muestran como no disponibles. Los proyectos registrados se muestran como referencia y no representan un historial.

- **Abrir carpeta local** solicita una carpeta local existente con el selector nativo. Cancelar conserva el espacio activo. Al aceptar se reutiliza el proyecto de esa ruta canónica o se registra mediante el token de selección existente. El nuevo espacio se activa con ese proyecto y el directorio inicial de sus terminales, respetando la política del perfil elegido. Las terminales se abren bajo demanda.
- **Comenzar desde un lienzo en blanco** activa un lienzo vacío sin proyecto y sin pedir nombre.

La barra y la lista muestran el nombre de la carpeta asociada o el nombre guardado para los espacios sin proyecto. Los espacios nuevos sin proyecto se llaman «Espacio en blanco». Los nombres repetidos se distinguen visualmente con un ordinal sin alterar los datos anteriores. Se conserva el máximo de 16 espacios. Si hay una carpeta pendiente en el formulario de Proyectos, debe completarse o cancelarse para no revocar su selección.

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

# Órbita — Fase 07: Persistencia del workspace

## Comportamiento

Órbita guarda automáticamente la cámara, el zoom, las ventanas, sus títulos y geometría, orden visual, selección y configuración de arranque. El shell y el directorio seleccionados para nuevas terminales también se guardan. El guardado se habilita después de la carga y se agrupa con 350 ms de debounce. La barra de estado muestra **Guardando…**, **Guardado** tras una escritura confirmada o un error real.

Al volver a abrir, los marcos recuperan sus IDs y cada terminal obtiene una PTY nueva. Si la ruta o el shell configurados ya no están disponibles, el marco muestra el problema y ofrece seleccionar un shell, elegir directorio o usar **Personal**, y **Reintentar**. La configuración original se conserva hasta aplicar una corrección. El resto del workspace se restaura de forma independiente.

`cd` afecta al proceso vivo; la API PTY no informa su directorio de trabajo actual de manera fiable y no se interpreta el prompt. Solo se guarda el directorio configurado. No se almacena el historial de terminal, salida, comandos, credenciales, variables de entorno ni IDs de PTY; no se reanudan procesos ni conversaciones.

## Ubicación y formato

Main usa `app.getPath('userData')`. En esta instalación de Windows, la ruta predeterminada es `C:\Users\ACER\AppData\Roaming\workspace-espacial\workspace.json` (en general, `%APPDATA%\workspace-espacial\workspace.json`). `workspace.json.bak` conserva la versión válida anterior después de reemplazar el archivo principal. Ejemplo de esquema 1:

```json
{
  "schemaVersion": 1,
  "id": "principal",
  "name": "Principal",
  "camera": { "x": -120, "y": 40, "scale": 1.2 },
  "activeId": "0bf108ca-5ccf-4558-88ed-90db8f83703d",
  "defaultTerminal": { "profile": "auto", "cwd": null },
  "windows": [{
    "id": "0bf108ca-5ccf-4558-88ed-90db8f83703d",
    "kind": "terminal",
    "title": "Terminal 1",
    "x": 150,
    "y": -60,
    "width": 560,
    "height": 340,
    "order": 1,
    "terminal": { "profile": "powershell", "cwd": "C:\\Users\\ACER" }
  }]
}
```

`auto` selecciona el shell disponible según el orden del motor; `cwd: null` usa el directorio personal. El esquema limita tamaño, número de marcos y valores de geometría, y rechaza campos ajenos al contrato. No hay migraciones hasta que exista una segunda versión.

## Integridad y cierre

- El almacenamiento Node.js valida antes de guardar y al leer. Serializa operaciones y, para cada reemplazo, escribe un temporal exclusivo junto al destino, sincroniza y renombra. Si el principal es válido se guarda primero como copia anterior. El arranque normal admite una sola instancia de la app.
- Si el principal falta pero la copia es válida, las siguientes modificaciones pueden guardarse. Si el principal es ilegible o corrupto y la copia es válida, se abre la copia en modo de solo lectura para no sobrescribir el original. Una versión desconocida bloquea el guardado. Para recuperar la escritura después de corrupción, cierra la app, conserva el archivo dañado con otro nombre y vuelve a abrir con la copia en su sitio. Si la copia también está dañada, consérvala fuera de la ruta activa antes de empezar de nuevo.
- Preload expone las operaciones tipadas. Main solo las admite desde su ventana principal autorizada y el documento de workspace exacto. Angular no recibe acceso general al sistema de archivos.
- Al cerrar, Main pide el estado final al renderer, espera la cola de escritura y después permite terminar las PTY. No se distingue una shell en reposo de una tarea importante, por lo que no se agregó una confirmación general. Si falla la escritura o el renderer no responde en cuatro segundos, el cierre usa la última versión válida y Main registra el fallo; no se promete guardar ante un cierre forzado o caída del sistema.

## Archivos y verificación

- Nuevos: `src/shared/workspace-api.ts`, `src/core/persistence/workspace-store.cts`, `src/main/workspace-ipc.cts`, `src/renderer/app/workspace/workspace-persistence.ts` y las pruebas `tests/workspace-store.test.cts`, `tests/workspace-persistence-desktop.cts`, `tests/workspace-persistence-runner.cjs`.
- Integración: arranque de Main, puente Preload, `DesktopApi`, `SpatialWorkspace`, viewport, gestor de ventanas, shell de la aplicación y `TerminalView` con los controles de reparación. Ajustes de los scripts y de los fixtures de regresión; sin dependencias nuevas. Consulta el [inventario](../arquitectura/estructura-del-proyecto.md).

Verificado en Windows x64 con Electron 45.7.0: compilación y suites `test:spatial`, `test:desktop`, `test:terminal`, `test:workspace-terminal` y `test:terminal:portable`. `test:persistence` comprobó validación, escrituras concurrentes, respaldo, recuperación, corrupción, versiones desconocidas y fallo de escritura. `test:persistence:desktop` usó tres procesos separados con la entrada real de Órbita y un `userData` temporal: guardó cuatro terminales con dos directorios y dos shells, cerró con una modificación aún no guardada por el debounce, recuperó las cuatro PTY con IDs nuevos y ejecutó `echo` y `codex.cmd --version`. En otro arranque simuló un directorio eliminado y reparó un marco sin afectar las sesiones válidas. El selector de directorios usó respuestas de prueba; no se automatizó el diálogo visual del sistema.

## Prueba manual

1. Desde `D:\DESK`, ejecuta `npm.cmd run build` y `npm.cmd start`.
2. Selecciona **Directorio…** y un shell, abre **+ Terminal**, y repite con otro directorio. Mueve y redimensiona las ventanas; cambia el zoom y desplaza la cámara.
3. Cierra toda la aplicación y vuelve con `npm.cmd start`. Comprueba el layout y escribe `echo restaurado` o `codex --version` en una terminal recuperada.

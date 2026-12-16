# Fase 12 — Proyectos locales

Implementación autorizada expresamente tras el análisis. Alcance: registrar directorios locales existentes, identidad estable, búsqueda, selección activa, edición, actualización de ubicación, baja no destructiva, disponibilidad, indicios Git y terminales asociadas. [Arquitectura](../arquitectura/proyectos-locales.md) · [evidencia y límites](../validacion/fase-12/README.md).

## Uso

1. Abre **Projects** en el rail o el selector de proyecto del header.
2. Pulsa **+**, **Abrir directorio local…**, revisa nombre/ubicación y **Registrar proyecto**. Cancelar no registra nada.
3. Busca por nombre o ruta. Seleccionar una tarjeta marca el proyecto activo; no cambia el cwd general ni sesiones existentes.
4. **Abrir terminal** crea una nueva PTY usando el proyecto resuelto por Main, con la shell seleccionada en el workspace.
5. **Editar** permite renombrar o elegir otra ubicación conservando el ID. No mueve carpetas.
6. **Quitar** pide confirmación: elimina solo el registro y sus asociaciones; archivos y terminales abiertas permanecen.
7. **Comprobar** actualiza disponibilidad/Git. Un proyecto desaparecido, inaccesible o físicamente reemplazado puede repararse seleccionando explícitamente una ubicación.

El primer proyecto queda activo; quitar el activo deja la selección vacía. La búsqueda no cambia la selección aunque oculte su tarjeta. La selección activa se guarda separada del foco espacial. No hay creación automática de terminal al seleccionar/registrar.

## Datos y recuperación

`projects.json`, esquema 1 y respaldo `.bak`, bajo el mismo `userData` que el layout. Instalación y desarrollo conservan su separación. El registro incluye revisión, proyectos, selección y asociaciones `{workspaceId, windowId, projectId}`. No guarda IDs de PTY/proceso, comandos, salida, entorno ni datos del portapapeles. `workspace.json` conserva su esquema 1 y el último cwd confirmado.

Cada proyecto tiene UUID, nombre, directorio canónico y una huella opcional `directoryIdentity` (dispositivo/inodo decimal, no ID de proceso). La huella permite detectar sustituciones cuando el filesystem aporta identidad; no genera el UUID. Entradas iniciales de tres campos siguen siendo legibles y no adquieren una huella por inspección silenciosa. Relocalizar confirma una nueva huella sin cambiar UUID.

Límites iniciales: 128 proyectos, 64 asociaciones, 1 MiB por registro, nombre de 120 caracteres y rutas locales de hasta 4096. No se habilitan UNC, dispositivos ni ADS. Disponibilidad y Git son observaciones en memoria, con hasta cuatro inspecciones simultáneas; no hay escaneo recursivo, watchers masivos ni instalación de Git.

Un registro corrupto/incompatible no se sobrescribe. Un backup recuperado se abre en solo lectura. Un cambio externo válido se detecta antes del reemplazo y requiere reiniciar para revisarlo. No hay reparación destructiva automática. La UI muestra el estado y los errores sin impedir restaurar el layout válido.

Los dos JSON no constituyen una transacción conjunta. Al cargar un layout válido se reconcilian asociaciones huérfanas; una interrupción entre escrituras puede perder una asociación, no debe destruir una terminal ni impedir restaurar su cwd. Cerrar un marco explícitamente quita su asociación; cerrar la aplicación no la quita.

## Terminales

La asociación describe el contexto de origen, no un cwd obligatorio. Un `cd` manual nunca edita la raíz registrada. Renombrar, seleccionar, relocalizar, comprobar o quitar no envía entrada a una shell ni recrea sus vistas. Una terminal restaurada utiliza su último cwd guardado, no la raíz actual del proyecto. El botón general **Terminal** conserva su directorio por defecto independiente.

La creación por proyecto manda ProjectId y frame ID; Main valida propiedad y Core resuelve/revalida el directorio y su huella. El cliente no elige la ruta efectiva mediante ese contrato. Creaciones simultáneas para un mismo marco se rechazan; se conserva el límite de 16 sesiones. Una PTY que no pudo arrancar conserva su marco reparable, sin fallback silencioso al home por pertenecer a un proyecto.

La validación nativa descubrió que el arranque PowerShell mediante EncodedCommand podía cambiar de ubicación aunque ConPTY recibiera el cwd correcto. El bootstrap ahora usa `Set-Location -LiteralPath` con literal escapado y falla con salida 1 si no puede establecerla, **antes del primer prompt de la nueva shell**. No modifica el protocolo OnIdle/PSReadLine ni el código del portapapeles. Se prueba el cwd confirmado por el prompt, no solo el DTO inicial.

## Interfaz y referencias

- `floating_project_navigation`: panel 320px, búsqueda, tarjetas, acciones y estado activo.
- `pinned_git_worktree`: estructura visual anclada, cabecera tranquila y separación del canvas, sin árbol Git ni ramas/worktrees.
- `add_create_project`: selección local, nombre/ubicación y confirmación. Formulario dentro del panel, no copia del hub modal de 760px ni su creación de archivos.
- `default_workspace`: selector de proyecto del header y composición existente.
- `workspace_switcher_create`: patrones de jerarquía de formulario; no se habilitan múltiples workspaces.

No se alteraron las plantillas originales. Otras referencias con agentes, automatizaciones, editores o preferencias no amplían F12. No se muestran proyectos, ramas, agentes, directorios recientes ni estadísticas ficticias.

ContextualPanel/IconButton se consumen desde la API pública `orbita-ui`; la librería permanece 0.1.0 e independiente. Formularios/listas/estilos son del consumidor. El formulario, búsqueda y borradores sobreviven a hidden/floating/docked. El panel es no modal; controles nativos con labels, foco visible y mensajes textuales, sin focus trap. Seleccionar o inspeccionar no sustituye las configuraciones cuya identidad controla las vistas de terminal.

## Verificación

```powershell
npm run build
npm run test:projects
npm run test:projects:desktop
npm run test:ui
npm run test:ui:package
npm run test:ui:desktop
node scripts/check-projects-package.cjs
node tests/projects-packaged.cjs dist/phase-12-validation/electron-package/Orbita-win32-x64/Orbita.exe
```

Regresiones: spatial, cwd, persistence/Core, desktop, workspace-terminal, directories, persistence:desktop y clipboard sobre el EXE nuevo. No se genera otro instalador ni se reemplaza la instalación previa. Resultados, reintentos y pendientes en la validación enlazada; no se declara compatibilidad ejecutada en otras plataformas ni cierre de pendientes F08/F09/Orbita UI.

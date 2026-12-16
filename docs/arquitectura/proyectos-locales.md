# Arquitectura de proyectos locales — F12

## Límites

`features/projects` posee componentes/estado de presentación. ApplicationShell compone ProjectWorkspace, coordina sus solicitudes con SpatialWorkspace y sigue siendo dueño del panel/layout. El motor de cámara y WindowManager no importan ProjectService. Core no importa Electron; Shared solo contiene DTO. [Especificación y políticas](../especificaciones/fase-12.md).

```text
ProjectList / ProjectEditor / ProjectsWorkspace
    → ProjectService → desktop.projects (preload concreto)
        → project-ipc (Main: origen, owner, frame, generación, selector)
            → ProjectManager → ProjectStore (JSON propio)
                             → project-directory / git-detector
                                → filesystem/local-directory
Shell → SpatialWorkspace → TerminalView → terminal:create {projectId, windowId}
    → Main resuelve proyecto → TerminalSessionManager existente
```

No se crean nuevas PTY managers, inputs de terminal, buses de eventos globales ni modelos espaciales específicos de proyectos. `projectTargets` es configuración inicial solo para nuevas vistas; las asociaciones actuales se suministran aparte y no sustituyen objetos `SavedTerminal`. Las restauradas reciben el cwd del layout sin volver a resolver el proyecto como destino inicial. Reparar un marco vuelve a una configuración explícita y lo desasocia.

## Archivos y componentes

- `src/shared/project-api.ts`: DTO de catálogo/observaciones/resultados y ProjectApi.
- `src/core/projects/project-validation.cts`: esquema exacto, IDs, campos y límites.
- `project-manager.cts`: mutaciones serializadas, revisiones, duplicados, asociación, reconciliación y observaciones acotadas.
- `project-directory.cts`: errores del dominio y comparación de identidad física.
- `git-detector.cts`: lstat de metadatos `.git` y ancestros hasta 64 niveles; no sigue enlaces `.git`, no lee su destino, config, ramas, hooks o remotos. No ejecuta Git. Detectado significa indicio local, no integridad verificada; bare repos sin `.git` no se identifican por este detector.
- `src/core/filesystem/local-directory.cts`: primitiva privada compartida con el listado de terminal. Conserva errno para disponibilidad y valida que el destino resuelto siga siendo local. No es una capacidad IPC genérica.
- `src/core/persistence/project-store.cts`: lectura acotada, esquema, respaldo, archivo temporal exclusivo, sync/rename y comparación con el documento cargado para no pisar cambios externos. Se conserva WorkspaceStore sin refactorizar su formato/ruta de recuperación.
- `src/main/project-ipc.cts`: adaptador Electron y grants temporales del selector.
- `features/projects/project.service.ts`: señales, borrador, errores, operaciones y suscripción con cleanup.
- `project-list.ts`: lista HTML, selección, disponibilidad, acciones y confirmación de baja. No se usa listbox con botones anidados.
- `project-editor.ts`: formulario nativo de registro/edición, ubicación de solo lectura y elección explícita.
- `projects-workspace.ts`: búsqueda, composición y solicitud de terminal por ID.
- `_projects.scss`: adaptación de Stitch/Warm Graphite, fuera de Orbita UI.

## IPC

API pública `desktop.projects`: loadProjects, chooseProjectDirectory, registerProject, updateProject, removeProject, setActiveProject, refreshProject, forgetTerminal y onProjectsChanged. Firmas exactas en `src/shared/project-api.ts`; canales internos únicamente en Main/Preload.

Todos los invokes validan aridad, ventana propietaria, mainFrame, origen y URL exacta de workspace/bienvenida. Las mutaciones comprueban la generación tras trabajo asíncrono y antes del reemplazo. Hasta 8 operaciones pendientes y un selector por documento. Una selección obtiene UUID de un solo uso, vinculado al documento/generación y propósito (registro o relocalización de un ID concreto), máximo 4 y TTL 5 minutos. Se revalida al confirmar. Las selecciones se invalidan al navegar/perder renderer. Cancelar no modifica el catálogo. Los errores contienen código/mensaje propios, nunca objetos del filesystem.

La creación de terminal por proyecto requiere windowId, excluye cwd del cliente, resuelve la raíz en Main/Core y conserva autorización/propiedad/límites existentes. La asociación se guarda antes de arrancar la PTY; un fallo deja un marco reparable, no un proceso duplicado ni una shell en una ubicación elegida como fallback. El motor no conoce proyectos. El cierre coordinado espera la cola de proyectos antes del snapshot final, dentro del plazo existente de cuatro segundos.

Observaciones se notifican solo a la ventana autorizada actual y no se persisten. Al haber una edición concurrente, se preserva el borrador, se recarga la revisión y se exige revisar/confirmar otra vez. Un conflicto externo en disco conserva el archivo y requiere reiniciar; no se intenta fusionar silenciosamente.

## Identidad y evolución

UUID identifica el registro, no una ruta ni un repositorio. Realpath/dispositivo/inodo detectan duplicados y aliases sin convertir todas las rutas a minúsculas. La huella persistida permite advertir sustituciones; si el filesystem no aporta inodo, o una entrada antigua carece de huella, no se promete continuidad física. Actualizar ubicación confirma explícitamente la nueva huella. No se fusionan registros por nombre ni por repositorio Git compartido.

Project no depende de Repository/Branch/Worktree. No hay tablas vacías ni join model de múltiples workspaces. Las asociaciones solo contextualizan el workspace actual existente; no añaden un selector/gestor de workspaces.

## Reutilización futura

Seguir el [procedimiento de Orbita UI](orbita-ui.md): revisar catálogo, clasificar dominio/presentación, reutilizar API/tokens/proyección, justificar una nueva API y probar consumidores. F12 no modifica la librería ni su versión. No migrar ProjectList, ProjectEditor, servicios, rutas o Git al paquete. Si posteriormente se requiere un diálogo modal real, evaluar contrato de foco/teclado/tema y dependencias por separado; no convertir ContextualPanel en modal mediante CSS.

No hay dependencias nuevas, cambios de Angular/Electron, publicación, instalación ni actualización de los artefactos Squirrel existentes.

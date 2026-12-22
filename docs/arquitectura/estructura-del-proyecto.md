# Estructura del proyecto — Workspace espacial

Inventario de Órbita actualizado para la [**Fase 08.1 — Navegación visual de directorios**](../especificaciones/fase-08.1.md), con aceptación pendiente. Para las fases planificadas, consulta el [roadmap](../especificaciones/roadmap.md).

## Project Workspace v0.2.0 — F13–19

El working tree incorpora `core/git/git-repository.cts`, `persistence/workspace-collection.cts`/`settings-store.cts`, `terminal/profile-catalog.cts`/`agent-launcher.cts`; contratos Git/perfiles/agentes/settings en Shared y adaptadores IPC concretos en Main. El renderer añade `project-git.ts`, `workspace-collection.service.ts`/`workspace-switcher.ts`, editor/servicio de perfiles, lanzador y `features/settings`. Se mantienen los límites anteriores; no se traslada negocio a Orbita UI.

Especificaciones [F15](../especificaciones/fase-15.md), [F16](../especificaciones/fase-16.md), [F17](../especificaciones/fase-17.md), [F18](../especificaciones/fase-18.md), [F19](../especificaciones/fase-19.md) y plan consolidado documentan contratos/evolución. F19 añade `make-v02-candidate.cjs`, inspección versionada y fixtures `release-v02-*`. La coordinación de cierre aguarda el drenaje de PTYS propias antes de terminar Main. El inventario y árbol históricos siguientes no sustituyen estos módulos nuevos.

Incorporación posterior: `features/workspaces/workspace-manager.{ts,html,scss}` contiene el administrador modal de 860 × 640px, con lista/inspector, filtros, nombre/favorito/inicio y baja confirmada existente. `workspace/workspace-presentation.ts` comparte la etiqueta de último uso con el selector; no administra sesiones. Shell compone la feature; colección y ajustes mantienen la persistencia. Icono/cambio de ruta y comprobaciones de ejecución pendientes. [Alcance vigente](../especificaciones/fase-15.md#administrador-de-espacios).

Panel superior de agentes: `features/terminal/agent-panel.{ts,html,scss}` compone el Popover de 320px y el lanzador existente. `TerminalView.agentState` → `TerminalSlot.agentState()` → `SpatialWorkspace.agentEntries()` → Shell entrega una proyección de solo lectura de las terminales del espacio activo. El enfoque vuelve al marco existente; no hay polling ni cambios de lifecycle de PTY. Pausar/Permisos y las comprobaciones de ejecución siguen pendientes. [Alcance vigente](../especificaciones/fase-17.md#panel-superior-de-agentes).

Compositor del asistente: `features/assistant/assistant-composer.{ts,html,scss}` es la UI reutilizable de escritura y selección; `.types.ts` contiene sus contratos y `.demo.ts` los fixtures locales. Shell conserva una instancia por espacio visitado fuera del mundo transformado. La ampliación autorizada combina esos fixtures con `codex-model-catalog.service.ts`, que adapta los modelos reales de Codex desde `shared/assistant-api.ts` y `main/assistant-ipc.cts`. `core/codex/model-catalog.cts` reutiliza el camino read-only/checkOnly y espera el cierre del proceso propio; `main/index.cts` incorpora su drenaje al cierre existente. No hay envío real, cambios de PTY o almacenamiento de conversaciones. [Contrato, evidencia y límites](../especificaciones/codex-app-server.md#catálogo-real-de-codex-en-el-selector--ampliación-autorizada).

## Adaptación visual Floating (2026-12-18)

Etapa de estructura y sistema visual autorizada, continuando con el alcance recibido tras confirmar el corte del punto 5. La aplicación sigue en 0.2.0 de desarrollo; el candidato empaquetado anterior no se regeneró. Orbita UI permanece 0.1.0, sin cambios de API, dependencias o defaults del paquete.

### Análisis de las referencias

Se leyeron los cuatro HTML locales de `docs/template/stitch_rbita_spatial_developer_workspace/` y el documento de diseño previo. No se cargan sus CDN, fuentes remotas ni scripts en la aplicación.

| Referencia | Aportación al sistema común |
| --- | --- |
| `concept_floating_workspace_reposo` | Cabecera de 48 px, selectores pill, lienzo abierto, terminales flotantes y controles de creación compactos. |
| `concept_floating_workspace_paneles_abiertos` | Tarjetas interiores de popover, separación tonal, foco del disparador y elevación de paneles. |
| `orbita_floating_reposo` | Creación agrupada en cabecera, acceso lateral colapsado y ausencia de una columna permanente. |
| `orbita_floating_selectores_abiertos` | Selectores independientes de espacios, proyecto/ramas y agentes; radios y jerarquía consistentes entre estados. |

Las referencias comparten composición, Sora/Geist/Geist Mono, iconos locales equivalentes, bordes finos y estados destacados. Hay dos variantes de acento: celeste `#7DD3FC` y azul `#5B9CF6`. Se adopta el azul de la pareja `orbita_floating_*`, sobre lienzo `#07080B`, chrome `#0C0D12`, terminal `#111319` y popover `#1B1F2A`. El tema claro existente se conserva con superficies frías equivalentes y acento más oscuro para texto/controles. El anterior documento Warm Graphite representa la identidad previa, no la paleta vigente.

Los tokens del consumidor están en `styles/design-system/tokens.json`. El plugin existente de Tailwind genera las variables semánticas; acento y on-accent usan canales RGB por tema para que también funcionen las utilidades con opacidad. Radios de controles, tarjetas y popovers: 999 / 12–16 / 20 px. Las fuentes siguen siendo locales. Las sombras y cuadrícula dependen del tema; los indicadores combinan icono/texto con color.

### Reutilización y responsabilidades

| Pieza | Adaptación y responsabilidad |
| --- | --- |
| `App` / `ApplicationShell` | Composición y coordinación de workspace/proyecto seleccionado; mantiene montado el árbol de espacios visitados y delega las acciones al espacio activo. |
| `ShellHeader` | Presentación de identidad, slots de selectores y creación. «Core Systems» corresponde al selector real de espacios; «orbita-runtime» al contexto Git del proyecto real. Los controles usan los estados de carga/cierre existentes. |
| `WorkspaceSwitcher` | Conserva catálogo, hover/clic, selección, cancelación, creación desde carpeta/lienzo y eliminación. Se adapta a una lista compacta flotante; su lanzador existente conserva el flujo modal. |
| `ProjectGit` / `project-git-state.ts` | Dos presentaciones del mismo estado por ProjectId: panel de proyectos y selector de cabecera. Comparten snapshot, busy y errores. Se extraen las operaciones existentes a `ProjectGitState`; las validaciones, confirmaciones y la autoridad del repositorio siguen en Main/Core. No se añaden operaciones Git. |
| `AgentLaunchDialog` | Se reutiliza el lanzador en la cabecera, con la selección/detección/configuración real existente. Conserva el diálogo modal y los defaults del workspace. «Agentes CLI» no representa un contador de agentes activos ni métricas de proveedor. |
| `NavigationRail` | Accesos flotantes a espacios, Proyectos y restablecer la vista; no reserva una columna al lienzo. Configuración queda en la cabecera. |
| `SpatialWorkspace` / `WorkspaceViewport` | Conservan cámara, ventanas, perfiles y directorio. En el workspace de producción las acciones de cabecera sustituyen visualmente el toolbar superior, sin cambiar la creación ni las configuraciones de las vistas. El modo de laboratorio/demo conserva sus controles propios. |
| `SpatialWindowFrame` / `TerminalView` / `TerminalSplit` | Nuevos bordes, radios, superficies y colores; se mantienen tamaño lógico, fuente de terminal, drag/resize, edición nativa, splitter, historial y PTY. El tema de xterm coordina fondo, texto, cursor y scrollbar; el amarillo se oscurece en tema claro. |
| `SettingsDialog`, `ContextualPanel`, `IconButton` | Reutilizados. Orbita UI solo recibe los tokens públicos existentes desde `_orbita-ui.scss`; el negocio y la identidad siguen en la aplicación. |
| Main y prompt PowerShell | Solo se adaptan altura/colores del titlebar nativo y el RGB del marcador `❯`. No cambian integración de shell, mensajes OSC, permisos, aislamiento, protocolos IPC o persistencia. |

La geometría del mundo permanece independiente del layout del Shell. Abrir selectores, paneles, Configuración o alternar workspaces no sustituye configuraciones ni recrea vistas. La barra inferior contiene controles reales de cámara/perfiles/directorio y estado de persistencia/número de terminales; no muestra costes, modelos ni telemetría ficticia. No se implementan buscador global, editor, navegador, notas, perfil de usuario, Assistant o automatizaciones por aparecer en una referencia. Los placeholders previos de estas funciones se retiran de la cabecera/lienzo; no se presentan como disponibles.

### Pruebas y evidencia

Windows x64, Node host 24.18.0, Angular 22.3.3, Electron 45.7.0 / Chromium 156.0.8078.129 y Node embebido 24.23.0. Perfiles temporales aislados; ningún instalador ni datos reales se utilizaron como fixture. Se exige cierre con exit 0 y se conserva el drenaje de ConPTY.

| Comando / recorrido | Resultado |
| --- | --- |
| `npm run build` | Build estricto de librería, renderer, Main y preload correcto. |
| `node tests/floating-design-desktop.cjs` | Aplicación real: cabecera, espacios/Git/agentes/Configuración, temas, lista flotante y viewport emulado de 480×640 sin overflow. Misma geometría, nodos y PTY al abrir paneles, cambiar tema y alternar espacios; cierre exit 0. |
| `node scripts/run-projects-desktop.cjs` | Registro, cambio/cancelación de rama, worktree real, cabecera sincronizada, docking/foco/borrador, permisos y conservación de PTY correctos. Selector nativo/confirmación inyectados en el fixture; no es prueba manual del diálogo de Windows. |
| `node scripts/run-workspace-tests.cjs` | Migración, A/B con salida en segundo plano, creación/cancelación, eliminación selectiva, reinicio y **resize nativo 1100×730 → 480×360 → 1100×730** correctos; reporte nuevo, exit 0. |
| `node tests/settings-desktop.cjs` | Preferencias, temas flotante/anclado, tipografía sin recrear sesión, defaults, reinicio y reset correctos. |
| `node tests/agent-launcher-desktop.cjs` | Lanzamiento desde cabecera con fixture CLI, argv/cwd, dos PTY, salida 17, alternancia y restauración manual correctos; cierre de app exit 0. |
| `desktop-smoke.cjs` bajo Electron | Layout full-bleed, cabecera nativa, ventana compacta real, foco por Tab, pan/zoom, drag/resize y CSP del documento demo correctos; exit 0. |
| `node --test dist/desktop/tests/git-repository.test.cjs dist/desktop/tests/settings.test.cjs dist/desktop/tests/spatial.test.cjs` | 17/17 correctas. |
| `node scripts/run-terminal-split.cjs` | Arrastre, mínimos, teclado/Escape, zoom, independencia, historial/pegado y buffer alternativo correctos, sin recreación de PTY; reporte nuevo, exit 0. El último recorrido usa foco de documento emulado por CDP, no certifica foco nativo del SO. |
| `directory-desktop.cjs` bajo Electron | Ruta Unicode, unidades, filtro, confirmación de cwd, foco, top layer, zoom/pan, resize y rechazo durante CLI correctos; color del prompt actualizado y exit 0. |

Capturas y resultado de aplicación: `dist/floating-design/{01-empty,02-workspace,03-workspaces,04-branches,05-projects,06-agents,07-settings,08-light,09-compact}.png` y `results.json`. Git: `dist/phase-12-validation/desktop.json`; workspaces: `dist/workspace-consolidation/`; splitter: `dist/terminal-split/`. El test visual usa el programa real con CDP y datos fixture, no código de aplicación sustituido por mocks. El tamaño compacto de ese test es emulación de viewport; la prueba F15 y el smoke ejercitan ventanas nativas.

Incidencias conservadas: primer build excedió 120 s y se completó al ampliar el plazo; un slot de proyección anidado no mostraba Git y se corrigió con un contenedor explícito; el test visual solicitó un método Browser CDP no implementado por Electron y pasó a declarar emulación de viewport. El harness de proyectos apuntaba al textarea del segundo renderizador de la primera terminal; se acotó al xterm editable. F15 todavía exigía tres columnas: ahora comprueba la lista de una columna. Dos recorridos de splitter perdieron foco del SO durante entrada/arrastre; un intento de armar CDP antes de cargar la página terminó por timeout. El recorrido final arma el foco emulado tras la navegación y pasó con exit 0. No se ocultan estos fallos ni se convierten en garantía de estabilidad prolongada.

Un recorrido de navegación comparó 17/18 filas al capturar su estado inicial. El harness espera ahora acuerdo entre la cuadrícula renderizada y la PTY antes de tomar la línea base; conserva la comparación completa de estado tras abrir/filtrar el selector. El recorrido posterior pasó. Los fixtures heredados sin todos los adaptadores informan handlers ausentes de preferencias/perfiles/proyectos y, en la prueba de emisor ajeno, un rechazo IPC esperado; la aplicación real del test visual no registró errores.

Quedan fuera de esta evidencia aceptación humana final del diseño, lectores de pantalla, todos los TUI/agentes reales, DPI/multimonitor físicos y otras plataformas. No se amplía soporte por compilar ni se actualiza el candidato/instalador anterior.

## Fase 12 — proyectos locales

[Arquitectura y catálogo detallados](proyectos-locales.md): `shared/project-api.ts`, `core/projects/{project-validation,project-manager,project-directory,git-detector}.cts`, `core/filesystem/local-directory.cts`, `core/persistence/project-store.cts`, `main/project-ipc.cts` y `renderer/app/features/projects/{project.service,projects-workspace,project-list,project-editor}.ts` con `_projects.scss`. `tests/projects.test.cts`, `projects-desktop.cts` y `projects-packaged.cjs` verifican las capas. Shell coordina el dominio y SpatialWorkspace conserva la infraestructura; no se añade negocio a Orbita UI. El árbol histórico de fases anteriores se mantiene debajo como referencia.

## Orbita UI

Se añade `projects/orbita-ui` como proyecto library APF independiente (versión 0.1.0), con ContextualPanel/IconButton, estilos neutros, documentación y API pública. El renderer consume `dist/orbita-ui` mediante su alias público; `styles/themes/_orbita-ui.scss` contiene solo el tema del consumidor. Fixtures de paquete y pruebas nativas están bajo `tests/fixtures/orbita-ui-consumer` y `tests/orbita-ui-desktop.cts`, fuera del paquete y de los recursos Electron. [Estructura y procedimiento completos](orbita-ui.md).

## Árbol de archivos

```text
D:\DESK\
├── .gitignore
├── AGENTS.md
├── README.md
├── angular.json
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsconfig.renderer.json
├── tsconfig.desktop.json
├── tsconfig.preload.json
├── src/
│   ├── core/terminal/
│   │   ├── session-manager.cts
│   │   ├── directory-listing.cts
│   │   ├── powershell-directory.cts
│   │   └── windows-shell.cts
│   ├── core/persistence/
│   │   └── workspace-store.cts
│   ├── main/
│   │   ├── index.cts
│   │   ├── terminal-ipc.cts
│   │   ├── window.cts
│   │   └── workspace-ipc.cts
│   ├── preload/
│   │   └── index.cts
│   ├── shared/
│   │   ├── desktop-api.ts
│   │   ├── directory-api.ts
│   │   ├── terminal-api.ts
│   │   └── workspace-api.ts
│   └── renderer/
│       ├── index.html
│       ├── main.ts
│       ├── styles.scss
│       └── app/
│           ├── app.config.ts
│           ├── app.html
│           ├── app.scss
│           ├── app.ts
│           ├── features/terminal/
│           │   ├── _terminal.scss
│           │   ├── terminal-lab.ts
│           │   ├── terminal-view.ts
│           │   ├── directory-picker.ts
│           │   └── terminal.service.ts
│           ├── layout/
│           │   └── application-shell/
│           │       ├── application-shell.ts
│           │       ├── application-shell.html
│           │       └── _shell.scss
│           └── workspace/
│               ├── spatial-workspace.ts
│               ├── workspace-persistence.ts
│               ├── viewport/
│               │   ├── workspace-viewport.ts
│               │   ├── workspace-viewport.html
│               │   └── _workspace-viewport.scss
│               ├── spatial/
│               │   ├── camera.ts
│               │   └── canvas-input.ts
│               └── windows/
│                   ├── spatial-window-frame.ts
│                   ├── window-manager.ts
│                   ├── window-geometry.ts
│                   ├── demo-window-content.ts
│                   └── _spatial-window.scss
├── tests/
│   ├── spatial.test.cts
│   ├── desktop-smoke.cts
│   ├── canvas-desktop.cts
│   ├── windows-desktop.cts
│   ├── terminal-desktop.cts
│   ├── directory-desktop.cts
│   ├── terminal-portable.cjs
│   ├── workspace-terminal-desktop.cts
│   ├── workspace-store.test.cts
│   ├── workspace-persistence-desktop.cts
│   ├── workspace-benchmark.cts
│   └── workspace-persistence-runner.cjs
└── docs/
    ├── README.md
    ├── producto/
    │   └── mvp-01.md
    ├── arquitectura/
    │   ├── arquitectura-inicial.md
    │   ├── estructura-del-proyecto.md
    │   └── viabilidad.md
    ├── decisiones/
    │   └── decisiones-iniciales.md
    └── especificaciones/
        ├── requisitos-mvp.md
        ├── roadmap.md
        ├── fase-01.md
        ├── fase-02.md
        ├── fase-03.md
        ├── fase-04.md
        ├── fase-04.1.md
        ├── fase-05.md
        ├── fase-06.md
        ├── fase-07.md
        ├── fase-08.md
        └── fase-08.1.md
```

Directorios generados: `.angular/` es la caché del builder, `node_modules/` contiene las dependencias instaladas y `dist/` contiene los artefactos de compilación. La aplicación Angular compilada queda en `dist/renderer/browser/`; Main, Preload y las pruebas de escritorio se compilan bajo `dist/desktop/`. Estos directorios se regeneran a partir de las fuentes y la configuración.

## Componentes de Angular

Los nueve componentes actuales son **standalone**. Este es el árbol del arranque normal; el modo de laboratorio sustituye `ApplicationShell` por `TerminalLab`, que monta `TerminalView` al pulsar **Abrir terminal**:

```text
App                               <workspace-root>
└── ApplicationShell              <application-shell>
    └── SpatialWorkspace          <spatial-workspace>
        └── WorkspaceViewport     <workspace-viewport>
            ├── + Terminal, Directorio…   acciones proyectadas en la barra de controles
            └── Capa del mundo
                └── SpatialWindowFrame × N   <spatial-window-frame>
                └── TerminalView         <orbita-terminal-view>
                    └── DirectoryPicker  <orbita-directory-picker> (sobre el prompt)
```

| Componente y selector | Archivo | Qué hace |
| --- | --- | --- |
| `App` — `workspace-root` | [`app.ts`](../../src/renderer/app/app.ts) | Raíz de composición de Angular. Aloja el layout inicial sin administrar cámara, ventanas ni navegación del workspace. |
| `ApplicationShell` — `application-shell` | [`layout/application-shell/application-shell.ts`](../../src/renderer/app/layout/application-shell/application-shell.ts) | Compone la barra de título visual, la pestaña **Principal**, la barra de actividad, el workspace y la barra de estado. Consulta la versión de la app a través de `window.desktop`. |
| `SpatialWorkspace` — `spatial-workspace` | [`workspace/spatial-workspace.ts`](../../src/renderer/app/workspace/spatial-workspace.ts) | Conecta el viewport con el gestor de ventanas. Maneja **+ Terminal**, el directorio inicial, el cierre y el foco posterior. Compone `TerminalView` por tipo y monta los marcos por ID; envía sus rectángulos al viewport para **Encuadrar**. |
| `WorkspaceViewport` — `workspace-viewport` | [`workspace/viewport/workspace-viewport.ts`](../../src/renderer/app/workspace/viewport/workspace-viewport.ts) | Posee la cámara, la cuadrícula y la capa HTML que se transforma con pan y zoom. Implementa los controles de cámara y el estado vacío. Expone `visibleWorld()` y `beginWorldInteraction()`. |
| `SpatialWindowFrame` — `spatial-window-frame` | [`workspace/windows/spatial-window-frame.ts`](../../src/renderer/app/workspace/windows/spatial-window-frame.ts) | Marco genérico con título, agarre para mover, cierre, ocho zonas de redimensionamiento, indicador activo y contenido proyectado con scroll. |
| `DemoWindowContent` — `workspace-demo-window-content` | [`workspace/windows/demo-window-content.ts`](../../src/renderer/app/workspace/windows/demo-window-content.ts) | Contenido temporal del tipo `demo`: texto seleccionable, campo editable, contador y lista desplazable. Cada instancia conserva su estado mientras la ventana existe. |
| `TerminalLab` — `orbita-terminal-lab` | [`features/terminal/terminal-lab.ts`](../../src/renderer/app/features/terminal/terminal-lab.ts) | Pantalla temporal optativa para abrir o cerrar una vista real de terminal. |
| `TerminalView` — `orbita-terminal-view` | [`features/terminal/terminal-view.ts`](../../src/renderer/app/features/terminal/terminal-view.ts) | Aloja xterm.js, conecta una sesión PTY, administra entrada, salida, portapapeles y ajuste de filas y columnas. |

**Comportamiento inicial:** al abrir la aplicación hay un workspace y cero ventanas. **+ Terminal**, en la barra inferior del lienzo, abre una sesión real. Las ventanas de demostración solo se usan en el modo de pruebas. Los controles para cerrar, minimizar y maximizar la ventana de escritorio son los nativos de Electron.

`DirectoryPicker` (`features/terminal/directory-picker.ts`) presenta breadcrumbs y exploración provisional mediante callbacks tipados, sin conocer Electron. `core/terminal/directory-listing.cts` lista solo directorios locales; `powershell-directory.cts` coordina el buzón y la confirmación del shell. Los DTO están en `src/shared/directory-api.ts`. `TerminalView` ancla la vista con OSC y APIs públicas de xterm.js; el IPC conserva autorización por sesión.

`tests/directory-desktop.cts` verifica la navegación real, rutas especiales, sincronización, errores, foco, cámara, gestos y rechazo durante ejecución. Puede ejecutarse con `npm run test:directories`; ver F08.1 para resultados e intermitencias pendientes.

## Motor espacial y gestor de ventanas

| Archivo | Contratos y responsabilidad |
| --- | --- |
| [`workspace/spatial/camera.ts`](../../src/renderer/app/workspace/spatial/camera.ts) | Geometría sin Angular. Define los tipos espaciales, conversiones, cálculos de pan, zoom y encuadre, el zoom permitido (10–400 %) y la normalización de rueda. |
| [`workspace/spatial/canvas-input.ts`](../../src/renderer/app/workspace/spatial/canvas-input.ts) | `bindCanvasInput` conecta Pointer Events, rueda y teclado a la cámara. Decide qué gestos corresponden al fondo y gestiona captura, listeners y su limpieza. |
| [`workspace/windows/window-manager.ts`](../../src/renderer/app/workspace/windows/window-manager.ts) | Define `SpatialWindow` y `SpatialWindowManager`. Gestiona creación, consulta, geometría, título, selección, orden visual y cierre. Mantiene orden de montaje estable. |
| [`workspace/windows/window-geometry.ts`](../../src/renderer/app/workspace/windows/window-geometry.ts) | Define ocho direcciones de resize. `resizeWindow` aplica mínimos y conserva aristas opuestas; `openingRect` calcula el tamaño y la posición inicial. |

El **viewport** controla cómo se ve el mundo; el **gestor** controla dónde están las ventanas dentro de él. Hacer zoom no modifica los rectángulos guardados por el gestor. El marco aloja contenido proyectado y desconoce su tipo; el workspace elige qué componente insertar.

## Entradas, plantillas y estilos del renderer

| Archivo | Qué hace |
| --- | --- |
| `src/renderer/index.html` | Documento base que contiene `<workspace-root>`. |
| `src/renderer/main.ts` | Inicia Angular con `bootstrapApplication(App, appConfig)`. |
| `src/renderer/styles.scss` | Hoja global: variables CSS para colores, tipografía, espacios y dimensiones; importa los estilos de cada zona. |
| `app/app.html`, `app/app.scss`, `app/app.config.ts` | Composición del layout, tamaño del host raíz y configuración global de Angular, respectivamente. No hay providers adicionales. |
| `app/layout/application-shell/application-shell.html`, `_shell.scss` | Plantilla de las zonas, grid del shell y estilos de barras. |
| `app/workspace/viewport/workspace-viewport.html`, `_workspace-viewport.scss` | Fondo, capa del mundo, estado vacío, controles de navegación y estilos del viewport. |
| `app/workspace/windows/_spatial-window.scss` | Estilos de marcos, cabeceras, foco, bordes de resize y contenido de prueba. |

## Escritorio: Main, Preload y contratos compartidos

| Archivo | Qué hace |
| --- | --- |
| [`src/main/index.cts`](../../src/main/index.cts) | Entrada de Electron. Registra el protocolo y los handlers IPC, abre la ventana nativa y gestiona el ciclo de vida de la aplicación. |
| [`src/main/window.cts`](../../src/main/window.cts) | Centraliza `createWindow`, `loadUi`, `registerUiProtocol` y `registerDesktopIpc`. Sirve la UI compilada en `workspace://app/`, aplica las restricciones de Electron y valida las solicitudes IPC. |
| [`src/main/terminal-ipc.cts`](../../src/main/terminal-ipc.cts) | Valida canales de terminal y vincula cada sesión al documento autorizado; limpia sesiones al recargar o cerrar. |
| [`src/core/terminal/session-manager.cts`](../../src/core/terminal/session-manager.cts) | Gestiona pseudoterminales `node-pty` y el flujo acotado de salida. |
| [`src/core/terminal/windows-shell.cts`](../../src/core/terminal/windows-shell.cts) | Resuelve perfiles de shell y valida el directorio de trabajo en Windows. |
| [`src/preload/index.cts`](../../src/preload/index.cts) | Expone `window.desktop` mediante `contextBridge`, con versión, operaciones de terminal y suscripciones cancelables. |
| [`src/shared/desktop-api.ts`](../../src/shared/desktop-api.ts) y [`src/shared/terminal-api.ts`](../../src/shared/terminal-api.ts) | Contratos entre Angular, Preload y Main. |
| [`terminal.service.ts`](../../src/renderer/app/features/terminal/terminal.service.ts) | Distribuye eventos del puente a la vista que posee cada ID y libera listeners cuando dejan de usarse. |

Flujo de arranque: **Electron Main → ventana nativa → Preload y UI compilada → Angular**. Para la terminal: **TerminalView ↔ TerminalService ↔ Preload ↔ Main ↔ Core/PTY**. Para persistencia, `WorkspacePersistence` coordina la carga y el guardado automático, `workspace-ipc.cts` autoriza las operaciones y coordina el cierre, y `WorkspaceStore` administra el JSON versionado en `userData`. El renderer no accede directamente a Node.js.

## Configuración y pruebas

| Archivo | Qué hace |
| --- | --- |
| `package.json` | Punto de entrada de Electron, dependencias y comandos de build, arranque y pruebas. |
| `package-lock.json` | Fija la resolución de dependencias para `npm ci`. |
| `angular.json` | Configura el builder Angular, la entrada del renderer, SCSS y la salida compilada. |
| `tsconfig.json` | Opciones de TypeScript compartidas, incluido el modo estricto. |
| `tsconfig.renderer.json` | Compilación del navegador, plantillas Angular estrictas y sin tipos globales de Node. |
| `tsconfig.desktop.json` | Compilación de Main y de las pruebas TypeScript de escritorio. |
| `tsconfig.preload.json` | Compilación separada del puente Preload. |
| `.gitignore` | Excluye dependencias, caché y artefactos generados. |
| `tests/spatial.test.cts` | Pruebas de conversión de coordenadas, cámara, cancelación de gestos, geometría de ventanas y gestor. |
| `tests/desktop-smoke.cts` | Arranca Electron, comprueba el puente, aislamiento y layout, y ejecuta las pruebas de lienzo y ventanas. |
| `tests/canvas-desktop.cts` | Comprueba pan, zoom anclado, controles y encuadre en Electron. |
| `tests/windows-desktop.cts` | Comprueba creación, apilamiento, foco, drag, resize, cancelación, cierre y conservación del contenido en Electron. |
| `tests/terminal-desktop.cts` | Prueba cuatro PTY simultáneas, aislamiento IPC, presión de salida, limpieza y la vista real Angular/xterm.js. |
| `tests/terminal-portable.cjs` | Repite las pruebas desde un paquete temporal Windows sin instalador. |
| `tests/workspace-terminal-desktop.cts` | Comprueba cuatro PTY dentro del workspace, zoom frente a resize, foco, selector, salida fuera de pantalla y ciclo de vida. |
| `tests/workspace-store.test.cts` | Comprueba esquema, escrituras serializadas y recuperación. |
| `tests/workspace-persistence-desktop.cts`, `tests/workspace-persistence-runner.cjs` | Verifican guardado al cerrar, restauración y reparación mediante procesos Electron separados. |

## Dónde buscar información del proyecto

- [README de raíz](../../README.md): cómo arrancar, compilar y ejecutar las pruebas.
- [AGENTS.md](../../AGENTS.md): reglas de desarrollo y límites entre capas.
- [Índice de documentación](../README.md): punto de entrada a las guías y registros.
- [Visión del MVP](../producto/mvp-01.md) y [requisitos](../especificaciones/requisitos-mvp.md): comportamiento esperado del producto.
- [Arquitectura inicial](arquitectura-inicial.md), [viabilidad](viabilidad.md) y [decisiones](../decisiones/decisiones-iniciales.md): diseño, compatibilidad y justificaciones.
- [Fase 01](../especificaciones/fase-01.md), [Fase 02](../especificaciones/fase-02.md), [Fase 03](../especificaciones/fase-03.md), [Fase 04](../especificaciones/fase-04.md) y [Fase 04.1](../especificaciones/fase-04.1.md): implementación y verificaciones de cada etapa.

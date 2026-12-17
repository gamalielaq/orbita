# Arquitectura visual de Órbita

Implementación inicial de [F11.1](../especificaciones/fase-11.1.md). Las trece plantillas de `docs/template/` y `rbita_design_system.md` son referencias oficiales, no inspiración. No se modifican los originales.

## Evolución Project Workspace v0.2

El candidato incorpora selector real de workspaces, contenido Git/worktrees, perfiles/lanzador y Configuración (solo en el documento de producción, sin ampliar CSP del demo). Shell conserva la composición y las vistas de espacios visitados permanecen montadas/inertes para consumir salida. Los componentes de dominio usan Orbita UI 0.1.0 por API pública; no se añadieron controles genéricos a la librería. Temas/Material Symbols siguen siendo del consumidor. [F19 y evidencia](../especificaciones/fase-19.md) registra capturas, DPI forzado 125%, límites manuales y preferencias realmente disponibles. Las plantillas de Assistant/automatización y los restantes planes futuros no se activan.

## Evolución F12

[Proyectos locales](proyectos-locales.md) sustituye el placeholder por ProjectWorkspace/List/Editor reales del consumidor. El selector del header abre el mismo panel y muestra la selección activa. Se adaptan Floating Project Navigation/Add & Create Project y patrones de panel anclado/default workspace; `workspace_switcher_create` no habilita múltiples workspaces. Formularios dentro del panel, sin modal nuevo ni creación de archivos. Search/confirmación son HTML nativo. La librería sigue genérica, 0.1.0, y Shell coordina sin contener filesystem o reglas de registro. Los apartados siguientes describen la base histórica F11.1/11.2.

## Límites y composición

```text
App
└── ApplicationShell (layout y estado transitorio de presentación)
    ├── ShellHeader (variante workspace/bienvenida)
    │   └── ShellStatus (versión, guardado y número real de terminales)
    ├── NavigationRail
    └── Contenedor de contenido
        ├── SpatialWorkspace → viewport → marcos → TerminalView → DirectoryPicker
        └── Welcome (overlay opcional)
```

El shell organiza y emite acciones, no implementa proyectos, Git, agentes o automatizaciones. La bienvenida pertenece a `features/welcome`. Los motores de geometría, procesos y persistencia conservan sus responsabilidades. No hay router, gestor global de estado, sistema de plugins ni componentes genéricos de cards innecesarios.

`SpatialWorkspace` permanece montado al mostrar la bienvenida: se vuelve inerte y transparente, pero conserva tamaño, ventanas y PTY. No se emplea `@if` para sustituirlo. Los únicos métodos nuevos de coordinación son abrir terminal, enfocar/restablecer viewport y consultar nombre/conteo. Los callbacks de disponibilidad anuncian explícitamente funciones futuras sin simular éxito.

La vista aún posee su PTY, como antes de esta fase. Una futura separación de sesiones y vistas deberá tratarse como trabajo funcional independiente, no ocultarse dentro de la migración visual.

## Primer consumidor de Orbita UI

Application Shell incorpora `ContextualPanel` e `IconButton` desde la API pública del paquete compilado `orbita-ui`. El panel Projects inicial de presentación se abre desde el rail, flota, se ancla y se cierra; F12 añade sus operaciones mediante contenido proyectado de `features/projects`. El Shell reserva la columna anclada y mantiene el workspace montado; la librería no conoce cámara ni PTYS. La cabecera se personaliza mediante template y el tema mediante `styles/themes/_orbita-ui.scss`, sin trasladar Warm Graphite o Material Symbols al paquete neutro.

El contenido permanece montado entre modos. No se migran DirectoryPicker, portapapeles o SpatialWindowFrame. Detalle, reglas de incorporación y resultados en [Orbita UI](orbita-ui.md). Las referencias Floating Project Navigation y Pinned Project & Git Worktree guían únicamente este marco visual; su contenido de negocio continúa pendiente.

## Estilos y fuente de verdad

Se eligió **Tailwind 3.4.17 compilado + SCSS** frente a traducir manualmente todas las utilidades o reemplazar todos los estilos existentes. Coincide con la versión observada en el CDN exportado. No se carga Tailwind en el navegador. PostCSS 8.5.35, ya presente transitivamente, se declara directamente para compilar también las referencias de las pruebas.

- `src/renderer/styles/design-system/tokens.json`: copia de los valores de la configuración compartida de Stitch (colores, fuentes, tamaños, espaciado, radios y movimiento).
- `tailwind.config.cjs`: consume esos tokens y genera variables claras/oscuras y utilidades. No escanea las referencias para inflar el CSS de producción.
- `_fonts.scss`: declaraciones originales con URLs sustituidas por recursos locales.
- `_base.scss`: normalización restringida a `.orbita-chrome` y `.orbita-welcome`, iconos y foco. Preflight global está desactivado para no alterar xterm.
- `styles.scss`: importa los módulos y mantiene alias de variables existentes hacia los tokens nuevos.
- Los SCSS espaciales conservan geometría, captura de puntero, scroll y zonas de resize. No se sustituyen las ventanas por la cuadrícula estática de los HTML.

Fuentes Sora, Geist y Geist Mono bajo OFL 1.1; Material Symbols Outlined bajo Apache 2.0. Archivos originales, licencias, procedencia y SHA-256 en `src/renderer/assets/fonts/`. Son 14 WOFF2, aproximadamente 1,4 MiB en disco, sin descarga en ejecución. Se conservaron los glifos, no se sustituyeron por otra biblioteca. Las licencias se copian con los assets del build.

## Electron y seguridad

Main sirve exclusivamente fuentes WOFF2 con nombres restringidos bajo `/assets/fonts/`; no ofrece acceso genérico al disco. La CSP añade `font-src 'self'`, sin red ni scripts remotos. Siguen activos sandbox, aislamiento de contexto, `nodeIntegration: false`, validación de propietario/documento IPC y denegación de navegación/permisos.

La URL exacta `workspace://app/?welcome=1` se agrega a las autorizaciones del workspace y terminales, con las mismas comprobaciones que la URL normal. También participa en el guardado al cerrar. No hay coincidencias por prefijo ni acceso desde cualquier query.

La cabecera tiene 40 px con `titleBarOverlay` nativo de Windows. Solo el fondo se arrastra; botones y metadatos interactivos son `no-drag`. Los tres círculos ilustrativos de macOS se omiten conservando el espacio de identidad. No se expone IPC genérico para controlar ventanas.

En primer arranque sin principal ni respaldo, Main muestra bienvenida. `--welcome` la fuerza y `--workspace` permite abrir directamente el workspace existente. Cerrar la bienvenida no crea un workspace ficticio ni elimina la persistencia. El logo permite volver a mostrarla en la misma sesión.

## Correspondencia futura

| Referencia | Evolución prevista, no implementada aquí |
| --- | --- |
| Default Workspace | Base del chrome; el contenido espacial sigue siendo real. |
| First-Time Experience | Implementada: composición completa y acción real de terminal. |
| Workspace Switcher & Create | Gestión de varios workspaces. |
| Floating Project Navigation | Panel contextual de proyectos. |
| Pinned Project & Git Worktree | Panel anclado y dominio Git/worktrees. |
| Add & Create Project | Dominio de proyectos. |
| Mixed Spatial Canvas | Nuevos tipos de contenido: editor, notas y navegador. |
| Distraction-Free Focus Mode | Variante futura sin chrome, sin recrear sesiones. |
| User Profile Popover | Preferencias y cuentas futuras; no se inventa usuario. |
| Application Settings | Referencia de tema claro; solo se preparan tokens. |
| Expanded Bottom AI Assistant | Asistente real futuro; ahora solo acceso identificado como pendiente. |
| Automation Management | Automatizaciones futuras. |
| Visual Workflow Builder | Editor de flujos futuro. |

Los estados normal, hover y foco se comparten mediante utilidades y tokens. En el HTML exportado el borde `dark:` podía prevalecer sobre `hover:border-accent`; se garantiza explícitamente el borde ocre de las tarjetas al pasar el ratón. No se altera su aspecto en reposo.

## Variaciones documentadas, no equivalencia absoluta

- El mínimo exportado de 1024 px se adapta a la altura real del viewport para evitar scroll global y controles fuera de pantalla a 1440 × 900.
- Controles nativos Windows, no círculos de macOS.
- Estado en la cabecera, sin sumar un footer ausente en las referencias. Los fallos de persistencia siguen visibles mediante texto/título.
- Datos reales (`Principal`, conteo, estado de guardado) en vez de proyectos, cuentas y agentes ficticios. El asistente indica `Not connected` y no ejecuta nada.
- La descripción de terminal dice `Launch a shell…`, no promete zsh en Windows.
- Los atajos ⌘ se conservan como referencia visual, con aviso de indisponibilidad; no se registran combinaciones que interfieran con xterm. Falta su definición funcional por plataforma.
- Se conservan controles reales de cámara, perfil y directorio, ausentes en el mock, en una barra compacta. La barra de creación reproduce la composición de Stitch.
- El rail activa el workspace real, no un agente inexistente.
- En tamaños compactos hay reflow/ocultación de accesos contextuales; no se pretende equivalencia de píxel con un diseño de escritorio que carece de esos estados.

La evidencia y los límites de aceptación están en F11.1. No se declara que una escena con PTY reales sea idéntica a la salida estática de agentes dibujada por Stitch.

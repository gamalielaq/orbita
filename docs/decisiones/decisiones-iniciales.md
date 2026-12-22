# Registro de decisiones técnicas iniciales

Base de diseño de Fase 00 y decisiones posteriores. Los estados distinguen el diseño que guía la propuesta de aquello que aún requiere validación o resolución.

| ID | Estado | Decisión y justificación | Consecuencia / revisión |
| --- | --- | --- | --- |
| ADR-001 | Base de diseño | Un paquete npm y cinco límites de código. Angular CLI compila la UI y TypeScript el código de escritorio. Evitar monorepo y herramientas de orquestación para un solo producto. | La separación depende de builds e imports explícitos; revisar solo si alguna capa necesita distribución o ciclo propio. |
| ADR-002 | Base de diseño | Una ventana Electron con preload aislado y UI empaquetada vía protocolo local. IPC estrecho y validado. Mantiene control del origen sin cargar `file://` ni abrir un servidor local para el producto. | Restringir las rutas del protocolo a recursos del build y verificar el puente con sandbox en F01. |
| ADR-003 | Base de diseño | Cámara matemática y ventanas DOM con transformación de vista. Evita reimplementar edición de texto, foco, selección y accesibilidad sobre Canvas 2D/WebGL. | Mantener contenido montado para el MVP; medir coste antes de añadir virtualización o renderizado alternativo. |
| ADR-004 | Base de diseño | Core posee las PTY, inicialmente dentro de Main, sin workers ni servicio externo. Las vistas solo controlan sesiones a través del puente. | Minimiza IPC y ciclo de vida; `node-pty` no es thread-safe. Evaluar un proceso dedicado solo si las mediciones o la necesidad de aislar fallos lo justifican. |
| ADR-005 | Base de diseño | Un JSON local versionado para el layout. No introducir base de datos ni persistencia de sesión para un solo documento espacial. | La validación, la escritura serializada y la recuperación se prueban en F07. Restauración de procesos tras reinicio queda fuera de alcance. |
| ADR-006 | Adoptada en F09, aceptación limpia pendiente | Forge + Squirrel.Windows como primera opción de instalador. Produce un `.exe` por usuario, integra reconstrucción de módulos nativos y evita mantener un script de instalador propio. | No incorporar Forge ni un maker en F00/F01. Validar integración con el build en el empaquetado de F05 y cerrar maker, firma y metadatos en F09. |
| ADR-007 | Propuesta por validar | Angular/CLI 22, TypeScript 6.0.x, Node 24 LTS y Electron estable soportado como base candidata. La matriz publicada encaja con el Node local. | F01 fija parches y lockfile tras confirmar requisitos; la aceptación de `node-pty` requiere pruebas bajo Electron en F05. |
| ADR-008 | Adoptada en F04.1 | Separar la raíz de composición `App`, el layout y la infraestructura de `workspace`. Reservar `features`, `core` y `shared` dentro de Angular para código con responsabilidad concreta. | `SpatialWorkspace` coordina el espacio; la futura UI de terminal pertenece a `features/terminal`. Los contratos IPC siguen en `src/shared/`. Los estilos de composición se compilan en la hoja externa para conservar CSP y proyección. |
| ADR-009 | Adoptada en F05 | Usar `node-pty` con ConPTY empaquetada en Windows. Enviar la salida en lotes confirmados por la vista y restringir las sesiones al documento de laboratorio. | No se necesitó reconstrucción en Windows x64 con Electron 45.7.0. La vista xterm.js y el Core de PTY son independientes del lienzo. |
| ADR-010 | Adoptada en F06 | `SpatialWorkspace` compone `TerminalView` por ID de ventana y captura el cwd al crearla; la vista administra su propia PTY. Main habilita el workspace y el laboratorio por URL exacta. | Zoom y visibilidad no desmontan la vista ni cambian los tamaños lógicos; la CSP permite solo las excepciones de estilo necesarias para xterm.js en los documentos autorizados. |
| ADR-011 | Adoptada en F07 | Guardar el layout versionado bajo `userData`, con una copia anterior y reemplazos por renombrado. Restaurar nuevas PTY con la configuración de arranque. | Una copia recuperada de un principal corrupto se abre sin escritura. Main solicita el último estado antes de cerrar y aplica un plazo de cuatro segundos. |
| ADR-012 | Adoptada en F08 | Negar permisos de Electron por defecto y admitir portapapeles de texto solo en la vista local autorizada. Acotar solicitudes pendientes de PTY y guardado. | Se conserva el puente mínimo. La política y la compatibilidad del binario nativo deben revalidarse al empaquetar. |

## Navegación de directorios — ADR-013

Implementada en [F08.1](../especificaciones/fase-08.1.md), con aceptación manual pendiente. Se conserva la integración PowerShell existente: OSC 9781 para ruta y anclaje visual con APIs públicas de xterm.js; buzón temporal por sesión para cambios literales confirmados en `PowerShell.OnIdle`, con PSReadLine vacío, época de prompt y vencimiento. No se inyectan comandos ni se usa el texto del prompt como autorización. El selector es un overlay dentro de la terminal y no redimensiona la PTY. Sus callbacks tipados permiten futura reutilización sin trasladarlo aún a `shared`. No cambian dependencias, canales IPC, versiones ni persistencia en esta continuación. El cwd visual no reemplaza la configuración inicial guardada. Consulte el documento de fase para compatibilidad, fallos intermitentes observados y pruebas pendientes.

## Selector flotante y resize exterior — ADR-014

El selector contextual de terminal usa Popover API manual de Chromium: top layer, posición fija medida desde el breadcrumb real y limitada al viewport. Escapa de overflow y transformaciones sin mover nodos fuera de Angular, sin dependencias y sin cambios IPC. Se conserva un solo selector activo y se completa la restauración nativa del foco antes de enfocar xterm. El marco compartido posee el hit-test exterior de 7 píxeles CSS; el workspace solo arbitra el orden y reutiliza la captura de resize existente. El prototipo de prompt inferior continuo no superó la prueba de edición durante resize y se retiró; no se adoptan saltos de cursor ni una entrada paralela. Ver [evidencia y pendientes](../especificaciones/ajustes-terminales-finales.md).

## Instalación local y cwd confirmado — ADR-015

[F09](../especificaciones/fase-09.md) incorpora Forge/maker 8.1.1 solo como herramientas de desarrollo, ASAR con node-pty completo unpacked y prebuilds Node-API x64 comprobados desde el EXE instalado. El rebuild desde fuente falló por falta de VS Build Tools; no se instaló ni simuló esa reconstrucción. Squirrel conserva datos en `%APPDATA%\Orbita`, separados del directorio de instalación y desarrollo. El bootstrapper es x86 y su payload AMD64. Identidad estable y marca derivada del SVG existente, sin publicación, auto-update o firma.

Core rastrea OSC 9;9 acotado del prompt real PowerShell/CMD. Main asocia sesiones a marcos del documento propietario y enriquece el snapshot con shell y último cwd confirmado; también guarda cambios de cwd sin depender del renderer. El esquema no añade comandos ni IDs de PTY. Esto sustituye la política de cwd inicial de ADR-010/011/013, sin convertir metadatos de terminal en autorización. Rigen los límites de confirmación de prompt y la aceptación incompleta detallados en F09.

## Orbita UI — ADR-016

Librería standalone privada `orbita-ui` 0.1.0, versionada independientemente y generada con Angular CLI instalado. Se utiliza `@angular/build:library` APF partial, no el builder de ng-packagr deprecado. El consumidor resuelve `dist/orbita-ui` mediante la API pública; no se introducen alias de fuentes internas en Main/Preload.

Se limita a ContextualPanel e IconButton, defaults neutros y tokens heredables. El tema Warm Graphite y la cabecera Material Symbols pertenecen a Órbita. Un solo árbol proyectado se mantiene entre hidden/floating/docked; Popover API conserva top layer y herencia de tema. CDK no aporta una ventaja suficiente para este panel no modal y se pospone. El Shell controla reserva de espacio, sin cambiar el motor espacial ni las sesiones. Vitest/jsdom son exclusivamente de desarrollo; se complementan con consumo de npm pack y pruebas nativas Electron. [Arquitectura y procedimiento](../arquitectura/orbita-ui.md).

## Pegado seguro de terminal — ADR-016

Se sustituye el permiso web de portapapeles de ADR-012 por un puente Electron de texto con validación del emisor y de la URL. La entrada normal sigue `xterm.paste → onData → PTY`. Para Win32/Codex se adapta la entrada de saltos; PowerShell sin bracketed paste usa la inserción de PSReadLine vinculada al prompt de ADR-013, sin almacenar el texto del portapapeles. Ver [alcance y pruebas](../especificaciones/portapapeles-terminal.md).

## Proyectos locales — ADR-017

F12 autorizada: catálogo Core separado `projects.json` esquema 1, manteniendo layout esquema 1. UUID independiente de ruta/Git, huella opcional de directorio, selección activa distinta del foco y asociaciones de marcos sin IDs de PTY/proceso. Validación y recuperación conservadoras; no hay transacción atómica entre ambos JSON. Git se detecta mediante metadatos pasivos, sin CLI ni dependencias nuevas. Compartir inspección local en Core no expone filesystem genérico al renderer.

Main presenta el selector nativo y concede tokens temporales por documento/generación/propósito; terminales nuevas se solicitan por ProjectId y se resuelven en Core. Cambios del registro no cambian procesos ni cwd; restaurar utiliza el cwd confirmado del layout. Application Shell compone el dominio con Orbita UI 0.1.0, que no cambia. La prueba real descubrió cambio de ubicación en PowerShell EncodedCommand: se establece LiteralPath escapado en el bootstrap antes del primer prompt y se falla si no está disponible, sin tocar entrada/portapapeles de sesiones existentes. [Arquitectura](../arquitectura/proyectos-locales.md) · [alcance/pruebas](../especificaciones/fase-12.md).

## Varios workspaces — ADR-018

[F15](../especificaciones/fase-15.md) conserva `workspace.json` como fuente de migración y guarda el catálogo nuevo en `workspaces.json`. Main usa el par workspace/marco para asociar las PTY; las vistas de los espacios visitados siguen montadas e inertes en segundo plano. Se descartó desacoplar xterm y reconstruir su búfer durante cada cambio: conservar el montaje permite seguir consumiendo salida con la cola acotada existente y no perder el estado del terminal. El límite global de 16 sesiones se conserva.

## Perfiles de terminal — ADR-019

[F16](../especificaciones/fase-16.md) conserva los identificadores de shells integradas y añade referencias `custom:<UUID>`. Las definiciones de perfiles se guardan separadas del layout. Main resuelve el perfil y el cwd, y entrega al motor existente un ejecutable y un vector de argumentos. Restaurar un marco personalizado requiere iniciarlo explícitamente, porque su ejecutable y argv pueden realizar acciones al arrancar.

## Lanzador de agentes CLI — ADR-020

[F17](../especificaciones/fase-17.md) resuelve agentes conocidos desde Main/Core y crea una PTY dedicada. Las instalaciones npm admitidas se ejecutan mediante Node con la entrada reconocida del paquete, sin ejecutar el wrapper ni interpolar datos del renderer en una shell. Cada marco guarda el identificador y requiere arranque explícito al restaurarse.

## Candidato local y cierre nativo — ADR-021

[F19](../especificaciones/fase-19.md) conserva Forge/Squirrel y los prebuilds node-pty x64 unpacked, verificados desde EXE real. La aplicación/lock pasan a 0.2.0; Orbita UI continúa 0.1.0. Salida aislada `out/v0.2.0`, sin instalación, firma o publicación. Instalación limpia/upgrade/desinstalación quedan pendientes en VM autorizada, no se prueban sobre los datos reales.

Un exit nativo `0xC0000409` durante cierre obligó a comprobar el código de proceso en el runner, no solo sus aserciones. Core retiene las retiradas hasta onExit o timeout acotado (1500ms) y deja 250ms para callbacks; Main espera el drenaje antes de quit. Se preserva el guardado final y no se modifican node-pty ni los protocolos de clipboard. Los recorridos posteriores del candidato salieron con 0, incluidos cierres tempranos. No se convierte en garantía de estabilidad universal. [Resultados, reintentos y métricas](../validacion/release-0.2.0/README.md).

## Separador interno de terminal — ADR-022

Tras la elección explícita de conservar el prompt nativo, las terminales PowerShell integradas separan presentación de salida y edición con dos pantallas xterm sincronizadas y **una sola PTY**. La pantalla original conserva teclado, PSReadLine, pegado y respuestas de protocolo; la segunda tiene stdin deshabilitado y permite seleccionar/desplazar la salida. Se recortan contenedores completos, no filas internas ni un editor paralelo. Los lotes se confirman tras analizarse en ambas pantallas, y el resize espera ese análisis.

La cuadrícula normal se conserva al mover el separador y aceptar Enter para evitar carreras con el redibujado de PSReadLine/ConPTY. La pantalla alternativa reutiliza FitAddon/ResizeObserver para ajustarse al área superior. El splitter, privado del dominio terminal, mantiene altura preferida por vista y captura/teclado/cancelación; no modifica el marco, la sesión o el layout persistido. La API actual de Orbita UI no proporciona este caso y permanece intacta. [Uso, pruebas, coste del segundo búfer y límites](../especificaciones/ajustes-terminales-finales.md#6-separador-interno-de-terminal-2026-12-18).

## Identidad Floating y selectores de cabecera — ADR-023

Las cuatro nuevas referencias se interpretan como estados de un solo sistema, adoptando el acento azul `#5B9CF6`, lienzo negro-azulado, cabecera de 48 px, controles compactos y paneles flotantes. El rail no reserva espacio permanente. Se conserva el tema claro con tokens equivalentes; las fuentes y recursos son locales. No se cargan los scripts/CDN de las plantillas ni se incorporan controles que simulen funciones inexistentes.

Se reutilizan WorkspaceSwitcher, ProjectGit, AgentLaunchDialog, SettingsDialog y las capacidades públicas de Orbita UI. `ProjectGitState` centraliza por ProjectId el estado de las dos presentaciones de Git; ambas conservan las operaciones, confirmaciones y parámetros esperados que Main/Core ya validan. ApplicationShell coordina las acciones de cabecera y el workspace activo; la cámara y el ciclo de vida de terminales no pasan al layout. No cambian esquemas, dependencias o API del paquete de UI. [Responsabilidades, pruebas, incidencias y límites](../arquitectura/estructura-del-proyecto.md#adaptación-visual-floating-2026-12-18).

## Administración y nombre visible de espacios — ADR-024

La plantilla actual de `docs/template/code.html` se adapta al administrador modal, reutilizando la directiva nativa de Orbita UI y la composición de encabezado personalizada. Lista e inspector no cambian el espacio activo al inspeccionar una fila. Favoritos y eliminación se ofrecen exclusivamente en el administrador; crear delega en el formulario existente. No hay gestor modal nuevo, dependencias o IPC adicional.

Por aprobación expresa, `layout.name` identifica al espacio en cabecera/selector, también si está asociado a un proyecto. Renombrar no cambia el proyecto ni su carpeta. Favorito conserva el metadato existente y el inicio preferido reutiliza el único `Settings.workspace.startupId`. Catálogo y preferencias conservan almacenes independientes; el administrador informa resultados parciales y permite reintentar la preferencia sin repetir el guardado del catálogo.

Se acordó mantener «Icono» y «Cambiar ruta» visibles pero deshabilitados hasta definir sus contratos y el impacto sobre proyectos compartidos. La incorporación se entrega sin pruebas, compilación, validaciones automatizadas o empaquetado por instrucción vigente. [Uso y pendientes](../especificaciones/fase-15.md#administrador-de-espacios).

## Compositor del asistente simulado — ADR-025

Por solicitud expresa se autoriza la UI del compositor y el selector ascendente de agentes/modelos, tomando la nueva plantilla de `docs/template/code.html`. Se mantiene como feature de presentación reutilizable con inputs/modelos/outputs, sin servicios de negocio, y consume los componentes/popovers públicos existentes de Orbita UI.

El catálogo procede de fixtures separados del lanzador CLI real. «Añadir agente» usa un formulario local y actualiza solo el catálogo en memoria; «Enviar» emite un evento y una confirmación simulada conservando el borrador. Se acordó dejar adjuntos y micrófono visibles pero deshabilitados. No se implementan transporte, autenticación, historial, persistencia ni panel lateral del asistente.

Shell coloca el dock fuera del mundo transformado y conserva una instancia por espacio visitado. La adaptación inferior mide la altura del componente y separa overlays sin modificar cámara, marcos o PTY. No se crean abstracciones de proveedor ni se amplía Orbita UI por datos de dominio. Sin pruebas, compilación o validaciones automatizadas por instrucción vigente; [contratos y pendientes](../especificaciones/compositor-asistente.md).

## Prueba técnica de Codex App Server — ADR-026

Por solicitud expresa se autoriza una prueba inicial de integración, documentada en [Codex App Server](../especificaciones/codex-app-server.md). Adaptador específico Node en `core/codex`, ejecutado por una entrada optativa de Electron main, con binario nativo, pipes JSONL, validación desde `unknown`, límites y cierre esperado. Reutiliza la resolución Windows/npm del lanzador; no crea un framework general ni amplía IPC/preload o conecta el compositor simulado.

Se conserva la autenticación/configuración local bajo control de Codex. Cuenta mediante `account/read`, modelos mediante `model/list`, thread efímero, permisos read-only/never y solicitud textual fija. Sin credenciales en Órbita ni historial de conversaciones. Se admite inicialmente 0.166.x contrastado con los bindings locales; versiones nuevas requieren revisión. La prueba real confirma conexión, cuenta ChatGPT y catálogo; `usageLimitExceeded` bloquea respuesta/streaming. Esto no autoriza avanzar al chat ni cambiar cuentas o proveedor para resolver la cuota.

Se consultó y autorizó expresamente el aislamiento temporal de los MCP existentes. `config/read` se usa solo para flags/nombres de servidores, sin acceder a campos de credenciales. El proceso de inspección cierra con salida 0; un proceso nuevo recibe overrides `.enabled=false` y verifica la política antes de continuar. No se modifica `config.toml`; si el aislamiento no se confirma, se detiene antes del thread. La comprobación real sin generación deshabilitó dos MCP y confirmó cuenta/modelos con cierre limpio. No se confía en `mcp_servers={}`, que se fusiona con las tablas locales.

## Catálogo de modelos de Codex — ADR-027

Se autoriza conectar únicamente los modelos reales al selector existente. `desktop.assistant.listCodexModels()` expone metadatos validados por una capacidad específica sin argumentos. Main verifica propietario/frame/origen/URL/generación, comparte una consulta entre hasta seis invocaciones y conserva una caché breve solo en memoria. La navegación/destrucción y el cierre coordinado cancelan/drenan el proceso propio. Se reutiliza el camino read-only/checkOnly de Codex con aislamiento MCP y cwd temporal; no se crean threads/turns ni se inicia login.

Angular adapta el catálogo a los tipos de presentación del compositor. Consultar es una intención explícita al explorar Codex; no hay arranque automático ni polling. Se eliminan sus fixtures, se distinguen los otros agentes de demostración y se conserva la selección/borrador por compositor. El envío sigue simulado y el componente no conoce el protocolo. Se verificaron nueve modelos reales en Electron, foco, PTY/cuadrícula/cámara y salida 0. [Contrato, evidencia y límites](../especificaciones/codex-app-server.md#catálogo-real-de-codex-en-el-selector--ampliación-autorizada).

## Decisiones pendientes

| Fase | Decisión pendiente | Evidencia necesaria |
| --- | --- | --- |
| 01 | Versión mínima de Windows aceptada, Windows x64 de referencia y parches exactos de herramientas. | Requisitos de Electron vigente, política de soporte del producto y acceso a un entorno Windows limpio. El host Windows 10 no define por sí solo el mínimo soportado. |
| 02–04 | Gestos definitivos, intervalo de zoom, tamaños mínimos y comportamiento del foco bajo teclado/trackpad. | Pruebas con ventanas neutras, DPI escalado y verificación de no interferencia con la terminal. |
| 05–06 | Perfil inicial de shell por SO, xterm.js y complemento de ajuste si aporta valor, límites de datos y estrategia nativa. | Probar PowerShell disponible en Windows como candidato; medir caudal y validar compatibilidad del módulo, resize, cierre y paquete local. |
| 07–08 | Límites del esquema, frecuencia de guardado y presupuesto de recursos. | Pruebas de escrituras fallidas, tamaño de layout y carga con cuatro sesiones. |
| 09 | Identidad pública, firma, distribución y manejo de SmartScreen. | Requisitos del canal elegido y resultados de instalación limpia. |

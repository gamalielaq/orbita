# Hoja de ruta y criterios de aceptación

Las fases se consideran aceptadas con evidencia del criterio indicado. Registrar versión, plataforma, comprobaciones ejecutadas y pendientes. Consultar los [requisitos del MVP](requisitos-mvp.md) para el detalle de pruebas.

**Estado:** fases 00–[07](fase-07.md), incluida [04.1](fase-04.1.md), implementadas. [Fase 08](fase-08.md) con correcciones verificadas y validación prolongada pendiente. [Fase 08.1](fase-08.1.md) implementada con validación automatizada ampliada y [adaptación visual de terminal y selector](terminal-stitch.md); aceptación manual y seguimiento de intermitencias del arranque pendientes. Los [ajustes finales de terminales](ajustes-terminales-finales.md) consolidan resize exterior y selector flotante; el anclaje inferior continuo sigue pendiente por compatibilidad con PSReadLine. La [Fase 09](fase-09.md) fue autorizada expresamente: v0.1.0 generada e instalada localmente con Forge/Squirrel, persistencia de cwd confirmado y pruebas de EXE instalado. Siguen pendientes Windows limpio, reinicio físico y el fallo del smoke general en rueda del contenido demo; no se declara aceptación completa. **F11.2 cerrada en su alcance inicial; F12–18 implementadas según el plan aprobado; F19 preparada como candidato local 0.2.0, con validación y artefactos en [F19](fase-19.md). Se conservan las limitaciones y pendientes de aceptación/plataforma.**

| Fase | Entregable y criterio de aceptación |
| --- | --- |
| 00 · Fundamentos y especificaciones | Inventario inicial, entorno, matriz documental con referencias, riesgos, estructura, requisitos, reglas y decisiones; documentación creada sin instalar ni implementar. Aprobación expresa necesaria para entrar a F01. |
| 01 · Inicialización Angular/Electron | Un build estricto por entorno; `npm ci` recupera dependencias del lockfile; la UI Angular estática abre dentro de Electron en Windows x64 y funciona offline a partir del build local; prueba del puente inocuo y de la ausencia de Node en renderer. Registrar versiones y cómo compilar, iniciar y verificar. |
| 02 · Application Shell | Una ventana con controles nativos alberga el shell de cinco zonas; el viewport se adapta al redimensionado y a la maximización sin scroll global y recibe foco visible por teclado. La pestaña única y la barra lateral son informativas. |
| 03 · Infinite Canvas Engine | Pruebas de ida/vuelta mundo–pantalla, pan en ejes y zoom anclado al cursor con límites; recorrido manual cumple RF-01 y RF-02 sin depender de tipos de contenido. |
| 04 · Spatial Window Manager | Con ventanas de contenido neutro, crear, enfocar, apilar, mover y redimensionar, respetando mínimos a escalas distintas; cumplir RF-03 sin dependencia de terminales. |
| 04.1 · Consolidación de la arquitectura | `App` como raíz, `ApplicationShell` bajo `layout`, infraestructura espacial bajo `workspace` e inventario de archivos actualizado. Pasan las verificaciones previas con la misma cobertura. |
| 05 · Terminal Engine | En Windows x64 bajo Electron, crear, leer/escribir, redimensionar y cerrar cuatro PTY simultáneas en una prueba de integración sin el workspace. Verificar salida, errores y limpieza; probar carga nativa también en un paquete local sin instalador. |
| 06 · Integración con el workspace | Cuatro ventanas xterm.js independientes. Verificar RF-04 y RF-05, foco, cancelación de suscripciones y ajuste de cuadrícula solo al redimensionar, incluido un escenario con DPI escalado. |
| 07 · Persistencia | RF-06 y RNF-04: primer arranque, guardado/restauración, respaldo, corrupción, versiones incompatibles y fallo de escritura. Restaurar marcos y abrir PTY nuevas con la configuración guardada, sin repetir comandos. |
| 08 · Estabilidad, seguridad y rendimiento | Evidencia de RNF-01 a RNF-06 donde aplique a la app: aislamiento, CSP, IPC negativo, carga, ciclos de cierre, límites de memoria por colas y gestión de foco. Documentar equipo, mediciones y casos pendientes; una regresión crítica impide cerrar la fase. |
| 08.1 · Navegación visual de directorios | Breadcrumbs sobre el prompt real, selector contextual, sincronización con PowerShell y cambio seguro solo desde un prompt vacío confirmado por el shell. Verificar rutas especiales, independencia, errores, foco y gestos espaciales en Electron; registrar límites e intermitencias sin declarar cierre antes de su aceptación. |
| 09 · Instalador | RF-07: generar `Setup.exe`, registrar firma o estado de firma y ejecutar prueba en Windows x64 limpio: instalar como usuario estándar, arrancar, usar cuatro PTY, verificar layout al reabrir y desinstalar. |
| 11.2 · Orbita UI | Cerrada en su alcance inicial: librería 0.1.0 independiente, APF oficial Angular 22, ContextualPanel/IconButton, tema neutro, adaptación Warm Graphite, API pública, npm pack, watch y validación de integración. Se conservan las limitaciones indicadas más abajo. |
| 12 · Gestión de proyectos locales | [Implementación autorizada](fase-12.md) y validación inicial:  registro no destructivo de directorios existentes, IDs estables, búsqueda/selección/edición/baja, disponibilidad, detección Git y terminales asociadas, con IPC tipado y persistencia compatible. Sin ramas/worktrees, múltiples workspaces, IA o creación de archivos de proyecto. |
| 13 · Git y ramas | Inspección local y cambio explícito de rama. Implementada y validada en Core y Electron de desarrollo; revisión visual/manual pendiente. |
| 14 · Worktrees | Listado, creación validada y terminal contextual. Implementada y validada en Core y Electron de desarrollo; diálogo nativo manual pendiente. |
| 15 · Workspaces | [Espacios independientes](fase-15.md): selector, migración y sesiones vivas al alternar. Implementada y validada en Windows de desarrollo. |
| 16 · Perfiles de terminal | [Perfiles reutilizables](fase-16.md), detección y políticas de directorio. Implementada y validada en Windows de desarrollo. |
| 17 · Lanzador CLI | [Detección y terminal dedicada por agente](fase-17.md). Implementada y validada en Windows de desarrollo. |
| 18 · Preferencias | [Configuración](fase-18.md) de apariencia, workspace, terminal y agentes. Implementada y validada en Windows de desarrollo. |
| 19 · Candidato local | [Preparada como candidato local 0.2.0](fase-19.md): build, Core 40/40, Orbita UI 12/12, mediciones 1/4/8 y EXE/Setup Forge/Squirrel verificados. Sin instalación/publicación; Windows limpio, firma y validación prolongada pendientes. |

Alcance: [plan maestro v0.2](../plan-work-space/orbita_plan_completo.md) · [registro de ejecución](../plan-work-space/registro-ejecucion.md). Los estados de la tabla inicial del plan son históricos; esta página lleva el estado vigente.

## Fase 11.2 — Orbita UI: cierre del alcance inicial

La entrega se considera cerrada en el alcance implementado y pasa a ser base de F12: infraestructura APF Angular 22, versión independiente 0.1.0, tema neutro, ContextualPanel/IconButton y primer consumidor en Application Shell. Se registraron 12/12 pruebas unitarias, consumo de npm pack, pruebas nativas y build de producción. Sin dominio Project Workspace ni publicación. [Arquitectura y procedimiento](../arquitectura/orbita-ui.md) · [resultados y límites](../validacion/orbita-ui/README.md).

El cierre no convierte en soporte probado otras versiones Angular/navegadores, SSR/hidratación, Shadow DOM, lectores de pantalla o DPI/multimonitor físicos. Siguen vigentes los requisitos de Popover API/ResizeObserver, la licencia/publicación pendientes, detener watch antes de distribución y las intermitencias observadas de automatización/foco/teardown. Tampoco cierra los pendientes previos de F08/F09. Los últimos reintentos de smoke y portapapeles pasaron, sin certificar estabilidad prolongada.

## Fase 12 — implementación autorizada

Se revisan los límites aprobados del Project Workspace: negocio en la aplicación/Core, Orbita UI genérica, Shell dueño del layout y motor espacial independiente. El análisis fue aprobado expresamente. El contrato implementado, modelo, IPC, persistencia y catálogo de componentes se documentan en [F12](fase-12.md) y [su arquitectura](../arquitectura/proyectos-locales.md).

Alcance implementado: proyectos registrados a partir de directorios locales existentes; identidad estable, nombre y ruta; búsqueda, selección activa, edición y relocalización explícita; baja solo del registro; detección Git no mutante; apertura de nuevas terminales sin afectar sesiones existentes. Registro y selección se recuperarán al reiniciar. No se copiarán los datos ficticios de Stitch ni se implementarán creación de carpetas, git init, ramas, worktrees, múltiples workspaces o asistentes.

La propuesta prioriza conservar `workspace.json` esquema 1 y separar el registro de proyectos en un documento versionado propio, con reconciliación de referencias a marcos sin guardar IDs de procesos/PTY. Registrar, seleccionar, renombrar, relocalizar o quitar un proyecto no ejecutará cd, cerrará ni recreará terminales activas. Un cd manual no modificará la raíz registrada del proyecto.

Se implementaron contratos concretos, selección nativa con tokens temporales, registro separado, huellas de directorio y asociación de marcos. [Validación real y límites](../validacion/fase-12/README.md): pruebas Core y Electron/EXE con PTYS, recuperación, rutas especiales, aliases, IPC y regresiones. Pendientes: aceptación manual del diálogo nativo, ACL/DPI/multimonitor físicos, continuidad en filesystems sin identidad y validación prolongada; no se cierran los pendientes de fases anteriores.

## Propuesta para ejecutar la Fase 01, tras aprobación

1. Confirmar Windows x64 de desarrollo y la plataforma Windows de aceptación del instalador. Verificar parches vigentes de la rama Node 24 LTS, Angular/CLI 22, TypeScript 6.0.x y Electron estable soportado. Fijar las versiones seleccionadas y registrar la versión del Node embebido y de Chromium.
2. Generar un Angular standalone cliente, sin SSR, mediante CLI de versión explícita, con un solo paquete npm y dependencias locales. Revisar primero qué creará el generador para no sobrescribir `AGENTS.md` ni `docs/`. Usar el builder oficial de Angular y `tsc` para Main y preload; comenzar con salida CommonJS del preload y contratos solo de tipos para compatibilidad con sandbox. Incluir lockfile y scripts de compilación y arranque en Windows.
3. Crear una `BrowserWindow` con los ajustes de aislamiento, UI compilada cargada mediante protocolo local restringido a recursos propios, CSP y denegación de navegación externa y popups. Comprobar una operación IPC mínima y no privilegiada (por ejemplo, consulta de versión de la app); no hace falta servidor de desarrollo ni recarga automática para esta fase.
4. Verificar instalación reproducible, compilación estricta, arranque offline desde el build y las restricciones del renderer. Documentar resultados y la estrategia de compilación y empaquetado nativo, sin agregar `node-pty`, xterm.js ni makers en F01.

Si falla la combinación candidata, documentar la restricción exacta antes de cambiar de versión o agregar una dependencia. La validación de terminales corresponde a F05; la del instalador, a F09.

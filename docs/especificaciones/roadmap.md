# Hoja de ruta y criterios de aceptación

Las fases se consideran aceptadas con evidencia del criterio indicado. Registrar versión, plataforma, comprobaciones ejecutadas y pendientes. Consultar los [requisitos del MVP](requisitos-mvp.md) para el detalle de pruebas.

**Estado:** fases 00–[07](fase-07.md), incluida [04.1](fase-04.1.md), implementadas. [Fase 08](fase-08.md) con correcciones verificadas y validación prolongada pendiente. [Fase 08.1](fase-08.1.md) implementada con validación automatizada ampliada; aceptación manual y seguimiento de intermitencias del arranque pendientes. La Fase 09 no se ha iniciado.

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

## Propuesta para ejecutar la Fase 01, tras aprobación

1. Confirmar Windows x64 de desarrollo y la plataforma Windows de aceptación del instalador. Verificar parches vigentes de la rama Node 24 LTS, Angular/CLI 22, TypeScript 6.0.x y Electron estable soportado. Fijar las versiones seleccionadas y registrar la versión del Node embebido y de Chromium.
2. Generar un Angular standalone cliente, sin SSR, mediante CLI de versión explícita, con un solo paquete npm y dependencias locales. Revisar primero qué creará el generador para no sobrescribir `AGENTS.md` ni `docs/`. Usar el builder oficial de Angular y `tsc` para Main y preload; comenzar con salida CommonJS del preload y contratos solo de tipos para compatibilidad con sandbox. Incluir lockfile y scripts de compilación y arranque en Windows.
3. Crear una `BrowserWindow` con los ajustes de aislamiento, UI compilada cargada mediante protocolo local restringido a recursos propios, CSP y denegación de navegación externa y popups. Comprobar una operación IPC mínima y no privilegiada (por ejemplo, consulta de versión de la app); no hace falta servidor de desarrollo ni recarga automática para esta fase.
4. Verificar instalación reproducible, compilación estricta, arranque offline desde el build y las restricciones del renderer. Documentar resultados y la estrategia de compilación y empaquetado nativo, sin agregar `node-pty`, xterm.js ni makers en F01.

Si falla la combinación candidata, documentar la restricción exacta antes de cambiar de versión o agregar una dependencia. La validación de terminales corresponde a F05; la del instalador, a F09.

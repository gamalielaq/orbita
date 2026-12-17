# Reglas de desarrollo

- Consulta [el índice de documentación](docs/README.md), los [criterios por fase](docs/especificaciones/roadmap.md) y las [decisiones técnicas](docs/decisiones/decisiones-iniciales.md) antes de trabajar. La Fase 00 es documental; espera aprobación expresa para iniciar la Fase 01 e instalar dependencias.
- Respeta el alcance de la fase activa. No modifiques ni elimines archivos preexistentes sin autorización; no sobrescribas cambios del usuario ni hagas commits sin petición explícita.
- Usa TypeScript con `strict: true` en todos los builds y `strictTemplates` en Angular. Prefiere tipos explícitos en fronteras, `unknown` para datos externos y validación en tiempo de ejecución. No desactives comprobaciones para ocultar errores.
- Renderer: Angular y APIs web. Preload: puente de capacidades concretas y tipadas, sin exponer IPC crudo. Main: integra Electron y valida origen, emisor, propiedad y datos del IPC. Core: posee procesos y persistencia, sin importar Electron. Shared: DTO y contratos sin dependencias de plataforma.
- En `src/renderer/app`, `App` compone el layout, `layout` organiza la interfaz y `workspace` contiene la infraestructura espacial. Reserva `features` para funcionalidades del producto (por ejemplo, `features/terminal`), `core` para servicios transversales de Angular y `shared` para código de UI reutilizable entre dominios. Crea estas carpetas solo al incorporar código; `src/shared` sigue reservado para contratos entre procesos.
- Mantén `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` y `webSecurity: true`. No cargues código remoto en la UI, no expongas APIs genéricas de shell o archivos y no conviertas la salida de terminal en HTML. La terminal local opera con los privilegios del usuario: no eleves privilegios.
- El motor espacial solo conoce geometría y cámara; el gestor de ventanas solo conoce marcos, foco y orden. Pan, zoom y visibilidad no deben recrear ni cerrar una PTY. No guardes comandos, salida, variables de entorno, secretos ni identificadores de procesos en el layout.
- Prefiere APIs de plataforma y dependencias existentes. Justifica nuevas dependencias y cambios en versiones, build, IPC o persistencia. Mantén el lockfile reproducible cuando exista y actualiza documentación y decisiones al cambiar el comportamiento.
- Verifica los criterios de la fase activa y registra comandos, entorno, resultados y límites. No declares soporte de una plataforma sin prueba en esa plataforma. Distingue compatibilidad documental de compatibilidad ejecutada.

## Orbita UI — reglas permanentes

1. Antes de crear un componente visual, revisa la API pública, el catálogo y la documentación de `projects/orbita-ui`; reutiliza una solución existente si satisface la necesidad.
2. Mantén los componentes genéricos independientes de Electron, Node de runtime UI y toda lógica/estado de negocio. Consume la librería mediante `orbita-ui`, sin deep imports a archivos internos.
3. Configura la identidad visual desde la aplicación consumidora mediante tokens CSS y proyección/templates. Los defaults del paquete deben ser neutros; no introducir fuentes, Tailwind o iconos de marca como requisitos.
4. No dupliques componentes ni comportamientos existentes. Antes de extraer, separa las dependencias de dominio y valida los consumidores anteriores.
5. No incorpores componentes especulativos sin una necesidad real. Mantén detalles privados hasta justificar una API reutilizable.
6. Toda incorporación o modificación de API pública —incluidos tokens, slots, foco y comportamiento— debe actualizar documentación de componente, README/CHANGELOG y pruebas. Documenta defaults y personalización global, por contenedor y por instancia.
7. Evalúa compatibilidad antes de cambios que afecten a otros consumidores, incluidos peers Angular y empaquetado APF. Construye la librería y valida su consumo desde `npm pack`; no publiques sin aprobación explícita.

Consulta `docs/arquitectura/orbita-ui.md` para el procedimiento de incorporación/reutilización, las fronteras de responsabilidad y el flujo watch. No desmontes contenido proyectado ni vistas de terminal para cambiar únicamente el estado de un panel.

## Proyectos locales — F12

- Consulta `docs/especificaciones/fase-12.md` y `docs/arquitectura/proyectos-locales.md`. Project es un registro estable, no un repositorio ni una sesión. No introducir ramas/worktrees, múltiples workspaces, IA, scaffolding o borrado de carpetas sin nueva aprobación.
- Registrar, seleccionar, editar, relocalizar y quitar no envía entrada ni altera sesiones existentes. La asociación de marco describe origen; el cwd confirmado pertenece a la terminal. Metadatos/asociaciones no sustituyen las configuraciones que controlan la identidad de las vistas.
- Mantén `workspace.json` esquema 1 y `projects.json` versionado separado, con recuperación conservadora y sin IDs de PTY/proceso. No sobrescribas corrupción/versiones futuras o cambios externos. Reconciliar asociaciones no autoriza cerrar ni crear PTYS.
- El renderer solicita altas/relocalizaciones con selección nativa temporal y terminales por ProjectId; Main verifica propósito, propietario, generación y datos. Valida el cwd real al primer prompt, no solo el DTO de creación. Git es detección pasiva de metadatos, sin ejecutar código del proyecto.

## Project Workspace v0.2 — F13–19 autorizadas

- Los límites de F12 anteriores documentan su entrega original. El plan aprobado de `docs/plan-work-space/orbita_plan_completo.md` autoriza Git/worktrees, múltiples workspaces, perfiles, lanzador CLI y preferencias. Consulta el roadmap vigente, las especificaciones F15–19 y el registro antes de continuar. Assistant/Connect/Intelligence/modelos/automatizaciones siguen excluidos.
- La versión de app es 0.2.0, candidata local; Orbita UI conserva 0.1.0. `npm run make:candidate` escribe solo `out/v0.2.0`. No ejecutar Setup ni el EXE empaquetado con datos reales para probar: usar un `--user-data-dir` absoluto aislado.
- Las pruebas de release deben exigir exit 0 del proceso, no solo aserciones. ConPTY requiere drenaje de sus notificaciones antes de terminar Main; no descargar el addon ni saltar el cierre coordinado para ocultar fallos. Nunca terminar procesos ajenos.
- Migrar el layout v0.1 conserva su archivo; el catálogo v2 se escribe con la primera modificación real. Restaurar perfiles personalizados/agentes requiere acción explícita, sin replay. Registrar todos los intentos fallidos, versiones y hashes; no declarar instalación limpia o firma sin ejecutarlas.

# Changelog — Órbita

## Unreleased

- Consolidación del selector de 580 × 640px y administrador de 860 × 640px con las dos referencias de espacios: estilos específicos en Órbita, scroll interno, selección activa y metadatos de proyectos/rutas compartidos. Reutiliza WorkspaceManager, PopoverDirective, ModalPanelDirective y PanelHeader sin ampliar la infraestructura; contador al inicio de las acciones según la decisión acordada.
- Límite de espacios centralizado y conservado en **16**, independiente de las 16 PTY simultáneas. Persistencia, confirmación nativa de eliminación y protección de archivos físicos conservadas. Sin pruebas, compilación ni validaciones automatizadas, por solicitud expresa.
- Compositor del asistente de demostración: dock inferior centrado de 590px, mascota Nébula, textarea de dos líneas, selección unificada y popover ascendente de 560px con columnas 5:7. Hover/foco sobre agentes cambia sus modelos; búsqueda, selección y alta local en memoria, con envío simulado que conserva el borrador.
- Componente standalone con catálogo y contratos tipados, fixtures separados del lanzador CLI, reutilización de IconButton/Popover e instancias por espacio visitado. Shell separa overlays inferiores según la altura del dock. Adjuntos/micrófono pendientes; sin conexiones reales, autenticación, historial o panel lateral. Sin pruebas, compilación, validaciones automatizadas ni empaquetado por solicitud expresa.
- Panel superior de agentes adaptado al popover derecho de 320px: resumen y filas de terminales CLI reales del espacio actual, contador reactivo, estado vacío y enfoque del marco existente. «Nuevo agente» reutiliza el lanzador con perfil/proyecto/worktree y ciclo modal compartido. Pausar y Permisos deshabilitados y pendientes por acuerdo; sin modelos, costes o tokens ficticios.
- La adaptación de agentes se entrega sin ejecutar pruebas, compilaciones, validaciones automatizadas ni empaquetado. No añade dependencias, IPC ni persistencia; los recorridos que abrían directamente el lanzador superior quedan pendientes de adaptación.
- Administrador de espacios basado en la nueva plantilla de 860 × 640px: modal centrado, lista/inspector 7:5, búsqueda, filtros, orden visual, edición de nombre/favorito e inicio preferido, eliminación con confirmación nativa y acceso al creador existente. Nombre visible basado en `layout.name`, sin renombrar carpetas/proyectos. Icono y cambio de ruta pendientes por acuerdo.
- Reutilización del ciclo modal de Orbita UI, catálogo y preferencias existentes. Borrador local, guardado con resultado, tratamiento de fallos parciales y bloqueo de acciones durante solicitudes. Implementación sin ejecutar pruebas, compilaciones, validaciones automatizadas ni empaquetado, por indicación vigente.
- Selector de espacios adaptado a la referencia expandida de 580 × 640px: Favoritos guardados/Recientes reales, resto A–Z, búsqueda y filtros Todos/Activos/Favoritos, dos columnas y acciones inferiores fijas. Se registra la última apertura mediante el catálogo existente y se conservan los favoritos guardados.
- Por decisión expresa, se retiran la eliminación rápida con X y el marcado/desmarcado mediante estrellas del selector; ambas funciones se realizan desde «Administrar espacios». El ajuste del selector se entrega sin ejecutar pruebas, compilaciones ni validaciones automatizadas.
- Panel de creación de espacios adaptado a `docs/template/code.html`: 780px, dos columnas responsivas, cabecera reutilizable, controles y estados con tokens actuales. Se conservan los cambios locales de búsqueda/apertura de proyectos registrados, carpeta nativa y lienzo en blanco.
- Ampliación aditiva autorizada de Orbita UI: directiva de ciclo modal nativo y encabezado opcional con acciones/cierre personalizable. Integración limitada al creador, con documentación y pruebas de API/consumo/escritorio.
- Adaptación Floating de las cuatro referencias como un sistema único: cabecera de 48 px, lienzo completo, navegación lateral flotante, selectores compactos, superficies negro-azuladas, acento azul y tema claro coordinado. Se reutilizan espacios, Git/ramas/worktrees, agentes CLI y preferencias; no se muestran nuevas funciones ficticias en la cabecera.
- Estado Git compartido por proyecto entre panel y selector superior, manteniendo las confirmaciones y revalidaciones de Main/Core. Terminales y splitter permanecen montados. Nuevo recorrido visual aislado con capturas, continuidad de sesiones, temas y viewport compacto; regresiones documentadas en la arquitectura. Sin cambios de dependencias, esquemas ni API de Orbita UI.
- Arranque de serve/watch del renderer prepara Orbita UI si falta su APF compilado, evitando TS2307 y NG1010 derivados; no reconstruye si el paquete ya está completo ni cambia los imports públicos. Cuatro pruebas del prerequisito y build real aislado/producción verificados. Sin regenerar el instalador por este ajuste de desarrollo.

## 0.2.0 — Candidato local Windows

- Project Workspace: Git/ramas y worktrees, múltiples workspaces sin recrear sesiones, perfiles, lanzador OpenCode/Codex/Pi y preferencias. Alcances y límites en especificaciones F15–19 y plan maestro.
- Migración perezosa desde layout 0.1 conservando el archivo; restauración de terminales frescas y arranque explícito de agentes/perfiles personalizados.
- Drenaje acotado de ConPTY y barrera de quit para evitar terminar Main con callbacks nativos pendientes; pruebas de release exigen exit 0.
- Core 40/40, Orbita UI 12/12 y paquete npm independiente; benchmark 1/4/8, pruebas del EXE, migración fixture y arranque sin Node/npm global. Se conservan intentos fallidos e intermitencias.
- Setup y copia local en `out/v0.2.0`, hashes/verificación documentados. No se instaló, firmó o publicó; no se sustituyen los artefactos/instalación 0.1.0.
- Orbita UI sigue 0.1.0; dependencias sin cambios. Windows limpio, instalación/upgrade real, estabilidad prolongada y 7 alertas de tooling pendientes.

## Entregas previas de desarrollo

### Fase 12 · Proyectos locales

- Registro real, IDs estables, búsqueda, selección, edición/relocalización y baja no destructiva; disponibilidad, aliases y huella física del directorio.
- IPC concreto con selección nativa temporal, `projects.json` versionado/respaldado y asociaciones a marcos, sin cambiar el esquema de layout.
- Terminales nuevas por ProjectId y restauración del cwd confirmado, sin alterar sesiones por operaciones del registro.
- Adaptación de Stitch en el consumidor usando Orbita UI 0.1.0 sin modificar su API, tema neutro ni dependencias.
- Corrección del cwd inicial de PowerShell EncodedCommand mediante literal escapado en el bootstrap, antes del primer prompt. Se conserva OnIdle/PSReadLine y el portapapeles.
- Pruebas Core, Chromium y EXE aislado; documentación de resultados reales, reintentos y limitaciones. Sin nuevo instalador ni publicación.

### Infraestructura previa de Orbita UI

- Primer consumo de Orbita UI 0.1.0 mediante paquete APF compilado, con versión independiente del ejecutable.
- Panel de presentación Projects: flotante/anclado/oculto, cabecera de Órbita y reserva de columna coordinada por Application Shell. La integración inicial no incluía negocio; F12 lo incorpora fuera de la librería.
- Adaptador Warm Graphite separado del tema neutro; terminales y workspace permanecen montados.
- Flujo build/watch de librería, consumidor de npm pack, pruebas nativas y documentación.
- Se conservan las correcciones concurrentes de terminal/portapapeles; no se migran sus componentes.

La aplicación instalada y los artefactos previos de v0.1.0 no se actualizan automáticamente con estos cambios. No se ha publicado una nueva versión ni un paquete npm.

La evolución de la librería se registra por separado en `projects/orbita-ui/CHANGELOG.md`.

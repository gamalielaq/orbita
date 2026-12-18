# Changelog — Órbita

## Unreleased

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

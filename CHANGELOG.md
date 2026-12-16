# Changelog — Órbita

## Unreleased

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

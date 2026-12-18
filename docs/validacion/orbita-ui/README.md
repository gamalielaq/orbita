# Orbita UI 0.1.0 — validación de la primera entrega

Implementación autorizada, sin publicación externa. Validación ejecutada en Windows 10 x64, Node host 24.18.0, npm 11.16.0, Angular 22.3.3/CLI-build 22.3.1, TypeScript 6.0.3, Electron 45.7.0/Chromium 156.0.8078.129. Vitest 5.1.2 y jsdom 31.3.0 solo en desarrollo. Evidencia recopilada el 2026-12-16 UTC.

[Arquitectura y procedimiento de incorporación](../../arquitectura/orbita-ui.md) · [README y API de la librería](../../../projects/orbita-ui/README.md) · [Archivos de esta entrega](files.md).

## Artefacto local

`D:\DESK\dist\orbita-ui-0.1.0.tgz`

- Versión independiente: **0.1.0**.
- Tamaño: **21580 bytes**.
- SHA-256: `6fc8cfd7338f564b3bbef258c87725eabb2035529dc2d8c9dfea7838376395b1`.
- 10 archivos: FESM2022/map, declaraciones, manifest, CSS neutro, README, CHANGELOG y tres documentos de componentes/tokens.
- `private: true`, UNLICENSED hasta definir licencia/publicación. `npm pack` no publicó nada.

[Manifest de evidencia](artifact.json). Construido con `@angular/build:library`, APF partial, sin ng-packagr. Los componentes llevan estilos embebidos; la hoja neutra tiene export público propio. La instalación desde el tarball comprobó sus bytes, exports y documentación, sin duplicar Angular ni importar fuentes internas.

## Resultados reales

| Comprobación | Resultado |
| --- | --- |
| `npm run build:ui` | Pasa, también como etapa independiente de `pack:ui`; no requiere compilar la aplicación. |
| `npm run test:ui` | **12/12**. Modelos, botones, foco, proyección/selección/estado, Escape, resize/cancelación, RTL y repetición rápida de teclado. TestBed/jsdom simula Popover y medidas: no se presenta como prueba nativa. [Log](unit.log). |
| `npm run test:ui:package` | Pasa. npm pack, instalación local, consumidor Angular neutro de producción, CSS exportado/copiado, documentación, FESM partial, imports de runtime permitidos y deep imports bloqueados. [Registro](package-check.json), [log](packed-consumer.log). |
| `npm run build` | Pasa: librería, renderer de producción, Main y preload, sin desactivar strict/strictTemplates. [Log](build-app.log). |
| `npm run test:ui:desktop` | Pasa, proceso exit 0 y reporte fresco obligatorio. Consumidor neutro sin Node/Preload; top layer fuera de clipping/transform, temas global/contenedor/instancia y reset de alias heredados, foco/selección/estado conservados en los mismos nodos, Tab/Escape y resize nativos. En Órbita: Warm Graphite, marco anclado con borde derecho y cabecera de referencia, columna del Shell, límites accesibles en ventana estrecha, misma PTY/cuadrícula y cámara. [Registro](desktop.json), [log](desktop.log). |
| `node scripts/check-ui-watch.cjs` | Pasa: build inicial, cambio CSS observable en el FESM y restauración/rebuild, con output aislado. No quedó la sonda en las fuentes. [Registro](watch.json). |
| Empaquetado Electron aislado | Pasa. Forge usa la configuración existente en `dist/orbita-ui-validation/electron-package/Orbita-win32-x64`, no el directorio del instalador anterior. Inspector confirma UI/estilos en renderer y ausencia de fixtures/proyectos/Vitest/jsdom. [Registro](electron-package.json). |
| EXE de esa copia | Pasa `tests/release-desktop.cjs`: cuatro PTYS reales, input nativo, cwd, selector, geometría/resize, nuevas PTYS y layout/cámara al restaurar; cwd desaparecido aislado y sin repetición de comandos. [Registro](packaged-app.json), [log](packaged-app.log). |
| Persistencia desktop | Pasa en tres procesos: escritura, reapertura y reparación de directorio inexistente. [Log](persistence-desktop.log). |
| Workspace/terminal | Última ejecución pasa: cuatro PTYS, foco, clipboard, scroll, cwd, pan/zoom/resize, salida fuera de vista, cierres y recarga. [Log](workspace-terminal.log). |
| Unidades previas | Espacial 9/9 y persistencia Core 2/2 pasan. Directorios y terminal-usability también pasaron durante esta intervención. Logs adicionales en `dist/orbita-ui-validation`. |
| Smoke general | Último reintento pasa offline: seguridad del puente, layout compacto/maximizado, foco, lienzo y marcos. Hubo una ejecución fallida en manipulación nativa de ventanas; se conservan [intento](general-desktop-attempt.log) y [reintento](general-desktop-retry.log), sin declarar eliminada la intermitencia histórica. |
| Portapapeles existente | Última ejecución pasa PowerShell, menú/CMD, OpenCode, Codex y Pi, sin enviar sus borradores. [Log](clipboard-retry.log). Un intento anterior falló en OpenCode; se repitió sin modificar su corrección. Los tests guardan/restauran el portapapeles del sistema y usan procesos/perfiles de prueba. |
| Auditoría | `npm audit --omit=dev`: 0 avisos. No equivale a una auditoría de todos los binarios o a ausencia universal de vulnerabilidades. [Log](production-audit.log). |

### Ajustes de pruebas, sin cambiar contratos de negocio

Los tests antiguos contenían supuestos obsoletos frente al portapapeles y cwd vivo ya implementados. Se ajustaron de forma concreta:

- Seleccionar `.terminal-view-status`, no el primer `role=status`, que ahora también puede ser un aviso de portapapeles.
- Comprobar el puente exacto incluyendo el clipboard ya existente y sus únicos métodos readText/writeText; no se habilita IPC crudo.
- Afirmar ausencia de layout **antes del arranque**, no después de una maximización y un autosave legítimo de workspace vacío.
- Comparar el estado completo de PTYS inmediatamente antes/después de pan/zoom, después del `cd` intencional, en vez de compararlo con el cwd inicial antiguo. No se omiten campos para pasar el test.

El panel se omite en el documento demo, cuya CSP es más estricta. Esa condición es constante por documento y no depende de hidden/floating/docked. No se amplió CSP ni se cambió Main/Preload. En workspace/bienvenida, contenido y PTYS permanecen montados.

La prueba específica espera el prompt y el layout final de startup antes de tomar su baseline de cuadrícula: el arranque inicial puede ajustar filas independientemente del panel. Cierra explícitamente su PTY y deja drenar ConPTY antes de salir. Durante el desarrollo se observó un cierre nativo 0xC0000409 después de assertions y otra ejecución legacy con salida 127; no se modificó el motor para ocultarlos. Las últimas ejecuciones registradas terminaron correctamente, pero no certifican estabilidad prolongada del cierre nativo.

## Capturas

- [Consumidor neutro instalado desde npm pack](neutral.png).
- [Órbita flotante](orbita-floating.png).
- [Órbita anclada](orbita-docked.png).

El anclado puede mostrar foco visible ocre; ese outline es un estado accesible, distinto del borde del marco. El tema consumidor reproduce medidas/paleta/cabecera de Stitch, no los datos de proyectos/Git de los mocks. El contenido muestra que la funcionalidad de proyectos no está disponible. No se afirma equivalencia pixel a pixel entre escenas distintas ni se modificaron las referencias originales.

## Límites pendientes

- Publicación npm, licencia pública y disponibilidad del nombre no aprobadas; no se hicieron.
- Solo se ejecutó esta combinación Angular/Chromium/Windows. Otros navegadores, versiones Angular, SSR/hidratación, Shadow DOM, móviles, lectores de pantalla y DPI/multimonitor físicos necesitan su propia matriz.
- Popover API/ResizeObserver son requisitos, sin fallback que simule escapar clipping. No hay arrastre flotante, posicionamiento arbitrario, diálogos, tooltips o componentes extra anticipados.
- Las últimas regresiones pasan, pero se observaron intermitencias de automatización/foco/teardown descritas arriba. No se declara toda la validación prolongada cerrada.
- El watcher de librería y producción comparten output normal: detener watch antes de pack/build de distribución. La prueba automatizada validó emisión/rebuild APF aislada, no modificó el servidor 4300 del usuario. Electron no se recarga automáticamente con sesiones activas.
- Se actualizó el clonador de build limpio para incluir `projects/`; no se repitió un npm ci completo en un nuevo clon para esta entrega. La instalación normal de las nuevas dependencias y la instalación local del tarball sí se ejecutaron.
- No se ha reinstalado ni publicado el ejecutable por esta intervención; solo se creó y ejecutó la copia de validación aislada. Otros cambios concurrentes de empaquetado/portapapeles pertenecen a su trabajo original.
- No se implementó negocio de Project Workspace, Git, agentes o persistencia de paneles. No se migraron terminales, DirectoryPicker ni SpatialWindowFrame.

Los cambios concurrentes del usuario, incluido el índice Git y las correcciones de portapapeles, se conservaron. No se ejecutaron operaciones de stage o commit. La evidencia corresponde al working tree probado, no a un commit limpio.

## Popover · 2026-12-18

Windows x64, Node 24.18.0, npm 11.16.0, Angular Core/CDK/Forms 22.3.3, CLI 22.3.1, Electron 45.7.0. El paquete privado permanece en 0.1.0. No se publicó ni se instaló la aplicación.

- La consulta inicial al registro npm falló con EACCES en el entorno restringido. La instalación de CDK sin fijar Forms produjo ERESOLVE con Forms 22.3.4. Se instalaron ambos a 22.3.3 y se actualizó el lockfile.
- `npm run test:ui` falló inicialmente al resolver la API. Se corrigió la ruta relativa de las pruebas y se validaron 15 casos. Dos regresiones adicionales reprodujeron el cierre en ngOnInit y el foco al abandonar una vista previa. Tras corregirlas pasaron 17/17 pruebas con Vitest y jsdom. La validación final, incluyendo dimensiones, cierre configurable y foco, pasó 18/18 con código 0.
- `npm run build`, `npm run build:desktop` y `npm run build:renderer` finalizaron con código 0. SHA-256 del renderer main-4UJD2KRP.js `20423CA6A9A5A2E84F6E2230EF6D117069CC6921BBBC8905B6111F44FF0D01DF`.
- `npm run test:ui:package` validó los peers, APF y la compilación del consumidor de npm pack. SHA-256 del paquete actualizado `BBAC55073A9E15053A76FA504F868362454C5154146473506EF290B08218BFBE`. SHA-1 inicial `6d9c8113f18c5ed1f5446d9a2b9ece9529d76d34`.
- `node tests/floating-design-desktop.cjs` verificó selector, paleta, ramas y posición alternativa junto al borde inferior derecho con cierre limpio. `npm run test:workspaces:desktop` alcanzó la comprobación de 480 × 360 y falló después por consultar una tarjeta tras desmontar la plantilla. Se movió la aserción antes del cierre. La siguiente ejecución falló al comprobar la baja persistida con el selector cerrado. Se reabre cuando corresponde para verificar las cuatro tarjetas.
- No se certificaron otros sistemas, SSR, Shadow DOM ni navegadores externos.
- Tras recompilar Desktop con código 0, el intento local de repetición quedó bloqueado antes del arranque por la ACL de Electron en el entorno restringido. No se modificaron permisos. Queda pendiente confirmar el cierre completo de F15 fuera de ese entorno.

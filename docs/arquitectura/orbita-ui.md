# Arquitectura de Orbita UI

Implementación inicial autorizada; versión de librería **0.1.0**, independiente de la versión de Órbita. No incorpora funcionalidades de Project Workspace ni se publica externamente.

## Responsabilidades y dependencias

```text
projects/orbita-ui                       src/renderer
  ContextualPanel / IconButton     ←       ApplicationShell (consumidor)
  defaults y CSS neutros                   styles/themes/_orbita-ui.scss
  public-api.ts                           features/*: datos y operaciones
                                          workspace: cámara, marcos, terminales
```

La dependencia apunta del consumidor a la librería, nunca al revés. El paquete no conoce Electron, Node de runtime UI, PTYS, Git, rutas, proyectos, workspaces, agentes, servicios/estado de negocio, fuentes o Material Symbols. Solo Angular/Core, Common y tslib. No se añaden servicios globales, registro de iconos o catálogo anticipado de controles.

`DirectoryPicker`, portapapeles y `SpatialWindowFrame` permanecen donde estaban: mezclan contratos de terminal/Windows o geometría espacial que no pertenecen a un panel genérico. Se han conservado también cambios concurrentes en esos archivos; no se les aplica una migración masiva.

## Estructura y convenciones

- `projects/orbita-ui/src/public-api.ts`: clases y tipos públicos; no comodines hacia internals.
- `src/lib/contextual-panel/`: TS, HTML, CSS y specs.
- `src/lib/icon-button/`: componente sobre botón nativo y CSS.
- `styles/neutral.css`: tema opcional con alcance explícito.
- `docs/`: contratos de componentes y tabla de tokens, empaquetados junto al CHANGELOG.
- `tests/fixtures/orbita-ui-consumer/`: consumidor de pruebas, no parte del paquete ni del ejecutable.
- `src/renderer/styles/themes/_orbita-ui.scss`: adaptador de identidad de Órbita, no se distribuye con Orbita UI.

IconButton es un componente con selector atributo sobre un botón nativo, en lugar de una directiva sin estilos, para empaquetar CSS encapsulado sin una hoja global obligatoria.

Prefijo `oui`; clases exportadas `ContextualPanel` e `IconButton`, tipos `PanelMode` y `PanelHeaderContext`. Los slots son atributos de proyección, no componentes vacíos nuevos. Helpers de resize/medición permanecen privados hasta otra necesidad real. `src/shared` sigue reservado para contratos entre procesos y no se usa para esta librería.

## Construcción oficial y consumo

Se ejecutó el generador oficial Angular 22 (`ng generate library`, standalone), controlando instalación y cambios TS. El builder generado es **`@angular/build:library`**, que emite APF: FESM2022, declaraciones, exports y compilación partial. `@angular/build:ng-packagr` está deprecado en la versión instalada; no se añade ng-packagr.

El `tsconfig.lib.json` hereda strict y declara DOM, sin tipos Node; `strictTemplates=true`. Las pruebas usan full, distribución partial y watch development full/declaration maps según el builder oficial. No se desactivan comprobaciones.

El alias de `tsconfig.renderer.json` resuelve `orbita-ui` a `dist/orbita-ui`, no a fuentes. No se añade un alias global que afecte Main/Preload. `build:renderer` construye primero la librería y luego el proyecto explícito workspace-espacial: con varios proyectos, `ng build` sin nombre deja de ser una base segura. Main/Preload y la seguridad IPC no cambian.

El renderer incorpora los estilos embebidos de los componentes en su bundle. `neutral.css` tiene export público propio y se copia como asset del APF. `sideEffects: ["**/*.css"]` conserva imports CSS intencionados. El tema de Órbita se compila desde SCSS del consumidor. No se requiere exponer nuevos recursos, buscar archivos fuente en runtime ni ampliar el protocolo Electron/CSP. La allowlist de Forge ya incluye el renderer compilado y excluye los nuevos fixtures y fuentes.

### Watch

`npm run serve:renderer` y `npm run watch:renderer` ejecutan primero `scripts/ensure-ui-build.cjs`: si faltan el manifest, declaraciones, bundle o CSS públicos, compilan la librería en modo development con el builder oficial; si el paquete está completo no lo tocan, para no interferir con un watcher activo. No comprueba antigüedad de fuentes: para editar la librería sigue siendo necesario watch. Un fallo del build previo detiene el consumidor. No cambiar el alias a fuentes internas para ocultar TS2307/NG1010.

Dos terminales: `npm run watch:ui`, esperar primer build, y `npm run serve:renderer` si no existe ya un servidor en 4300. El dev-server observa el paquete emitido. También hay `watch:renderer` para salida offline. No se cambia el servidor existente ni se matan procesos del usuario. No se habilita recarga automática de Electron con PTYS activas.

`check-ui-watch.cjs` prueba output aislado, sonda CSS y restauración; no sustituye archivos concurrentes completos. Producción/pack siempre reconstruyen partial; detener el watcher normal antes para evitar escritores concurrentes en `dist/orbita-ui`. El watcher puede limpiar su output durante el primer build: esperar que termine antes de iniciar el consumidor. Si Angular se inició mientras faltaba el paquete y conserva TS2307/NG1010, reiniciar ese servidor una vez terminada la compilación. `ng serve workspace-espacial` directo evita el guard de npm y requiere construir previamente `orbita-ui`. `npm run test:ui:prerequisite` verifica el arranque con output ausente/incompleto, el no-op con watcher listo y propagación de fallos.

## Temas y tokens como API

**Adaptación Floating (2026-12-18):** la aplicación actualiza únicamente el adaptador del consumidor con la paleta negro-azulada, radios y elevación de las nuevas referencias. Los apartados Warm Graphite describen la integración inicial. [Análisis y pruebas vigentes](estructura-del-proyecto.md#adaptación-visual-floating-2026-12-18). No se cambian API, defaults, peers ni versión de Orbita UI.

Los componentes usan `var(--oui-..., fallback)` sin fijar defaults en cada host. Permiten personalización global, por contenedor y por instancia. El tema neutro opcional es opt-in, sin reset de html/body ni reglas sobre botones/inputs ajenos. No usa Tailwind, fuentes externas, `::ng-deep` o `!important`.

Paleta, tipografía, bordes, espaciado, dimensiones, estados y sombras se detallan en `projects/orbita-ui/docs/tokens.md`; esos nombres/defaults son parte del contrato público. Los valores `--_oui-*` son privados. Inputs funcionales, como width y límites, no se sustituyen por tokens decorativos; la precedencia está documentada.

Warm Graphite mapea los tokens semánticos a `--orbita-*` y conserva fuentes/iconos locales y medidas de Stitch. Las plantillas originales no se modifican. Los encabezados flotante/anclado se adaptan con la API de template, sin introducir sus iconos en el paquete genérico. La integración inicial mostraba un placeholder. [F12](../especificaciones/fase-12.md) lo sustituye por contenido real de `features/projects`, sin modificar la librería ni inventar proyectos, Git o agentes.

## Estados, layout y foco

`mode` y `width` usan modelos Angular; el Shell consume sus eventos y coordina layout. En floating la columna reservada es 0; en docked usa grid con anchura preferida y límite de 50% del contenedor. La librería no modifica cámara ni dimensiones de marcos. El workspace permanece montado, también durante bienvenida. Un ResizeObserver del Shell ajusta los límites funcionales del panel anclado al 50% disponible, también por debajo de 200px en ventanas estrechas, manteniendo aria-valuemin/now/max coherentes.

El panel se instancia solo en los documentos de workspace/bienvenida; la condición es constante durante la vida del documento, no depende del modo. Así la ruta demo mantiene su CSP estricta sin inyectar estilos de componentes adicionales; no se amplía CSP ni IPC. Una única sección y proyección se mantienen entre todos los modos, incluido hidden. Cambiar Popover API/visibilidad no recrea el editor proyectado. Se restaura el foco retenido tras hidePopover; el cierre no roba foco de otro contenido. No hay trap modal. El separador ofrece resize por teclado y puntero, con cancelación y limpieza. El contenido oculto sigue vivo: sus operaciones son responsabilidad de su propietario.

Para ContextualPanel se mantiene Popover API nativa porque escapa clipping/transformaciones conservando la ascendencia de tema. CDK no está justificado para este panel no modal. Reevaluar ante un diálogo modal, portales o posicionamiento avanzado; cualquier overlay movido bajo body deberá recibir su tema explícitamente. No sustituir top layer por un z-index más alto.

## Procedimiento obligatorio para próximas incorporaciones

1. **Inventariar:** revisar public-api, README, docs de componentes y consumidores existentes antes de crear UI.
2. **Clasificar:** presentación/interacción genérica → candidata a Orbita UI; datos, comandos, archivos, proyectos o coordinación espacial → aplicación. Eliminar dependencias de negocio antes de extraer.
3. **Justificar:** necesidad concreta y aprobada, no una lista especulativa. Reutilizar componente/configuración/proyección existente si basta.
4. **Diseñar contrato:** inputs/modelos/outputs, slots/templates, foco, teclado, tamaños y tokens. Preferir semántica HTML nativa. Evitar APIs nuevas para detalles que pueden permanecer privados.
5. **Evaluar compatibilidad:** consumidores, Angular peers, cambios de defaults/tokens, estilos y comportamiento. No ampliar rangos solo por compilación aparente ni desactivar strict.
6. **Implementar mínimo:** standalone, estilos encapsulados y fallbacks neutros; sin dependencias del consumidor. Mantener el tema de cada aplicación fuera del paquete.
7. **Probar:** TestBed por API pública, consumidor neutro, personalización en tres niveles, teclado/foco, APF partial y consumo desde npm pack. Añadir pruebas nativas si hay geometría/overlays.
8. **Integrar progresivamente:** sustituir un consumidor real y comprobar regresiones antes de migrar otros. No desmontar PTYS para reorganizar presentación.
9. **Documentar y versionar:** API, eventos, tokens/defaults, ejemplos, accesibilidad y límites; actualizar README/CHANGELOG y arquitectura si cambia una decisión.
10. **Revisar distribución:** CSS/documentos/exportaciones presentes, deep imports bloqueados, sin fixtures o dependencias de negocio. Publicar solo con autorización independiente.

## Pruebas y versionado

Vitest 5.1.2 + jsdom 31.3.0 son dependencias **solo de desarrollo**, usadas por el runner oficial `@angular/build:unit-test`; no se incluye su runtime en la librería ni Electron. TestBed simula Popover/medidas/pointer capture: no se presenta como prueba nativa. El fixture instalado desde `.tgz` y ejecutado en Chromium/Electron verifica top layer, herencia de tema, foco/selección, estado, resize y retorno de foco reales. El Shell real comprueba reserva de columna conservando ID/cuadrícula de PTY y cámara.

`verify-ui-package.cjs` comprueba imports, peers, FESM partial, CSS instalado y bloqueo de deep imports. El consumidor usa las dependencias Angular existentes sin duplicarlas. [Resultados reales y pendientes](../validacion/orbita-ui/README.md).

La versión inicial independiente es 0.1.0. Se bloquea publicación accidental con private=true y se conserva UNLICENSED hasta decidir licencia. En 0.x, cambios incompatibles requieren minor y guía de migración, fixes compatibles patch. Revisar compatibilidad en cada cambio; no se promete soporte probado fuera de Angular 22.3.3/Chromium del entorno registrado. La publicación npm, SSR/hidratación, Shadow DOM, navegadores adicionales y certificación con lectores de pantalla quedan pendientes.

## Popover conectado · 2026-12-18

[Popover](../../projects/orbita-ui/docs/popover.md) usa CDK Overlay, Portal y accesibilidad para anclaje, alternativas de posición y contenido dinámico. CDK 22.3.3 se comparte como peer y requiere Forms, fijado en la aplicación a 22.3.3 para alinear Core. El portal se inserta junto al origen en top layer para conservar el tema. El selector de espacios y las ramas consumen plantillas. Crear un espacio, agentes y perfiles conservan sus diálogos modales. No se cambia ContextualPanel ni el ciclo de vida de terminales.

# Orbita UI · 0.1.0

Librería Angular standalone pequeña, reutilizable y sin lógica de negocio. Versionado independiente de Órbita. **Privada y no publicada**; `npm pack` permite distribución local. Antes de publicar habrá que decidir licencia, nombre disponible y política de compatibilidad.

## Alcance y compatibilidad

- `ContextualPanel`: panel no modal oculto, flotante o anclado, con resize y proyección estable.
- `IconButton`: componente sobre un botón HTML nativo.
- [Popover](docs/popover.md): panel contextual conectado por servicio o directiva.
- [ModalPanelDirective y PanelHeader](docs/modal-panel.md): ciclo de diálogo nativo y encabezado opcional, con composición libre (ampliación aditiva sin publicar).
- Angular peers `@angular/core`, `@angular/common` y `@angular/cdk` >=22.3.3 <23; comprobado con 22.3.3. RxJS ^7.8.2 y Forms compatible como peer de CDK. Dependencia `tslib ^2.9.1`.
- No requiere Tailwind, Electron, Material Symbols, fuentes, servicios o tokens de Órbita.
- Runtime de navegador con Popover API y ResizeObserver. Validación real en Chromium 156/Electron 45.7 Windows x64; otros navegadores, SSR/hidratación y Shadow DOM no certificados.
- Builder oficial instalado de Angular 22: `@angular/build:library`, APF ESM/declaraciones y compilación **partial** para distribución. No usa el builder de ng-packagr deprecado.

## Construcción y consumo

Desde la raíz del repositorio, Node/npm según sus engines:

```sh
npm ci
npm run build:ui
npm run test:ui
npm run pack:ui
# Resultado: dist/orbita-ui-0.1.0.tgz
```

En otra aplicación Angular compatible:

```sh
npm install /ruta/orbita-ui-0.1.0.tgz
```

```ts
import { Component, signal } from '@angular/core';
import { ContextualPanel, IconButton, type PanelMode } from 'orbita-ui';

@Component({
  selector: 'example-panel',
  imports: [ContextualPanel, IconButton],
  template: `
    <button (click)="mode.set('floating')">Abrir inspector</button>
    <oui-contextual-panel label="Inspector" [(mode)]="mode" [(width)]="width">
      <button ouiPanelActions ouiIconButton label="Actualizar" (click)="refresh()">↻</button>
      <label>Borrador <input></label>
      <small ouiPanelFooter>Contenido del consumidor</small>
    </oui-contextual-panel>
  `,
})
export class ExamplePanel {
  readonly mode = signal<PanelMode>('hidden');
  readonly width = signal<number | undefined>(undefined);
  refresh(): void { /* Operación del consumidor. */ }
}
```

Los estilos de componentes están **embebidos en el FESM APF**: no hace falta importar una hoja para que funcionen. En aplicaciones con CSP estricta, configurar el nonce de estilos mediante el mecanismo oficial de Angular (`CSP_NONCE`/`ngCspNonce`); la librería no modifica cabeceras ni relaja CSP. El tema neutro opcional permite restablecer un contenedor frente a un tema superior:

```css
/* styles.css del consumidor; el paquete instalado exporta esta ruta. */
@import 'orbita-ui/styles/neutral.css';
```

```html
<section class="oui-theme-neutral">...</section>
<!-- Alternativa: data-oui-theme="neutral" -->
```

Importar exclusivamente desde `orbita-ui`. No importar `src/`, `lib/` o `fesm2022/`; las exportaciones del paquete impiden deep imports. La excepción pública CSS es `orbita-ui/styles/neutral.css`.

## Temas: global, contenedor e instancia

No hay un servicio global ni un reset automático. Las variables se heredan; los valores neutros son fallbacks CSS, no declaraciones en cada host que bloquearían la herencia.

```css
/* 1. Global de una aplicación. */
:root { --oui-surface: #fafafa; --oui-text: #222; --oui-font-family: Arial, sans-serif; }
/* 2. Contenedor; el popover mantiene su ascendencia DOM y su tema. */
.my-theme { --oui-surface: #202020; --oui-text: #eee; --oui-border: #555; --oui-focus: #e6ad60; }
/* 3. Instancia, sin modificar la librería. */
.my-inspector { --oui-panel-surface: #292929; --oui-panel-radius: 12px; --oui-panel-body-padding: 20px; }
```

La aplicación Órbita mantiene su adaptador en `src/renderer/styles/themes/_orbita-ui.scss`, fuera del paquete. Sus fuentes, iconos y Warm Graphite no se trasladan a la librería.

[Todos los tokens, defaults y precedencia](docs/tokens.md). La anchura funcional `width` tiene precedencia sobre `--oui-panel-width`; al redimensionar se emite una anchura explícita. Restablecer `width` a `undefined` vuelve a seguir el token.

## Desarrollo simultáneo

```sh
# Terminal 1: esperar el primer build y dejar el watcher activo.
npm run watch:ui
# Terminal 2: usar el servidor existente, o iniciar uno si no está ocupado 4300.
npm run serve:renderer
```

Órbita resuelve `orbita-ui` hacia **dist/orbita-ui**, nunca hacia fuentes internas. El watcher oficial emite el paquete y el dev-server observa ese resultado. `orbita-ui` está excluido del prebundle del dev-server para no conservar una copia optimizada obsoleta durante watch. El modo development usa compilación full y declaration maps, solo para desarrollo privado. `pack:ui` y el build de producción regeneran partial; no distribuir manualmente la salida de un watcher. Detener `watch:ui` antes de construir/verificar distribución o empaquetar producción: el watcher normal y producción comparten `dist/orbita-ui` y no deben escribir simultáneamente.

Para Electron offline: `npm run watch:renderer` puede observar los cambios del paquete, pero **no se recarga automáticamente una ventana con PTYS activas**. Compilar y arrancar/reabrir conscientemente con `npm run build` y `npm start`. HMR del navegador puede recrear componentes y no promete conservar sesiones de escritorio.

`node scripts/check-ui-watch.cjs` verifica build inicial, modificación CSS y restauración con salida aislada; elimina únicamente su propia sonda, sin sobrescribir cambios concurrentes.

## Pruebas

```sh
npm run test:ui             # TestBed + Vitest/jsdom; popover simulado, no prueba nativa
npm run test:ui:package     # npm pack, instalación local y build de consumidor neutro
npm run build              # Librería → renderer de Órbita → desktop/preload
npm run test:ui:desktop     # Consumidor empaquetado y Shell real en Chromium/Electron
```

El consumidor de pruebas comparte las dependencias Angular existentes mediante resolución normal de módulos, no instala otra copia de Angular, y usa la librería instalada desde el `.tgz`, no su código fuente. El test Electron comprueba top layer, clipping, foco/selección/estado proyectado, tokens en tres niveles, teclado/puntero y preservación de PTY/cámara al anclar. No demuestra compatibilidad universal o certificación con lectores de pantalla.

## Evolución

Antes de crear UI, revisar este catálogo. Mantener lo genérico aquí, los temas en el consumidor y los datos/operaciones en features. No añadir variantes o componentes hipotéticos. Toda modificación pública —incluidos tokens, slots, tipos y comportamiento de foco— requiere documentación, pruebas, evaluación de compatibilidad y entrada en [CHANGELOG](CHANGELOG.md).

[ContextualPanel](docs/contextual-panel.md) · [IconButton](docs/icon-button.md) · [ModalPanel / PanelHeader](docs/modal-panel.md) · [Tokens](docs/tokens.md).

En el repositorio, la arquitectura y el procedimiento de incorporación están en `docs/arquitectura/orbita-ui.md` (documento del proyecto, fuera del paquete).

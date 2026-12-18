# Popover

Panel contextual no modal. Importar desde `orbita-ui`. Requiere Angular y CDK >=22.3.3 <23, el peer Forms de CDK y RxJS ^7.8.2. CDK aporta los estilos estructurales. No requiere Material ni Tailwind.

## Directiva y plantilla

Agregar `PopoverDirective` a `imports` del componente standalone.

```html
<button [ouiPopover]="details">Detalles</button>
<ng-template #details let-ref="ref">
  <button (click)="ref.close()">Cerrar</button>
</ng-template>
```

También acepta un tipo de componente. Con `#panel="ouiPopover"` se puede llamar a `panel.open()` y `panel.close()`. Eventos `(opened)` y `(closed)` entregan referencia y resultado respectivamente. La destrucción de la directiva cierra el panel.

## Servicio y datos

```ts
import { Component, inject } from '@angular/core';
import { POPOVER_DATA, PopoverRef, PopoverService } from 'orbita-ui';

@Component({ template: '<button (click)="ref.close(true)">Aceptar {{ label }}</button>' })
class Choice {
  readonly label = inject(POPOVER_DATA) as string;
  readonly ref = inject<PopoverRef<boolean>>(PopoverRef);
}

@Component({ template: '<button #origin (click)="show(origin)">Elegir</button>' })
class Example {
  private readonly popovers = inject(PopoverService);
  show(origin: HTMLElement): void {
    const ref = this.popovers.open<string, boolean>(origin, Choice, { data: 'A' });
    ref.closed.subscribe(result => console.log(result));
  }
}
```

`open(origin, content, config?, injector?)` acepta también TemplateRef con `let-data` y `let-ref="ref"`. El token de datos entrega unknown. El consumidor define el contrato. `closed` emite una vez y completa, con undefined si se descarta. En uso programático cerrar la referencia al retirar el origen. El cuarto argumento permite resolver proveedores locales.

## Posición, estilo y anidamiento

```html
<button [ouiPopover]="list" [popoverConfig]="{position:'bottom-end', panelClass:'choices', maxHeight:320}">Opciones</button>
<ng-template #list>
  <button [ouiPopover]="details" [popoverConfig]="{position:'right', gap:10}">Ver detalles</button>
</ng-template>
```

Reutilizar la plantilla details anterior. El origen dentro del panel establece el parentesco. Escape cierra el superior, el clic en un hijo conserva el padre y cerrar el padre elimina sus descendientes. Un clic en el padre fuera del hijo cierra el hijo.

- Por defecto `bottom-start`, separación `gap` 6 y margen `margin` 8 px. `PopoverPosition` combina bottom/top con start/center/end, o left/right. CDK prueba alternativas y ajusta el panel al espacio disponible. Para scroll interno del consumidor registrar `cdkScrollable`.
- `width`, `minWidth`, `maxWidth` y `maxHeight` son opcionales, en px numéricos o unidades CSS. El contenido define la estructura. `panelClass` acepta una clase o un arreglo en el pane de CDK. Usar CSS global, por ejemplo `.choices { background: var(--surface, Canvas); color: CanvasText; }`.
- Globalmente configurar `{provide: POPOVER_DEFAULTS, useValue: {gap: 8}}` en el inyector raíz. Por contenedor asignar variables CSS como `.sidebar { --surface: white; }` en navegadores con Popover API e inserción inline. Por instancia usar `popoverConfig` o el tercer argumento del servicio. No hay tokens visuales obligatorios.
- La directiva acepta `trigger` click (predeterminado), hover (vista previa, clic para fijar, openDelay 160 y closeDelay 240 ms) o manual. Usar botones nativos. Flecha abajo mueve el foco al panel. La activación por teclado enfoca el primer control salvo autoFocus falso. El servicio y el clic de puntero conservan el foco salvo autoFocus verdadero. No hay captura de Tab ni rol impuesto. Definir roles y nombres accesibles en el contenido.
- `closeOnEscape`, `closeOnOutsideClick` y `restoreFocus` son verdaderos por defecto. El foco vuelve al origen si estaba en el panel al cerrar.

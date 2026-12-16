# ContextualPanel

Panel **no modal**, sin negocio ni persistencia. Selector `oui-contextual-panel`; importación pública `ContextualPanel`, `PanelMode`, `PanelHeaderContext` desde `orbita-ui`.

## Inputs y modelos

| API | Tipo/default | Contrato |
| --- | --- | --- |
| `label` | `string`, requerido | Nombre accesible de la región y título por defecto; aportar texto no vacío |
| `mode` | `PanelMode = 'hidden'` | Modelo: hidden, floating o docked; admite `[(mode)]` |
| `width` | `number \| undefined` | Modelo: undefined sigue el token CSS; números finitos se acotan |
| `minWidth` | `number = 200` | Mínimo de resize en píxeles; NaN/Infinity usan 200, negativo se acota a 0 |
| `maxWidth` | `number = 640` | Máximo en píxeles; inválido usa 640 y nunca queda por debajo del mínimo |
| `boundary` | `HTMLElement \| null = null` | Rectángulo del área flotante; por defecto viewport |
| `autoFocus` | `boolean = true` | Al abrir enfoca la región, sin atrapar Tab |
| `closeLabel` | `'Close panel'` | Nombre accesible del botón de cierre por defecto |
| `dockLabel` | `'Dock panel'` | Nombre del botón de anclaje |
| `undockLabel` | `'Undock panel'` | Nombre del botón de desanclaje |
| `resizeLabel` | `'Resize panel'` | Nombre del separador de resize |
| `headerTemplate` | `TemplateRef<PanelHeaderContext> \| null` | Sustituye la cabecera por defecto, no el contenido |

Los modelos generan `modeChange: PanelMode` y `widthChange: number | undefined`. No se emiten datos de negocio. Una interacción actualiza el modelo local y emite al padre; usar binding bidireccional para que el Shell mantenga su estado y su reserva de espacio sincronizados.

Métodos públicos: `open(mode = 'floating')`, `close()`, `toggleDock()`. `open` admite floating/docked; toggleDock no abre un panel oculto.

## Proyección y cabecera

- Proyección sin atributo: contenido principal.
- `[ouiPanelActions]`: acciones junto a pin/cierre en la cabecera por defecto.
- `[ouiPanelFooter]`: pie; el consumidor decide padding y semántica.
- `headerTemplate`: contexto `{ label, mode, close, toggleDock }`. Al sustituir la cabecera, el consumidor proporciona sus acciones allí; el slot de acciones por defecto no se muestra además.

```html
<ng-template #header let-label="label" let-close="close" let-toggleDock="toggleDock">
  <h2>{{ label }}</h2>
  <button (click)="toggleDock()">Cambiar anclaje</button>
  <button (click)="close()">Cerrar</button>
</ng-template>
<oui-contextual-panel label="Inspector" [(mode)]="mode" [headerTemplate]="header">
  <my-stateful-editor />
</oui-contextual-panel>
```

## Layout y personalización

Flotante: Popover API manual en top layer, fijo al inicio lógico del boundary y limitado al viewport. Conserva sus ancestros DOM y por tanto el tema. Observa resize, scroll y cambios class/style/dir en sus ancestros, sin bucle permanente de animation frames. No cierra por click exterior automáticamente: es un inspector no modal, no un menú efímero.

Anclado: vuelve al flujo normal. El consumidor debe reservar espacio; el componente no conoce ni modifica lienzos, cámaras o ventanas. Se conserva la anchura preferida al limitar temporalmente el espacio disponible. Un espacio flotante más pequeño puede reducir el mínimo efectivo por debajo de minWidth para mantener el panel dentro del viewport.

[Tokens completos y defaults](tokens.md): superficie, tipografía, gap, anchura, altura, cabecera/cuerpo, bordes, radios, sombras y separador. Para layout anclado usar grid/flex del Shell; no mover el panel a otro outlet al cambiar de modo.

## Conservación de estado

Una sola sección y un solo `<ng-content>` principal permanecen montados entre hidden/floating/docked. Se cambia visibilidad/Popover API, no una rama de contenido. Al anclar/desanclar se conserva el nodo enfocado y su selección, corrigiendo la restauración automática de foco del navegador. Las pruebas verifican identidad DOM, estado de componente, texto y selección nativa, y contador de destrucciones en 0.

La garantía no abarca destruir el padre, usar `@if` alrededor del panel, cambiar su key o trasladarlo a un portal distinto desde el consumidor. Ocultar no suspende servicios ni lógica del contenido: su propietario sigue siendo responsable del ciclo de vida de sus operaciones.

## Teclado y accesibilidad

- Región con `aria-label`, no `aria-modal` ni focus trap.
- Al abrir, foco en la región si autoFocus=true. Tab sigue el orden DOM nativo.
- Escape dentro del panel cierra, salvo evento ya consumido por contenido; fuera no lo intercepta.
- Cerrar devuelve foco al opener si el foco seguía dentro. No roba foco si ya se movió fuera.
- Pin/unpin conserva el foco del control o contenido actual.
- Separador vertical enfocable con aria-valuemin/max/now. Izquierda/derecha ajustan 8px; Shift ajusta 32px; Home/End van a límites. Flechas respetan RTL.
- Durante resize, Escape cancela el gesto y restaura la anchura original, sin cerrar; pointercancel/lostpointercapture también cancelan.

## Límites conocidos

Solo resize horizontal por el borde inline-end; no drag flotante, anclajes arbitrarios, menús, diálogos, animaciones o estado persistente. No se introduce CDK para este caso. Popover API y ResizeObserver son requisitos explícitos; no hay fallback que prometa escapar clipping en navegadores sin soporte. SSR/hidratación, Shadow DOM, lectores de pantalla y matriz multi-browser/multimonitor quedan por certificar. Las pruebas jsdom simulan Popover; la prueba Electron comprueba el comportamiento nativo.

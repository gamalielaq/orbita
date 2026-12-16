# IconButton

Componente standalone sobre `button[ouiIconButton]`, no sobre div/a. Se importa desde `orbita-ui` y mantiene eventos y semántica nativa. No tiene catálogo de iconos, fuentes ni servicios.

| Input | Tipo/default | Uso |
| --- | --- | --- |
| `label` | string requerido | `aria-label` del botón; aportar nombre no vacío |
| `type` | `'button' \| 'submit' \| 'reset'`, default button | No envía formularios accidentalmente |
| `disabled` | boolean, transform booleanAttribute, default false | Propiedad nativa disabled |

Outputs propios: ninguno. Usar `(click)` y eventos DOM. Para toggle, el consumidor controla `aria-pressed`; para controlar un panel aporta `aria-controls`/`aria-expanded` cuando proceda.

```html
<button ouiIconButton label="Actualizar" [disabled]="busy()" (click)="refresh()">
  <svg aria-hidden="true" viewBox="0 0 24 24" width="1em" height="1em">...</svg>
</button>
<button ouiIconButton label="Anclar" [attr.aria-pressed]="pinned()" (click)="toggle()">⌖</button>
```

La proyección puede ser SVG, texto o un icono propio del consumidor. Aportar `aria-hidden` al icono decorativo. No se infiere un nombre fiable de un glifo y no se implementa un tooltip usando aria-label.

[Tokens y defaults](tokens.md): control-size 32px, icon-size 16px, radio 4px, fondo transparente, hover neutro, color secundario, foco 2px y disabled-opacity .45. Se heredan globalmente, por contenedor o por instancia. El componente no impone tamaño/estilos a nodos proyectados ajenos; usar dimensiones relativas como 1em.

Teclado Enter/Espacio, Tab y disabled siguen el comportamiento nativo. El foco usa `:focus-visible`. El consumidor es responsable de contraste, tamaños táctiles adecuados, etiquetas traducidas y de no ejecutar acciones cuando elija usar solo `aria-disabled` en vez de disabled. No incluye loading, variantes de negocio, enlaces ni iconos de Material Symbols.

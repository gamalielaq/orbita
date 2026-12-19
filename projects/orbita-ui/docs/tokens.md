# Design Tokens · 0.1.0

Tokens públicos CSS, con los siguientes fallbacks incluso sin importar `neutral.css`. Son heredables desde `:root`, un contenedor o un host de componente. Una declaración más próxima al componente prevalece sobre una heredada. Ningún componente declara los defaults en su host. Los nombres `--_oui-*` son internos, no una API de personalización.

## Base

| Token | Default | Uso |
| --- | --- | --- |
| `--oui-surface` | `#fff` | Superficie base |
| `--oui-text` | `#111827` | Texto principal |
| `--oui-text-muted` | `#4b5563` | Iconos secundarios |
| `--oui-border` | `#d1d5db` | Bordes |
| `--oui-border-width` | `1px` | Borde del panel y cabecera |
| `--oui-focus` | `#2563eb` | Foco y control activo |
| `--oui-focus-width` | `2px` | Grosor del foco |
| `--oui-font-family` | `system-ui, sans-serif` en panel; `inherit` en botón sin tema | Tipografía; el tema neutro opt-in fija system-ui para ambos |
| `--oui-font-size` | `14px` | Texto del panel |
| `--oui-line-height` | `1.5` | Interlineado |
| `--oui-space` | `8px` | Separación de cabecera |
| `--oui-action-gap` | `4px` | Separación de acciones por defecto |
| `--oui-disabled-opacity` | `.45` | Botón nativo deshabilitado |

## ContextualPanel

| Token | Default | Uso |
| --- | --- | --- |
| `--oui-panel-surface` | `var(--oui-surface, #fff)` | Fondo del panel |
| `--oui-panel-header-surface` | `var(--oui-surface, #fff)` | Fondo de cabecera |
| `--oui-panel-width` | `320px` | Anchura preferida si `width` es undefined |
| `--oui-panel-max-height` | `480px` | Máximo flotante; además limitado por boundary/viewport |
| `--oui-panel-gap` | `16px` | Margen flotante; longitud en px, no calc/rem; acepta 0 |
| `--oui-panel-radius` | `6px` | Radio flotante |
| `--oui-panel-shadow` | `0 8px 24px #00000024` | Sombra flotante |
| `--oui-panel-docked-radius` | `0px` | Radio anclado |
| `--oui-panel-docked-border-width` | `var(--oui-border-width, 1px)` | Bordes del marco anclado; acepta 1–4 anchuras CSS, no altera el separador de cabecera |
| `--oui-panel-docked-shadow` | `none` | Sombra anclada |
| `--oui-panel-header-padding` | `8px 12px` | Padding de cabecera |
| `--oui-panel-title-weight` | `600` | Peso del título por defecto |
| `--oui-panel-title-font-family` | `var(--oui-font-family, system-ui, sans-serif)` | Familia del título de PanelHeader |
| `--oui-panel-title-font-size` | `14px` | Tamaño del título de PanelHeader |
| `--oui-panel-subtitle-font-size` | `12px` | Tamaño del subtítulo de PanelHeader |
| `--oui-panel-body-padding` | `12px` | Padding del contenido |
| `--oui-resize-hit-size` | `7px` | Zona interactiva de resize, hacia dentro del panel |
| `--oui-resize-color` | `#2563eb40` | Hover, foco y gesto del separador |

## IconButton

| Token | Default | Uso |
| --- | --- | --- |
| `--oui-control-size` | `32px` | Anchura y altura del botón |
| `--oui-control-radius` | `4px` | Radio |
| `--oui-control-border-width` | `0px` | Grosor de borde |
| `--oui-control-background` | `transparent` | Fondo en reposo |
| `--oui-control-color` | `var(--oui-text-muted, #4b5563)` | Color en reposo |
| `--oui-control-hover` | `#f3f4f6` | Fondo hover |
| `--oui-control-active-color` | `var(--oui-focus, #2563eb)` | Color con `aria-pressed=true` |
| `--oui-icon-size` | `16px` | Tamaño de fuente del icono; un SVG proyectado puede usar 1em |

Los alias de superficie/color usan fallbacks para seguir dinámicamente los tokens base. `neutral.css` restablece esos alias a `initial` (valor inválido garantizado de una custom property no registrada), activando los fallbacks en el punto de uso. Así un contenedor neutro no conserva accidentalmente alias especializados de un tema superior y cambiar su `--oui-surface` sigue afectando panel y cabecera. Importar la hoja no modifica nada fuera de `.oui-theme-neutral` o `[data-oui-theme="neutral"]`.

## Precedencia y límites

```css
:root { --oui-panel-width: 360px; --oui-font-family: sans-serif; }
.product-theme { --oui-surface: #222; --oui-text: #fafafa; --oui-focus: #ffc857; --oui-resize-color: #ffc85740; }
oui-contextual-panel.details { --oui-panel-width: 420px; --oui-panel-body-padding: 20px; }
```

Un input `width=380` o el resultado de un gesto prevalece sobre el token de anchura. Usar `width.set(undefined)` para volver al CSS. `minWidth`/`maxWidth` son límites funcionales de resize y de anchuras numéricas; no son tokens decorativos. La reserva de espacio anclado y cualquier límite adicional del layout pertenecen al consumidor. El contenido puede hacer scroll si no cabe.

Las variables deben contener valores CSS válidos. Mantener contraste suficiente, foco visible y targets adecuados al personalizar. La librería no certifica una combinación arbitraria de colores/dimensiones. La cabecera personalizada es responsabilidad del consumidor; sus estilos no se fuerzan mediante selectores internos ni `::ng-deep`.

`ModalPanelDirective` no impone tokens visuales. `PanelHeader` reutiliza los tokens base, espaciado, cabecera e IconButton, con los tres tokens tipográficos opcionales indicados arriba; no cambia el título interno de `ContextualPanel`.

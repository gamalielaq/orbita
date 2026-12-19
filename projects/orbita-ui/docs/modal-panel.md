# ModalPanel y PanelHeader

Ampliación aditiva sin publicar de Orbita UI 0.1.0. Importar `ModalPanelDirective`, `PanelHeader` y, si se necesita, `PanelCloseContext` desde `orbita-ui`. Sin dependencias nuevas ni cambios en `ContextualPanel` o `Popover`.

## Diálogo nativo y ciclo de vida

`dialog[ouiModalPanel]` es una directiva de comportamiento sobre `<dialog>`, exportada como `ouiModalPanel`. El navegador proporciona top layer, aislamiento modal del fondo y navegación de foco. No transforma un popover no modal en un diálogo ni traslada el contenido a otro árbol.

```html
<button #trigger (click)="panel.open(trigger)">Crear</button>
<dialog ouiModalPanel #panel="ouiModalPanel" aria-labelledby="create-title" aria-describedby="create-subtitle">
  <header ouiPanelHeader heading="Crear" subtitle="Elige una opción"
    headingId="create-title" subtitleId="create-subtitle" closeLabel="Cerrar" (closeRequested)="panel.close()">
    <span ouiPanelIcon aria-hidden="true">+</span>
    <button ouiPanelActions (click)="help()">Ayuda</button>
  </header>
  <main><label>Nombre <input autofocus></label></main>
  <footer><button (click)="panel.close()">Cancelar</button></footer>
</dialog>
```

Agregar ambas clases a `imports` del componente standalone. `help()` pertenece al consumidor.

| API | Contrato |
| --- | --- |
| `open(returnFocus?: HTMLElement)` | Abre mediante `showModal()`, reinicia el scroll del diálogo y registra el destino de foco; por defecto usa el elemento enfocado. Abrir de nuevo un diálogo abierto no emite otro evento. |
| `close()` | Cierra mediante la API nativa y completa una sola vez el ciclo. Todas las presentaciones de cierre deben llamar a este método. |
| `isOpen()` | Signal de solo lectura para observar el ciclo gestionado por la directiva. |
| `opened`, `closed` | Eventos `void`, una vez por apertura/cierre. Escape, clic exterior y cierres nativos de formularios sincronizan el mismo ciclo. Destruir el propietario cierra y limpia sin emitir `closed`. |
| `closeOnEscape` | `boolean`, true; admite atributo booleano. False consume la tecla Escape sin impedir el descarte exterior si sigue habilitado. Un evento de teclado ya consumido no provoca el cierre nativo. |
| `closeOnOutsideClick` | `boolean`, true; usa `closedby="any"`. False usa `closerequest` o `none` según Escape. El clic dentro no cierra. |

Un evento `cancel` ya prevenido por el propietario no se vuelve a procesar. Los eventos `close` nativos encolados de una apertura anterior no cierran una posterior. Usar los métodos de la directiva para abrir/cerrar, no modificar el atributo `open` manualmente. Se admite `form method="dialog"` mediante el evento nativo `close`.

El destino de retorno debe seguir conectado, visible y habilitado; se omite si pertenece a un ancestro `inert`, `hidden` o deshabilitado. Pasarlo explícitamente resuelve el caso de abrir desde un popover cuyo botón se destruye al cerrarse. `autofocus` en el contenido selecciona el foco inicial; si falta, se aplican las reglas nativas del navegador. No hay registro global de paneles ni listeners de documento añadidos por la directiva.

## Estructura y dimensiones libres

La directiva no añade estilos, wrappers, tamaños ni una cabecera obligatoria. Ancho, alto, máximos, posición, scroll, padding, backdrop y animación son CSS del consumidor sobre el `<dialog>` y sus hijos. Por ejemplo:

```css
.creation-panel {
  width: min(780px, calc(100vw - 16px));
  max-height: calc(100dvh - 64px);
  inset: 56px 0 auto;
  margin-inline: auto;
  padding: 0;
  overflow: auto;
}
```

Contenido y pie se componen con HTML/Angular normal, sin slots obligatorios. El cierre no destruye el contenido; el consumidor decide cuándo limpiar su borrador. No admite `[(open)]`: la única autoridad es el ciclo nativo gestionado por los métodos.

## Encabezado opcional

`header[ouiPanelHeader]` es presentación sobre un header nativo. No conoce el tipo de panel, anclaje, negocio o modalidad. También se puede usar en el `headerTemplate` de un `ContextualPanel`, conectando `closeRequested` a su callback `close`.

| API | Default / uso |
| --- | --- |
| `heading` | string requerido, título h2 |
| `subtitle` | `''`; omite el párrafo si está vacío |
| `headingId`, `subtitleId` | opcionales; el consumidor enlaza `aria-labelledby`/`aria-describedby` del panel |
| `showClose` | true, booleano; oculta solo el control de cierre |
| `closeLabel` | `'Close panel'`, nombre accesible del IconButton predeterminado |
| `closeTemplate` | `TemplateRef<PanelCloseContext> \| null`; sustituye solo la presentación del cierre |
| `closeRequested` | intención `void`; conectar siempre al cierre del propietario |
| `[ouiPanelIcon]` | icono/contenido inicial proyectado; su accesibilidad pertenece al consumidor |
| `[ouiPanelActions]` | controles adicionales antes del cierre; siguen operativos aunque `showClose=false` |

```html
<ng-template #customClose let-close="close">
  <button type="button" (click)="close()">Cerrar panel</button>
</ng-template>
<header ouiPanelHeader heading="Detalles" [closeTemplate]="customClose" (closeRequested)="panel.close()" />
```

El contexto de la plantilla es `{ close: () => void }`: emite la misma intención que la X predeterminada. Para reemplazar **todo** el encabezado, componer un `<header>` propio y llamar a `panel.close()`. Para prescindir de él, no renderizarlo y proporcionar `aria-label` u otro nombre accesible al diálogo. Ninguna de estas opciones necesita ampliar el contenedor.

El header reutiliza los tokens base, `--oui-space`, `--oui-action-gap`, `--oui-panel-header-padding`, `--oui-panel-header-surface`, `--oui-panel-title-weight` e IconButton. Añade tres tokens opcionales: `--oui-panel-title-font-family` (familia base), `--oui-panel-title-font-size` (14px) y `--oui-panel-subtitle-font-size` (12px). Todos tienen defaults neutros; fuentes, iconos y temas de producto pertenecen al consumidor.

## Verificación y límites

Pruebas de API pública en TestBed simulan el diálogo nativo para comprobar idempotencia, eventos, retorno de foco, cierres nativos, configuración, destrucción, estado conservado, acciones y cierre personalizado. El consumidor de `test:ui:package` compila ambos exports desde el paquete local. El recorrido de workspaces prueba el modal real, Escape/X/clic exterior, foco e inercia, tamaños y creación con PTY existentes.

Requiere un navegador con `<dialog>.showModal()` y `closedby` (Chromium de Electron del proyecto). No incorpora fallback, drag/resize, persistencia, gestor global ni soporte certificado de SSR/hidratación o lectores de pantalla. Estas capacidades no se extrapolan de las pruebas DOM simuladas.

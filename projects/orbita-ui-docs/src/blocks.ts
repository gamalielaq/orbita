import { Component, input, signal, resource, computed } from '@angular/core';
import { Page, groups } from './catalog';
import { IconExample } from './examples/icon';
import { HeaderExample } from './examples/header';
import { PanelExample } from './examples/panel';
import { ModalExample } from './examples/modal';
import { PopoverExample } from './examples/popover';
import { ServiceExample } from './examples/service';

@Component({selector:'doc-heading',template:`
  <div class="crumb">{{ groups[page().group] }} <span>/</span> {{ page().title }}</div>
  <h1>{{ page().title }}</h1><p class="lead">{{ page().summary }}</p>
`})
export class Heading { readonly page = input.required<Page>(); readonly groups = groups; }

@Component({selector:'doc-code',template:`
  <div class="source">
    <div>{{ language() }} <button (click)="copy()">{{ label() }}</button></div>
    <pre tabindex="0"><code>{{ code() }}</code></pre>
  </div>
`})
export class CodeBlock {
  readonly code = input.required<string>();
  readonly language = input('Código');
  readonly label = signal('Copiar');
  async copy() {
    try { await navigator.clipboard.writeText(this.code()); this.label.set('Copiado ✓'); }
    catch { this.label.set('Selecciona el texto'); }
    setTimeout(() => this.label.set('Copiar'), 2000);
  }
}

@Component({selector:'doc-table',template:`
  <div class="table"><table><thead><tr><th>Nombre</th><th>Tipo</th><th>Valor o comportamiento</th></tr></thead>
    <tbody>@for (row of rows(); track row) {<tr>@for (cell of row.split('|'); track $index){<td>{{ cell }}</td>}</tr>}</tbody>
  </table></div>
`})
export class ApiTable { readonly rows = input.required<string[]>(); }

@Component({selector:'doc-demo',imports:[CodeBlock, IconExample, HeaderExample, PanelExample, ModalExample, PopoverExample, ServiceExample],
template:`
  <div class="preview">
    <div class="preview-top"><span>Vista previa</span><small>● &nbsp;Interactivo</small></div>
    <div class="stage" [class.custom]="custom()">
      @switch (kind()) {
        @case ('icon') {<demo-icon/>}
        @case ('panel') {<demo-panel/>}
        @case ('header') {<demo-header/>}
        @case ('modal') {<demo-modal/>}
        @case ('popover') {<demo-popover [custom]="custom()"/>}
        @case ('service') {<demo-service [custom]="custom()"/>}
      }
    </div>
  </div>
  @if (!custom()) {
    @if (file.hasValue()) {<doc-code language="TypeScript + HTML" [code]="file.value()" />}
    @else if (file.error()) {<p role="alert">No se pudo cargar el ejemplo.</p>}
  }
`})
export class Demo {
  readonly kind = input.required<Page['demo']>();
  readonly custom = input(false);
  readonly file = resource({params:()=>this.kind(),loader:({params,abortSignal})=>source(params+'.ts',abortSignal)});
}

async function source(file:string, signal:AbortSignal) {
  const response = await fetch('examples/'+file,{signal});
  if (!response.ok) throw new Error(file);
  return response.text();
}

@Component({selector:'doc-tokens',imports:[ApiTable],template:`
  @if (file.error()) {<p role="alert">No se pudo leer el tema neutral.</p>}
  @if (id()==='colores') {
    <div class="swatches">@for (row of rows(); track row) {
      @if(row.includes('#')) {<div><i [style.background]="row.split('|')[1]"></i>{{ row.split('|')[0] }}</div>}
    }</div>
  }
  <doc-table [rows]="rows()"/>
`})
export class Tokens {
  readonly id=input.required<string>();
  readonly file=resource({loader:({abortSignal})=>source('neutral.css',abortSignal)});
  readonly rows=computed(()=>{
    const filters:Record<string,RegExp>={colores:/surface|text|color|focus$|border$|background|hover/,tipografia:/font|title|line-height/,espaciados:/space|gap|padding|size|panel-width|max-height/,bordes:/opacity|width|shadow|radius/};
    return [...(this.file.value()??'').matchAll(/(--oui-[\w-]+):\s*([^;]+);/g)]
      .filter(([,name])=>filters[this.id()]?.test(name)??true)
      .map(([,name,value])=>name+'|'+value+'|'+(value==='initial'?'Alternativa local':'Tema neutro'));
  });
}

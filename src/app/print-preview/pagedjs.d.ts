declare module '*/pagedjs/dist/paged.esm.js' {
  export class Previewer {
    preview(
      content: DocumentFragment,
      stylesheets: Record<string, string>[],
      renderTo: HTMLElement,
    ): Promise<unknown>
  }
}

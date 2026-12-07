// У пакета verovio нет типов; описываем только то, чем пользуемся.
declare module 'verovio/wasm' {
  const createVerovioModule: () => Promise<unknown>;
  export default createVerovioModule;
}

declare module 'verovio/esm' {
  export class VerovioToolkit {
    constructor(module: unknown);
    getVersion(): string;
    loadData(data: string): boolean | number;
    setOptions(options: Record<string, unknown>): void;
    select(selection: Record<string, unknown>): boolean | number;
    redoLayout(options?: Record<string, unknown>): void;
    renderToSVG(page?: number): string;
    getPageCount(): number;
    getMEI(options?: Record<string, unknown>): string;
    renderToTimemap(options?: Record<string, unknown>): unknown;
    getMIDIValuesForElement(xmlId: string): { pitch?: number; time?: number; duration?: number };
  }
}

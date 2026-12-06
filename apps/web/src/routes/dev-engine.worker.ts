/// <reference path="../../../../packages/notation-view/src/verovio.d.ts" />
/**
 * Шаг 0 переноса Verovio в Web Worker (docs/NOTATION_WORKER_PLAN.md): проверка, что Verovio с WASM запускается
 * в воркере MIDIWeb, и сколько он там считает. Временный, только для /dev/engine.
 */
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';

export type EngineProbeRequest = { type: 'load'; musicXml: string; widthPx: number };
export type EngineProbeReply =
  | { type: 'ready'; initMs: number; version: string }
  | { type: 'result'; loadMs: number; lineMs: number; layoutMs: number; svgMs: number; svg: string }
  | { type: 'error'; message: string };

const send = (reply: EngineProbeReply) => postMessage(reply);
const started = performance.now();
let toolkit: VerovioToolkit | null = null;

const ready = createVerovioModule().then((module) => {
  toolkit = new VerovioToolkit(module);
  send({ type: 'ready', initMs: Math.round(performance.now() - started), version: toolkit.getVersion() });
});
ready.catch((err: unknown) => send({ type: 'error', message: `Verovio не загрузился: ${String(err)}` }));

const SCALE = 50;

onmessage = (event: MessageEvent<EngineProbeRequest>) => {
  void ready.then(() => {
    const tk = toolkit!;
    try {
      const { musicXml, widthPx } = event.data;
      const t0 = performance.now();
      if (!tk.loadData(musicXml)) throw new Error('Verovio не смог загрузить MusicXML');
      const t1 = performance.now();
      // То, что сейчас делает measureScore до DOM: вся пьеса одной строкой.
      tk.setOptions({ scale: 40, pageWidth: 100000, pageHeight: 60000, adjustPageHeight: true, breaks: 'none', noJustification: true, header: 'none', footer: 'none', svgViewBox: true });
      tk.select({ measureRange: '1-end' });
      tk.redoLayout();
      tk.renderToSVG(1);
      const t2 = performance.now();
      // Первая страница: три такта на ширину экрана.
      tk.setOptions({ scale: SCALE, pageWidth: Math.round((widthPx * 100) / SCALE), pageHeight: 60000, adjustPageHeight: true, breaks: 'auto', noJustification: false, minLastJustification: 0, header: 'none', footer: 'none', svgViewBox: true });
      tk.select({ measureRange: '1-3' });
      tk.redoLayout();
      const t3 = performance.now();
      const svg = tk.renderToSVG(1);
      const t4 = performance.now();
      send({ type: 'result', loadMs: Math.round(t1 - t0), lineMs: Math.round(t2 - t1), layoutMs: Math.round(t3 - t2), svgMs: Math.round(t4 - t3), svg });
    } catch (err) {
      send({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  });
};

/**
 * Точка входа бандла WebView: Verovio рисует такты по сообщениям моста (src/protocol.ts).
 */
import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import type { HostToViewMessage, ViewToHostMessage } from './protocol';
import { prepareMusicXml, renderRange } from './render';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(data: string): void };
  }
}

function post(message: ViewToHostMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

let toolkit: VerovioToolkit | null = null;
let measureCount = 0;

function requireToolkit(): VerovioToolkit {
  if (!toolkit) throw new Error('Verovio ещё не загружен');
  return toolkit;
}

function handle(message: HostToViewMessage) {
  switch (message.type) {
    case 'load': {
      const tk = requireToolkit();
      if (!tk.loadData(prepareMusicXml(message.musicXml))) throw new Error('Verovio не смог загрузить MusicXML');
      const measures = readMeasures(message.musicXml);
      measureCount = measures.length;
      post({ type: 'loaded', measureCount, measures });
      return;
    }
    case 'render': {
      const tk = requireToolkit();
      const last = measureCount - 1;
      if (
        measureCount === 0 ||
        message.fromMeasure < 0 ||
        message.toMeasure > last ||
        message.fromMeasure > message.toMeasure
      ) {
        throw new Error(`Такты ${message.fromMeasure}–${message.toMeasure} вне диапазона 0–${last}`);
      }
      const started = performance.now();
      const svg = renderRange(tk, message);
      const target = document.getElementById('score');
      if (!target) throw new Error('Нет контейнера #score');
      target.innerHTML = svg;
      post({
        type: 'rendered',
        fromMeasure: message.fromMeasure,
        toMeasure: message.toMeasure,
        renderMs: Math.round(performance.now() - started),
        heightPx: Math.ceil(target.getBoundingClientRect().height),
      });
      return;
    }
    default:
      throw new Error(`Not implemented: ${message.type}`);
  }
}

// Очередь начинается с загрузки WASM: сообщения, пришедшие раньше, ждут её конца и идут строго по порядку.
let queue: Promise<void> = createVerovioModule()
  .then((module) => {
    toolkit = new VerovioToolkit(module);
    post({ type: 'ready', verovioVersion: toolkit.getVersion() });
  })
  .catch((err: unknown) => {
    post({ type: 'error', message: `Verovio не загрузился: ${err instanceof Error ? err.message : String(err)}` });
  });

const onMessage = (e: Event) => {
  const data = (e as MessageEvent<string>).data;
  queue = queue.then(() => {
    try {
      handle(JSON.parse(data) as HostToViewMessage);
    } catch (err) {
      post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  });
};
// react-native-webview доставляет сообщения на document (Android) и window (iOS)
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage);

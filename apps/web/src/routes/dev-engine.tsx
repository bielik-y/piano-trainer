import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { usePieces } from '@/features/library/queries';
import { useTitle } from '@/hooks/use-title';
import { useViewport } from '@/hooks/use-viewport';
import { fetchScoreXml } from '@/services/api/library';
import { NotationFrame, type ViewToHostMessage } from '@/services/notation/notation-frame';
import { Button, Panel, Screen, ScreenHeader } from '@/ui';

import type { EngineProbeReply } from './dev-engine.worker';

/**
 * Шаг 0 переноса Verovio в Web Worker (docs/NOTATION_WORKER_PLAN.md, только в разработке): одна и та же пьеса
 * «как сейчас» (iframe с Verovio) и «в воркере». Главное — самая длинная пауза главного потока: пока он занят,
 * шарик на полоске стоит, а тапы ждут.
 */

type Row = { label: string; cells: [string, string][]; maxPause: number; longPauses: number };

/**
 * Следит за главным потоком таймером каждые 10 мс: самая длинная пауза между срабатываниями и сколько пауз
 * дольше 100 мс. Таймер, а не кадры: кадры браузер может реже рисовать сам (фоновая вкладка, панель на ПК).
 */
function startPauseWatch() {
  let last = performance.now();
  let max = 0;
  let long = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    if (gap > max) max = gap;
    if (gap > 100) long++;
    last = now;
  }, 10);
  return () => {
    clearInterval(timer);
    const gap = performance.now() - last;
    return { maxPause: Math.round(Math.max(max, gap)), longPauses: long + (gap > 100 ? 1 : 0) };
  };
}

const ms = (v: number) => `${Math.round(v)} мс`;

export function DevEngineScreen() {
  useTitle('Ноты: воркер');
  const viewport = useViewport();
  const pieces = usePieces();
  const ready = (pieces.data ?? []).filter((p) => !p.deletedAt);
  const [pieceId, setPieceId] = useState<string>('');
  const chosen = pieceId || ready[0]?.id || FIXTURE;
  const [jit, setJit] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [svg, setSvg] = useState<string>('');
  const [frameRun, setFrameRun] = useState<{ key: number; xml: string } | null>(null);
  const worker = useRef<Worker | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const widthPx = () => Math.round(box.current?.clientWidth ?? 360);
  const add = (row: Row) => setRows((r) => [row, ...r]);

  /** В воркере. fresh — новый воркер (холодный старт: загрузка и компиляция WASM), иначе прежний. */
  async function runWorker(fresh: boolean) {
    setError(null);
    setBusy(fresh ? 'Воркер, первый запуск…' : 'Тот же воркер…');
    try {
      const xml = await scoreXml(chosen);
      const stop = startPauseWatch();
      const t0 = performance.now();
      let initMs = 0;
      let version = '';
      if (fresh || !worker.current) {
        worker.current?.terminate();
        const w = new Worker(new URL('./dev-engine.worker.ts', import.meta.url), { type: 'module' });
        worker.current = w;
        const first = await next(w);
        if (first.type !== 'ready') throw new Error(first.type === 'error' ? first.message : 'воркер не ответил');
        initMs = performance.now() - t0;
        version = first.version;
      }
      const w = worker.current;
      const t1 = performance.now();
      w.postMessage({ type: 'load', musicXml: xml, widthPx: widthPx() });
      const reply = await next(w);
      if (reply.type !== 'result') throw new Error(reply.type === 'error' ? reply.message : 'нет результата');
      const domStarted = performance.now();
      // Вставка и раскладка браузером — синхронно, чтобы замерить их, а не ожидание кадра.
      flushSync(() => setSvg(reply.svg));
      void box.current?.getBoundingClientRect().height;
      const total = performance.now() - t0;
      const pause = stop();
      add({
        label: fresh ? 'Воркер, первый запуск' : 'Тот же воркер, повтор',
        cells: [
          ...(fresh ? ([['Запуск воркера и WASM', `${ms(initMs)}${version ? ` · Verovio ${version}` : ''}`]] as [string, string][]) : []),
          ['Разбор MusicXML', ms(reply.loadMs)],
          ['Пьеса одной строкой (замеры)', ms(reply.lineMs)],
          ['Раскладка и SVG страницы', ms(reply.layoutMs + reply.svgMs)],
          ['Вставка на страницу', ms(total - (domStarted - t0))],
          ['Итого до нот', ms(total)],
          ['Из них ждали воркер', ms(domStarted - t1)],
        ],
        ...pause,
      });
    } catch (err) {
      setError(`Воркер: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  }

  /** Как сейчас: iframe с Verovio (тот же бандл, что на экране нот). */
  const frameState = useRef<{ t0: number; stop: () => { maxPause: number; longPauses: number }; ready?: number; loadMs?: number; rendered?: number; renderMs?: number } | null>(null);
  async function runFrame() {
    setError(null);
    setBusy('Как сейчас (iframe)…');
    try {
      const xml = await scoreXml(chosen);
      frameState.current = { t0: performance.now(), stop: startPauseWatch() };
      setFrameRun({ key: Date.now(), xml });
    } catch (err) {
      setError(`iframe: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(null);
    }
  }

  function onFrameMessage(message: ViewToHostMessage) {
    const st = frameState.current;
    if (!st) return;
    const now = performance.now() - st.t0;
    if (message.type === 'ready') st.ready = now;
    if (message.type === 'loaded') st.loadMs = message.loadMs;
    if (message.type === 'error') setError(`iframe: ${message.message}`);
    if (message.type === 'rendered' && st.rendered === undefined) {
      st.rendered = now;
      st.renderMs = message.renderMs;
      // Ещё 1,5 с: в это время iframe рисует соседние страницы заранее — паузы тоже считаем.
      setTimeout(() => {
        const pause = st.stop();
        frameState.current = null;
        add({
          label: 'Как сейчас (iframe)',
          cells: [
            ['Запуск iframe и WASM', ms(st.ready ?? 0)],
            ['Разбор MusicXML', ms(st.loadMs ?? 0)],
            ['Замеры, масштаб, первая страница', ms(st.renderMs ?? 0)],
            ['Итого до нот', ms(st.rendered ?? 0)],
          ],
          ...pause,
        });
        setBusy(null);
      }, 1500);
    }
  }

  const frameStarted = useRef(0);

  return (
    <Screen label="Ноты в воркере">
      <ScreenHeader eyebrow="Шаг 0 · проверка" title="Ноты: воркер" />

      <Panel title="Устройство">
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: 'var(--ink2)', wordBreak: 'break-word' }}>
          Worker: {typeof Worker === 'function' ? 'есть' : 'нет'} · WebAssembly: {typeof WebAssembly === 'object' ? 'есть' : 'нет'} · ядер:{' '}
          {navigator.hardwareConcurrency || '?'}{' '}
          · защищённая страница: {window.isSecureContext ? 'да' : 'нет'} ({location.protocol.replace(':', '')})
          <br />
          Окно {viewport.width}×{viewport.height}, экран {window.screen.width}×{window.screen.height} · безопасные зоны: сверху {Math.round(viewport.insets.top)}, справа{' '}
          {Math.round(viewport.insets.right)}, снизу {Math.round(viewport.insets.bottom)}, слева {Math.round(viewport.insets.left)}
          <br />
          {navigator.userAgent}
        </p>
      </Panel>

      <div style={{ height: 14 }} />
      <Panel title="Скорость JavaScript">
        <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--ink3)' }}>
          Цикл с вызовом функции и массивом, 20 млн шагов. С JIT — десятки миллисекунд (ПК: 27 мс), без JIT — больше секунды (ПК без JIT: 1,2 с).
        </p>
        <Button size="md" tone="sec" hug disabled={busy !== null} onClick={() => setJit(jsLoop())}>
          Проверить
        </Button>
        {jit ? <p style={{ margin: '10px 0 0', fontSize: 15, fontWeight: 700 }}>{jit}</p> : null}
      </Panel>

      <div style={{ height: 14 }} />
      <Panel title="Шарик">
        <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--ink3)' }}>Его двигает главный поток: остановился — интерфейс занят, тапы ждут.</p>
        <Ball />
      </Panel>

      <div style={{ height: 14 }} />
      <Panel title="Пьеса">
        <select value={chosen} onChange={(e) => setPieceId(e.target.value)} style={{ width: '100%', height: 40, fontSize: 15, borderRadius: 12, padding: '0 10px' }}>
          {ready.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
          <option value={FIXTURE}>Тестовая: «You've Got a Friend in Me» (без библиотеки)</option>
        </select>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          <Button size="md" hug disabled={!chosen || busy !== null} onClick={() => void runFrame()}>
            Как сейчас
          </Button>
          <Button size="md" hug disabled={!chosen || busy !== null} onClick={() => void runWorker(true)}>
            В воркере
          </Button>
          <Button size="md" tone="sec" hug disabled={!chosen || busy !== null || !worker.current} onClick={() => void runWorker(false)}>
            Тот же воркер ещё раз
          </Button>
        </div>
        {busy ? <p style={{ margin: '12px 0 0', fontSize: 14 }}>{busy}</p> : null}
        {error ? <p style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--red-ink)' }}>{error}</p> : null}
      </Panel>

      {rows.map((row, i) => (
        <div key={rows.length - i} style={{ marginTop: 14 }}>
          <Panel title={row.label}>
            <table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
              <tbody>
                {row.cells.map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ padding: '3px 0', color: 'var(--ink2)' }}>{k}</td>
                    <td style={{ padding: '3px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ padding: '6px 0 0', fontWeight: 700 }}>Самая длинная пауза интерфейса</td>
                  <td style={{ padding: '6px 0 0', textAlign: 'right', fontWeight: 700, color: row.maxPause > 100 ? 'var(--red-ink)' : 'var(--ink)' }}>{ms(row.maxPause)}</td>
                </tr>
                <tr>
                  <td style={{ padding: '3px 0', color: 'var(--ink2)' }}>Пауз дольше 100 мс</td>
                  <td style={{ padding: '3px 0', textAlign: 'right' }}>{row.longPauses}</td>
                </tr>
              </tbody>
            </table>
          </Panel>
        </div>
      ))}

      <div style={{ height: 14 }} />
      <Panel title="Что нарисовал воркер">
        <div ref={box} style={{ minHeight: 40 }} dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', '<svg style="display:block;width:100%;height:auto" ') }} />
      </Panel>

      {frameRun ? (
        <div style={{ height: 200, marginTop: 14 }}>
          <NotationFrame
            key={frameRun.key}
            ref={(h) => {
              if (h && frameStarted.current !== frameRun.key) {
                frameStarted.current = frameRun.key;
                h.post({ type: 'load', musicXml: frameRun.xml });
                h.post({ type: 'setLayout', widthPx: widthPx(), heightPx: 200, perScreen: 3, orientation: 'horizontal', flip: 'pages' });
                h.post({ type: 'goToPage', page: 0 });
              }
            }}
            onMessage={onFrameMessage}
            onFailure={(reason) => {
              setError(`iframe: ${reason}`);
              setBusy(null);
            }}
          />
        </div>
      ) : null}
    </Screen>
  );
}

/** Пьеса из репозитория: ей не нужна библиотека (например, в Safari, где у устройства своя пустая библиотека). */
const FIXTURE = 'fixture';

async function scoreXml(id: string): Promise<string> {
  if (id !== FIXTURE) return fetchScoreXml(id);
  return (await import('../../../../packages/score-core/fixtures/friend-in-me.musicxml?raw')).default;
}

/** Цикл с вызовом маленькой функции и типизированным массивом: с JIT и без него разница в десятки раз. */
function step(v: number, i: number): number {
  return ((v ^ (i << 1)) + 1) | 0;
}
function jsLoop(): string {
  const a = new Int32Array(1024);
  const t0 = performance.now();
  for (let i = 0; i < 20_000_000; i++) a[i & 1023] = step(a[(i + 1) & 1023]!, i);
  const elapsed = performance.now() - t0;
  return `${Math.round(elapsed)} мс (контроль: ${a[5]})`;
}

/** Ответ воркера на следующий запрос. */
function next(w: Worker): Promise<EngineProbeReply> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('воркер не ответил за 30 с')), 30_000);
    w.onmessage = (e: MessageEvent<EngineProbeReply>) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    w.onerror = (e) => {
      clearTimeout(timer);
      reject(new Error(e.message || 'ошибка воркера'));
    };
  });
}

/** Шарик, который двигает главный поток через requestAnimationFrame (не CSS-анимация: та идёт и без него). */
function Ball() {
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = requestAnimationFrame(function tick(now) {
      const x = (Math.sin(now / 300) + 1) / 2;
      if (dot.current) dot.current.style.left = `calc(${x} * (100% - 24px))`;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div style={{ position: 'relative', height: 24, borderRadius: 12, background: 'var(--bg)', boxShadow: 'var(--in)' }}>
      <div ref={dot} style={{ position: 'absolute', top: 0, width: 24, height: 24, borderRadius: 12, background: 'var(--blue)' }} />
    </div>
  );
}

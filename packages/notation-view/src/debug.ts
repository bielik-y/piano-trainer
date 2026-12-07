/**
 * Отладочная страница (только pnpm dev): играет роль React Native —
 * шлёт в бандл сообщения протокола и печатает ответы.
 */
import { createWaitMatcher, noteName, type WaitMatcher, type WaitUpdate } from '@piano/practice-engine';
import type { MeasureInfo } from '@piano/score-core';
import friendInMe from '../../score-core/fixtures/friend-in-me.musicxml?raw';
import readingBasic from '../../score-core/fixtures/reading-basic.musicxml?raw';
import waitCases from '../../score-core/fixtures/wait-cases.musicxml?raw';
import chopin from '../../../services/omr-worker/bench/data/reference/chopin-prelude-e-minor.musicxml?raw';
import entertainer from '../../../services/omr-worker/bench/data/reference/joplin-entertainer.musicxml?raw';
import mozart from '../../../services/omr-worker/bench/data/reference/mozart-k545-1.musicxml?raw';
import {
  headerFor,
  pageCount,
  pageForMeasure,
  pageRange,
  repage,
  type Orientation,
  type PerScreen,
} from './paging';
import type { HostToViewMessage, ViewToHostMessage } from './protocol';

const FIXTURES: Record<string, string> = {
  'reading-basic (2 руки, затакт, 4/4 → 3/4)': readingBasic,
  'friend-in-me (из библиотеки, видна одна рука)': friendInMe,
  'chopin-prelude-e-minor (эталон)': chopin,
  'joplin-entertainer (эталон, 92 такта)': entertainer,
  'mozart-k545-1 (эталон, 73 такта)': mozart,
  'wait-cases (аккорд, лига, форшлаг, унисон)': waitCases,
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const logEl = $('log');
const infoEl = $('info');

let measures: MeasureInfo[] = [];
let perScreen: PerScreen = 1;
let orientation: Orientation = 'horizontal';
let page = 0;
let ready = false;

function log(line: string) {
  logEl.textContent = `${new Date().toLocaleTimeString()}  ${line}\n${logEl.textContent}`;
}

function send(message: HostToViewMessage) {
  window.postMessage(JSON.stringify(message), '*');
}

/** Как это делает RN: раскладка уходит при смене ширины, масштаба и числа тактов, страница — при листании. */
function sendLayout() {
  if (!ready || measures.length === 0) return;
  const widthPx = Number($<HTMLInputElement>('width').value);
  $('score').style.width = `${widthPx}px`;
  const heightPx = Number(new URLSearchParams(location.search).get('h') ?? 300);
  send({ type: 'setLayout', widthPx, scale: Number($<HTMLInputElement>('scale').value), heightPx, perScreen, orientation });
  send({ type: 'goToPage', page });
}

function updateInfo() {
  const header = headerFor(pageRange(page, measures.length, perScreen), measures);
  if (!header) return;
  infoEl.textContent = `${header.label} · размер ${header.timeSig.beats}/${header.timeSig.beatType} · стр. ${page + 1}/${pageCount(measures.length, perScreen)}`;
  $<HTMLButtonElement>('prev').disabled = page === 0;
  $<HTMLButtonElement>('next').disabled = page >= pageCount(measures.length, perScreen) - 1;
}

function goTo(next: number) {
  page = Math.min(Math.max(0, next), pageCount(measures.length, perScreen) - 1);
  updateInfo();
  send({ type: 'goToPage', page });
}

function loadSelected() {
  const xml = FIXTURES[$<HTMLSelectElement>('fixture').value];
  matcher = null;
  if (xml) send({ type: 'load', musicXml: xml, practice: practiceOn });
}

// ───────── Режим практики: роль экрана — движок решает, бандл рисует (docs/PRACTICE_WAIT_PLAN.md) ─────────

let practiceOn = new URLSearchParams(location.search).get('practice') === '1';
let matcher: WaitMatcher | null = null;
/** С какой доли начали: к ней ведёт «Заново». */
let startGroup = 0;
let octave = 4;
let firstShown = 0;
let lastShown = 0;

/** Курсор на текущую долю; если она не на экране — листаем к её такту. */
function sendCursor() {
  if (!matcher) return;
  const g = matcher.current();
  send({ type: 'practiceCursor', ids: g ? [...g.ids] : [], taken: matcher.taken() });
  if (g && (g.measureIndex < firstShown || g.measureIndex > lastShown)) send({ type: 'goToMeasure', index: g.measureIndex });
  const s = matcher.summary();
  const bar = g ? (measures[g.measureIndex]?.number ?? String(g.measureIndex + 1)) : '';
  $('practice-info').textContent = g
    ? `${s.free ? `С такта ${bar} · без зачёта` : 'Ожидание'} · ждём ${g.midis.map(noteName).join(' + ')} · верно ${s.correct}, ошибок ${s.extra}`
    : `Пройдено · точность ${Math.round(s.noteAccuracy * 100)} % · ${(s.durationMs / 1000).toFixed(1)} с${s.free ? ' · без зачёта' : ''}`;
}

function showUpdate(u: WaitUpdate) {
  if (u.completed) send({ type: 'practiceHit', ids: [...u.completed.ids] });
  if (u.wrong) {
    send({ type: 'practiceMiss', ids: u.wrong.ids, ghost: { nearId: u.wrong.nearId, steps: u.wrong.steps } });
    log(`ошибка: ${noteName(u.wrong.midi)}, призрак на ${u.wrong.steps > 0 ? '+' : ''}${u.wrong.steps} ступ.`);
  }
  sendCursor();
}

function press(midi: number) {
  if (!matcher) return;
  showUpdate(matcher.feed({ type: 'on', midi, velocity: 80, t: performance.now() }));
}

/** Курсор на долю group: free — переход (без зачёта), иначе «Заново» (обычная попытка). */
function restart(group: number, free: boolean) {
  if (!matcher) return;
  if (free) matcher.seek(group);
  else matcher.reset(group);
  send({ type: 'practiceClear' });
  sendCursor();
}

const KEYS = 'awsedftgyhujk';
document.addEventListener('keydown', (e) => {
  if (!matcher || e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const key = e.key.toLowerCase();
  const i = KEYS.indexOf(key);
  if (i >= 0) press((octave + 1) * 12 + i);
  else if (key === 'z') octave = Math.max(1, octave - 1);
  else if (key === 'x') octave = Math.min(7, octave + 1);
  else if (key === ' ') {
    e.preventDefault();
    matcher.current()?.midis.forEach((m) => press(m));
  } else if (key === 'q') {
    const g = matcher.current();
    const wrong = g ? [2, -2, 1, -1, 3].map((d) => g.midis[0]! + d).find((m) => !g.midis.includes(m)) : undefined;
    if (wrong !== undefined) press(wrong);
  } else if (key === 'r') restart(startGroup, false);
});

$('practice').classList.toggle('on', practiceOn);
$('practice-bar').hidden = !practiceOn;
$('practice').addEventListener('click', () => {
  practiceOn = !practiceOn;
  $('practice').classList.toggle('on', practiceOn);
  $('practice-bar').hidden = !practiceOn;
  if (!practiceOn) send({ type: 'setPractice', on: false });
  loadSelected();
});

// Роль «RN»: main.ts пишет ответы в window.ReactNativeWebView.postMessage
window.ReactNativeWebView = {
  postMessage(data: string) {
    const msg = JSON.parse(data) as ViewToHostMessage;
    switch (msg.type) {
      case 'ready':
        ready = true;
        log(`ready, Verovio ${msg.verovioVersion}`);
        loadSelected();
        break;
      case 'loaded': {
        measures = msg.measures;
        page = pageForMeasure(startFrom, measures.length, perScreen);
        log(`loaded: ${msg.measureCount} тактов; номера: ${msg.measures.map((m) => m.number).join(', ')}`);
        const sizes = msg.measures
          .map((m) => `${m.timeSig.beats}/${m.timeSig.beatType}`)
          .filter((v, i, all) => v !== all[i - 1]);
        log(`размеры: ${sizes.join(' → ')}`);
        updateInfo();
        sendLayout();
        break;
      }
      case 'rendered': {
        const t = msg.timings;
        log(
          `rendered: такты ${msg.fromMeasure}–${msg.toMeasure} за ${msg.renderMs} мс ` +
            `(раскладка ${t.layoutMs}, svg ${t.svgMs}, dom ${t.domMs}${t.cached ? ', из кэша' : ''}), высота ${msg.heightPx} px, масштаб ${msg.scale ?? '—'}`,
        );
        break;
      }
      case 'practiceScore': {
        matcher = createWaitMatcher({ score: msg.score, hands: 'RL' });
        startGroup = matcher.groupAt(firstShown);
        matcher.reset(startGroup);
        log(`practiceScore: ${msg.score.notes.length} нот, ${matcher.groups.length} долей за ${msg.ms} мс; старт с такта ${firstShown + 1}`);
        send({ type: 'setPractice', on: true });
        sendCursor();
        break;
      }
      case 'tap': {
        if (!matcher) break;
        const byNote = msg.noteId ? matcher.groupOfNote(msg.noteId) : -1;
        const group = byNote >= 0 ? byNote : matcher.groupAt(msg.measureIndex);
        log(`tap: такт ${msg.measureIndex + 1}${msg.noteId ? `, нота ${msg.noteId}` : ''} → доля ${group}`);
        restart(group, true);
        break;
      }
      case 'position':
        firstShown = msg.firstMeasure;
        lastShown = msg.lastMeasure;
        page = msg.page;
        updateInfo();
        log(`position: страница ${msg.page + 1}/${msg.pageCount}, такты ${msg.firstMeasure}–${msg.lastMeasure}`);
        break;
      case 'error':
        log(`ОШИБКА: ${msg.message}`);
        break;
    }
  },
};

for (const name of Object.keys(FIXTURES)) {
  const option = document.createElement('option');
  option.value = option.textContent = name;
  $('fixture').append(option);
}

// Начальное состояние из адреса: ?f=1&per=2&from=5&w=732&scale=50 (индексы тактов с 0)
const params = new URLSearchParams(location.search);
const fixtureNames = Object.keys(FIXTURES);
const startFixture = fixtureNames[Number(params.get('f') ?? 0)];
if (startFixture) $<HTMLSelectElement>('fixture').value = startFixture;
if (params.get('w')) $<HTMLInputElement>('width').value = params.get('w')!;
if (params.get('scale')) $<HTMLInputElement>('scale').value = params.get('scale')!;
const startFrom = Number(params.get('from') ?? 0);
if (params.get('o') === 'vertical') {
  orientation = 'vertical';
  document.documentElement.dataset.mode = 'vertical';
  $('orient').classList.add('on');
}
if (params.get('per') === '2' || params.get('per') === '3') {
  perScreen = params.get('per') === '3' ? 3 : 2;
  $('per1').classList.remove('on');
  $(`per${perScreen}`).classList.add('on');
}
$('fixture').addEventListener('change', loadSelected);

function setPer(n: PerScreen) {
  if (measures.length > 0) page = repage(page, perScreen, n, measures.length);
  perScreen = n;
  $('per1').classList.toggle('on', n === 1);
  $('per2').classList.toggle('on', n === 2);
  $('per3').classList.toggle('on', n === 3);
  updateInfo();
  sendLayout();
}
$('per1').addEventListener('click', () => setPer(1));
$('per2').addEventListener('click', () => setPer(2));
$('per3').addEventListener('click', () => setPer(3));
$('prev').addEventListener('click', () => goTo(page - 1));
$('next').addEventListener('click', () => goTo(page + 1));
$('width').addEventListener('change', sendLayout);
$('scale').addEventListener('change', sendLayout);

// main.ts подключаем после установки window.ReactNativeWebView — иначе сообщение ready потеряется
void import('./main');

$('orient').addEventListener('click', () => {
  orientation = orientation === 'vertical' ? 'horizontal' : 'vertical';
  document.documentElement.dataset.mode = orientation;
  $('orient').classList.toggle('on', orientation === 'vertical');
  sendLayout();
});

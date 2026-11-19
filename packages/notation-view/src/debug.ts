/**
 * Отладочная страница (только pnpm dev): играет роль React Native —
 * шлёт в бандл сообщения протокола и печатает ответы.
 */
import type { MeasureInfo } from '@piano/score-core';
import friendInMe from '../../score-core/fixtures/friend-in-me.musicxml?raw';
import readingBasic from '../../score-core/fixtures/reading-basic.musicxml?raw';
import type { HostToViewMessage, ViewToHostMessage } from './protocol';

const FIXTURES: Record<string, string> = {
  'reading-basic (2 руки, затакт, 4/4 → 3/4)': readingBasic,
  'friend-in-me (из библиотеки, видна одна рука)': friendInMe,
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const logEl = $('log');
const infoEl = $('info');

let measures: MeasureInfo[] = [];
let perScreen: 1 | 2 = 1;
let first = 0;
let ready = false;

function log(line: string) {
  logEl.textContent = `${new Date().toLocaleTimeString()}  ${line}\n${logEl.textContent}`;
}

function send(message: HostToViewMessage) {
  window.postMessage(JSON.stringify(message), '*');
}

function lastVisible() {
  return Math.min(first + perScreen - 1, measures.length - 1);
}

function show() {
  if (!ready || measures.length === 0) return;
  const widthPx = Number($<HTMLInputElement>('width').value);
  $('score').style.width = `${widthPx}px`;
  send({
    type: 'render',
    fromMeasure: first,
    toMeasure: lastVisible(),
    widthPx,
    scale: Number($<HTMLInputElement>('scale').value),
  });
}

function updateInfo() {
  const a = measures[first];
  const b = measures[lastVisible()];
  if (!a || !b) return;
  const label = first === lastVisible() ? `Такт ${a.number}` : `Такты ${a.number}–${b.number}`;
  infoEl.textContent = `${label} · размер ${a.timeSig.beats}/${a.timeSig.beatType}`;
  $<HTMLButtonElement>('prev').disabled = first === 0;
  $<HTMLButtonElement>('next').disabled = lastVisible() >= measures.length - 1;
}

function loadSelected() {
  const xml = FIXTURES[$<HTMLSelectElement>('fixture').value];
  if (xml) send({ type: 'load', musicXml: xml });
}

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
        first = Math.min(Math.max(0, startFrom), measures.length - 1);
        log(`loaded: ${msg.measureCount} тактов; номера: ${msg.measures.map((m) => m.number).join(', ')}`);
        const sizes = msg.measures
          .map((m) => `${m.timeSig.beats}/${m.timeSig.beatType}`)
          .filter((v, i, all) => v !== all[i - 1]);
        log(`размеры: ${sizes.join(' → ')}`);
        updateInfo();
        show();
        break;
      }
      case 'rendered':
        log(`rendered: такты ${msg.fromMeasure}–${msg.toMeasure} за ${msg.renderMs} мс, высота ${msg.heightPx} px`);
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
if (params.get('per') === '2') {
  perScreen = 2;
  $('per1').classList.remove('on');
  $('per2').classList.add('on');
}
$('fixture').addEventListener('change', loadSelected);

function setPer(n: 1 | 2) {
  perScreen = n;
  $('per1').classList.toggle('on', n === 1);
  $('per2').classList.toggle('on', n === 2);
  updateInfo();
  show();
}
$('per1').addEventListener('click', () => setPer(1));
$('per2').addEventListener('click', () => setPer(2));
$('prev').addEventListener('click', () => {
  first = Math.max(0, first - perScreen);
  updateInfo();
  show();
});
$('next').addEventListener('click', () => {
  first = Math.min(measures.length - 1, first + perScreen);
  updateInfo();
  show();
});
$('width').addEventListener('change', show);
$('scale').addEventListener('change', show);

// main.ts подключаем после установки window.ReactNativeWebView — иначе сообщение ready потеряется
void import('./main');

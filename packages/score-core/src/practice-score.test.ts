import { describe, expect, it } from 'vitest';
import { notesInRange, readMeasures, type MeasureInfo } from './index.ts';
import { scanMei } from './mei.ts';
import { buildPracticeScore, type TimemapEntry } from './practice-score.ts';

// MEI и timemap, которые Verovio 6.3 отдаёт для fixtures/wait-cases.musicxml (сокращено до нужного).
const MEI = `<mei><music><body><mdiv><score>
<section>
<measure xml:id="m1" n="1">
  <staff xml:id="s11" n="1"><layer n="1">
    <chord xml:id="ch1" dur.ppq="2" dur="4">
      <note xml:id="c5" oct="5" pname="c" />
      <note xml:id="e5" oct="5" pname="e" />
    </chord>
    <note xml:id="d5" dur.ppq="2" dur="4" oct="5" pname="d" />
    <note xml:id="e5tie" dur.ppq="4" dur="2" oct="5" pname="e" />
  </layer></staff>
  <staff xml:id="s12" n="2"><layer n="2">
    <note xml:id="c3" dur.ppq="8" dur="1" oct="3" pname="c" />
  </layer></staff>
  <tie xml:id="t1" startid="#e5tie" endid="#e5cont" />
</measure>
<measure xml:id="m2" n="2">
  <staff n="1"><layer n="1">
    <note xml:id="e5cont" dur.ppq="4" dur="2" oct="5" pname="e" />
    <note xml:id="fis5g" dur.ppq="0" dur="8" oct="5" pname="f" grace="unacc" stem.mod="1slash" accid.ges="s" />
    <note xml:id="g5" dur.ppq="2" dur="4" oct="5" pname="g" />
    <note xml:id="a5" dur.ppq="2" dur="4" oct="5" pname="a" />
  </layer></staff>
  <staff n="2">
    <layer n="2">
      <note xml:id="g3a" dur.ppq="4" dur="2" oct="3" pname="g" />
      <note xml:id="g3b" dur.ppq="4" dur="2" oct="3" pname="g" />
    </layer>
    <layer n="3">
      <note xml:id="b2" dur.ppq="4" dur="2" oct="2" pname="b" />
      <note xml:id="g3c" dur.ppq="4" dur="2" oct="3" pname="g" />
    </layer>
  </staff>
</measure>
</section></score></mdiv></body></music></mei>`;

const TIMEMAP: TimemapEntry[] = [
  { measureOn: 'm1', on: ['c5', 'e5', 'c3'], qstamp: 0, tempo: 96, tstamp: 0 },
  { off: ['c5', 'e5'], on: ['d5'], qstamp: 1 },
  { off: ['d5'], on: ['e5tie'], qstamp: 2 },
  { measureOn: 'm2', off: ['e5tie', 'c3'], on: ['e5cont', 'g3a', 'b2'], qstamp: 4 },
  { on: ['fis5g'], qstamp: 5.94140625 },
  { off: ['e5cont', 'fis5g', 'g3a', 'b2'], on: ['g5', 'g3b', 'g3c'], qstamp: 6 },
  { off: ['g5'], on: ['a5'], qstamp: 7 },
  { off: ['a5', 'g3b', 'g3c'], qstamp: 8 },
];

const MIDI: Record<string, number> = {
  c5: 72, e5: 76, d5: 74, e5tie: 76, c3: 48, e5cont: 76, fis5g: 78, g5: 79, a5: 81, g3a: 55, g3b: 55, b2: 47, g3c: 55,
};

const measures: MeasureInfo[] = [0, 1].map((index) => ({
  index,
  number: String(index + 1),
  timeSig: { beats: 4, beatType: 4 },
  fifths: 1,
  startQ: index * 4,
  durationQ: 4,
}));

describe('scanMei', () => {
  const notes = scanMei(MEI);
  const byId = Object.fromEntries(notes.map((n) => [n.id, n]));

  it('все ноты в порядке записи, такт и нотоносец', () => {
    expect(notes.map((n) => n.id)).toEqual(Object.keys(MIDI));
    expect(byId.c5).toMatchObject({ staff: 1, measureIndex: 0 });
    expect(byId.c3).toMatchObject({ staff: 2, measureIndex: 0 });
    expect(byId.g3c).toMatchObject({ staff: 2, measureIndex: 1 });
  });

  it('продолжение лиги — по <tie endid>, начало лиги — обычная нота', () => {
    expect(byId.e5cont!.tieContinuation).toBe(true);
    expect(byId.e5tie!.tieContinuation).toBe(false);
  });

  it('форшлаг по атрибуту grace и внутри <graceGrp>', () => {
    expect(byId.fis5g!.grace).toBe(true);
    expect(byId.g5!.grace).toBe(false);
    const grp = scanMei('<measure><staff n="1"><graceGrp><note xml:id="x" pname="d" oct="4"/></graceGrp><note xml:id="y" pname="c" oct="4"/></staff></measure>');
    expect(grp.map((n) => n.grace)).toEqual([true, false]);
  });

  it('ступень по записи: до⁴ = 28, фа♯⁵ — это фа', () => {
    expect(scanMei('<measure><note xml:id="a" pname="c" oct="4"/></measure>')[0]!.diatonic).toBe(28);
    expect(byId.fis5g!.diatonic).toBe(5 * 7 + 3);
    expect(byId.b2!.diatonic).toBe(2 * 7 + 6);
  });

  it('нотоносец у ноты и у аккорда важнее нотоносца, в котором она записана', () => {
    const cross = scanMei(
      '<measure><staff n="1"><layer><note xml:id="a" staff="2" pname="c" oct="3"/><chord staff="2"><note xml:id="b" pname="e" oct="3"/></chord><note xml:id="c" pname="c" oct="5"/></layer></staff></measure>',
    );
    expect(cross.map((n) => n.staff)).toEqual([2, 2, 1]);
  });

  it('лига атрибутом tie у ноты или аккорда', () => {
    const tied = scanMei(
      '<measure><staff n="1"><note xml:id="a" tie="i" pname="c" oct="4"/><note xml:id="b" tie="t" pname="c" oct="4"/><chord tie="m"><note xml:id="c" pname="e" oct="4"/></chord></staff></measure>',
    );
    expect(tied.map((n) => n.tieContinuation)).toEqual([false, true, true]);
  });
});

describe('buildPracticeScore', () => {
  const score = buildPracticeScore({
    notes: scanMei(MEI),
    timemap: TIMEMAP,
    midi: (id) => MIDI[id] ?? null,
    measures,
  });
  const byId = Object.fromEntries(score.notes.map((n) => [n.id, n]));

  it('начало и длительность из timemap, порядок — по времени, затем по высоте', () => {
    expect(score.notes.slice(0, 3).map((n) => n.id)).toEqual(['c3', 'c5', 'e5']);
    expect(byId.d5).toMatchObject({ onsetQ: 1, durationQ: 1, midi: 74 });
    expect(byId.c3).toMatchObject({ onsetQ: 0, durationQ: 4 });
    expect(byId.fis5g!.onsetQ).toBeCloseTo(5.94, 2);
    expect(score.notes.every((n, i, a) => i === 0 || a[i - 1]!.onsetQ <= n.onsetQ)).toBe(true);
  });

  it('темп — из первой записи с tempo', () => {
    expect(score.tempoBpm).toBe(96);
  });

  it('ноты без высоты или без начала пропускаются', () => {
    const partial = buildPracticeScore({
      notes: scanMei(MEI),
      timemap: TIMEMAP.filter((e) => e.qstamp !== 7),
      midi: (id) => (id === 'c3' ? null : (MIDI[id] ?? null)),
      measures,
    });
    expect(partial.notes.map((n) => n.id)).not.toContain('a5');
    expect(partial.notes.map((n) => n.id)).not.toContain('c3');
    expect(partial.notes).toHaveLength(Object.keys(MIDI).length - 2);
  });

  it('notesInRange: такты и руки', () => {
    expect(notesInRange(score, { from: 1, to: 1 }, 'L').map((n) => n.id)).toEqual(['b2', 'g3a', 'g3b', 'g3c']);
    expect(notesInRange(score, { from: 0, to: 0 }, 'R').map((n) => n.id)).toEqual(['c5', 'e5', 'd5', 'e5tie']);
    expect(notesInRange(score, { from: 0, to: 1 }, 'RL')).toHaveLength(score.notes.length);
  });
});

describe('readMeasures: знаки при ключе', () => {
  it('переносятся на следующие такты, пока не сменятся', () => {
    const xml = `<score-partwise><part id="P1">
      <measure number="1"><attributes><key><fifths>-3</fifths><mode>minor</mode></key></attributes></measure>
      <measure number="2"/>
      <measure number="3"><attributes><key><fifths>2</fifths></key></attributes></measure>
    </part></score-partwise>`;
    expect(readMeasures(xml).map((m) => m.fifths)).toEqual([-3, -3, 2]);
  });

  it('без <key> — 0', () => {
    expect(readMeasures('<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>')[0]!.fifths).toBe(0);
  });
});

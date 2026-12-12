import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readMeasures } from './measures.ts';

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}.musicxml`, import.meta.url), 'utf8');

describe('readMeasures', () => {
  it('reading-basic: затакт «0», смена размера на такте 6', () => {
    const m = readMeasures(fixture('reading-basic'));
    expect(m).toHaveLength(11);
    expect(m.map((x) => x.number)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(m.map((x) => x.index)).toEqual([...m.keys()]);
    expect(m[0]!.timeSig).toEqual({ beats: 4, beatType: 4 });
    expect(m[5]!.timeSig).toEqual({ beats: 4, beatType: 4 });
    expect(m[6]!.timeSig).toEqual({ beats: 3, beatType: 4 });
    expect(m[10]!.timeSig).toEqual({ beats: 3, beatType: 4 });
  });

  it('startQ накапливается по размеру', () => {
    const m = readMeasures(fixture('reading-basic'));
    expect(m[0]!.startQ).toBe(0);
    expect(m[1]!.startQ).toBe(4);
    expect(m[6]!.startQ).toBe(24);
    expect(m[6]!.durationQ).toBe(3);
    expect(m[7]!.startQ).toBe(27);
  });

  it('friend-in-me: 39 тактов с номерами 1…39', () => {
    const m = readMeasures(fixture('friend-in-me'));
    expect(m).toHaveLength(39);
    expect(m[0]!.number).toBe('1');
    expect(m[38]!.number).toBe('39');
    expect(m.every((x) => x.timeSig.beats > 0 && x.timeSig.beatType > 0)).toBe(true);
  });

  it('размер без явного <time> по умолчанию 4/4; составной размер суммируется', () => {
    const xml = `<score-partwise><part id="P1">
      <measure number="1"><attributes><time><beats>3+2</beats><beat-type>8</beat-type></time></attributes></measure>
      <measure number="12a"/>
    </part></score-partwise>`;
    const m = readMeasures(xml);
    expect(m.map((x) => x.number)).toEqual(['1', '12a']);
    expect(m[0]!.timeSig).toEqual({ beats: 5, beatType: 8 });
    expect(m[1]!.timeSig).toEqual({ beats: 5, beatType: 8 });
    expect(readMeasures('<score-partwise><part><measure number="1"/></part></score-partwise>')[0]!.timeSig)
      .toEqual({ beats: 4, beatType: 4 });
  });

  it('игнорирует комментарии, только первая партия, пустой ввод', () => {
    const xml = `<score-partwise><part id="P1"><!-- <measure number="99"/> --><measure number="1"/></part>
      <part id="P2"><measure number="1"/><measure number="2"/></part></score-partwise>`;
    expect(readMeasures(xml)).toHaveLength(1);
    expect(readMeasures('')).toEqual([]);
  });
});

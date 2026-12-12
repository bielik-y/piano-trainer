import type { MeasureInfo, TimeSignature } from './index.ts';

const DEFAULT_TIME: TimeSignature = { beats: 4, beatType: 4 };

/** «3+2» → 5, «3» → 3; всё нечисловое (senza-misura) игнорируется. */
function parseBeats(raw: string): number {
  const sum = raw
    .split('+')
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0)
    .reduce((a, b) => a + b, 0);
  return sum > 0 ? sum : DEFAULT_TIME.beats;
}

/** Знаки при ключе: число диезов (> 0) или бемолей (< 0); null — в такте <key> нет. */
function readFifths(measureXml: string): number | null {
  const key = /<key\b[^>]*>([\s\S]*?)<\/key>/.exec(measureXml);
  const fifths = key && /<fifths>\s*(-?\d+)\s*<\/fifths>/.exec(key[1]!);
  return fifths ? Number.parseInt(fifths[1]!, 10) : null;
}

function readTimeSig(measureXml: string): TimeSignature | null {
  const time = /<time\b[^>]*>([\s\S]*?)<\/time>/.exec(measureXml);
  if (!time) return null;
  const beats = /<beats>([^<]*)<\/beats>/.exec(time[1]!);
  const beatType = /<beat-type>\s*(\d+)\s*<\/beat-type>/.exec(time[1]!);
  if (!beats || !beatType) return null;
  return { beats: parseBeats(beats[1]!), beatType: Number.parseInt(beatType[1]!, 10) };
}

/**
 * Список тактов первой партии MusicXML (score-partwise): номер такта из партитуры,
 * действующие размер и знаки при ключе. Они переносятся на следующие такты, пока не сменятся.
 * Чистый TS без DOM — работает и в WebView, и в Node.
 *
 * Длительность такта пока номинальная (по размеру); точная длина затакта
 * появится вместе с полным парсером (docs/ROADMAP.md, фаза 2).
 */
export function readMeasures(musicXml: string): MeasureInfo[] {
  const xml = musicXml.replace(/<!--[\s\S]*?-->/g, '');
  const part = /<part\b[^>]*>([\s\S]*?)<\/part>/.exec(xml);
  if (!part) return [];

  const measures: MeasureInfo[] = [];
  let timeSig = DEFAULT_TIME;
  let fifths = 0;
  let startQ = 0;
  const re = /<measure\b([^>]*?)(?:\/>|>([\s\S]*?)<\/measure>)/g;
  for (let m = re.exec(part[1]!); m; m = re.exec(part[1]!)) {
    const index = measures.length;
    const number = /\bnumber\s*=\s*"([^"]*)"/.exec(m[1]!)?.[1] ?? String(index + 1);
    timeSig = readTimeSig(m[2] ?? '') ?? timeSig;
    fifths = readFifths(m[2] ?? '') ?? fifths;
    const durationQ = (timeSig.beats * 4) / timeSig.beatType;
    measures.push({ index, number, timeSig, fifths, startQ, durationQ });
    startQ += durationQ;
  }
  return measures;
}

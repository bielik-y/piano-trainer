import type { Staff } from './index.ts';

/**
 * Нота MEI с тем, чего нет в timemap Verovio: нотоносец, такт, форшлаг, продолжение лиги, ступень по записи.
 * Время звучания и высоту в MIDI даёт Verovio (buildPracticeScore).
 */
export interface MeiNote {
  id: string;
  staff: Staff;
  /** Порядковый номер такта с 0, как MeasureInfo.index. */
  measureIndex: number;
  grace: boolean;
  /** Продолжение лиги: нота — конец <tie> или у неё (у её аккорда) tie="m" / "t". */
  tieContinuation: boolean;
  /** Октава × 7 + ступень (до = 0 … си = 6); NaN, если у ноты нет высоты. */
  diatonic: number;
}

const STEPS = 'cdefgab';

function attr(attrs: string, name: string): string | undefined {
  const escaped = name.replace(/[.:]/g, (c) => `\\${c}`);
  return new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*"([^"]*)"`).exec(attrs)?.[1];
}

function toStaff(raw: string | undefined): Staff | undefined {
  // staff="1 2" бывает у аккорда через два нотоносца: берём первый.
  const n = raw ? Number.parseInt(raw.trim().split(/\s+/)[0]!, 10) : NaN;
  if (!Number.isFinite(n)) return undefined;
  return n >= 2 ? 2 : 1;
}

const isTieEnd = (tie: string | undefined) => tie === 'm' || tie === 't';

interface Context {
  tag: string;
  grace: boolean;
  staff?: Staff;
  tieEnd: boolean;
}

/**
 * Проходит MEI, который отдаёт Verovio (`getMEI()`), и собирает ноты в порядке записи.
 * Без DOM: регулярные выражения по тегам, работает и в бандле нот, и в Node.
 * Ноты внутри <app>/<rdg> (варианты редакций) не различаются — Verovio из MusicXML их не создаёт.
 */
export function scanMei(mei: string): MeiNote[] {
  const xml = mei.replace(/<!--[\s\S]*?-->/g, '');
  const tags = /<(\/?)([A-Za-z][\w.-]*)([^>]*?)(\/?)>/g;
  const notes: MeiNote[] = [];
  const tieEnds = new Set<string>();
  const stack: Context[] = [];
  let measureIndex = -1;
  let staff: Staff = 1;

  for (let m = tags.exec(xml); m; m = tags.exec(xml)) {
    const [, closing, tag, attrs = '', selfClosing] = m;
    if (closing) {
      if ((tag === 'chord' || tag === 'graceGrp') && stack.at(-1)?.tag === tag) stack.pop();
      continue;
    }
    switch (tag) {
      case 'measure':
        measureIndex++;
        break;
      case 'staff':
        staff = toStaff(attr(attrs, 'n')) ?? 1;
        break;
      case 'chord':
      case 'graceGrp':
        if (!selfClosing) {
          stack.push({
            tag: tag!,
            grace: tag === 'graceGrp' || attr(attrs, 'grace') !== undefined,
            staff: toStaff(attr(attrs, 'staff')),
            tieEnd: isTieEnd(attr(attrs, 'tie')),
          });
        }
        break;
      case 'tie': {
        const end = attr(attrs, 'endid');
        if (end) tieEnds.add(end.replace(/^.*#/, ''));
        break;
      }
      case 'note': {
        const id = attr(attrs, 'xml:id');
        if (!id) break;
        const pname = (attr(attrs, 'pname') ?? attr(attrs, 'pname.ges'))?.toLowerCase();
        const oct = Number.parseInt(attr(attrs, 'oct') ?? attr(attrs, 'oct.ges') ?? '', 10);
        const step = pname ? STEPS.indexOf(pname) : -1;
        const outer = stack.at(-1);
        notes.push({
          id,
          staff: toStaff(attr(attrs, 'staff')) ?? outer?.staff ?? staff,
          measureIndex: Math.max(0, measureIndex),
          grace: attr(attrs, 'grace') !== undefined || stack.some((c) => c.grace),
          tieContinuation: isTieEnd(attr(attrs, 'tie')) || stack.some((c) => c.tieEnd),
          diatonic: step >= 0 && Number.isFinite(oct) ? oct * 7 + step : Number.NaN,
        });
        break;
      }
    }
  }

  for (const note of notes) if (tieEnds.has(note.id)) note.tieContinuation = true;
  return notes;
}

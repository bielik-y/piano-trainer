import type { Hands, MeasureInfo } from '@piano/score-core';
import { resolveMeasureInput, type Density, type Flip } from '@piano/notation-view/paging';

import { HANDS_OPTIONS } from '@/features/practice/hands';
import { GoToField, Hint, Segmented, ToggleRow } from '@/ui';

import s from './notes.module.css';

type Props = {
  measures: readonly MeasureInfo[];
  /** Телефон держат вертикально: строки по 1–3 такта, ленты нет. */
  vertical: boolean;
  density: Density;
  onDensity: (value: Density) => void;
  flip: Flip;
  onFlip: (value: Flip) => void;
  showTitle: boolean;
  onShowTitle: (value: boolean) => void;
  /** Что сейчас на экране («такт 5», «такты 4–6»). */
  current: string | null;
  /** Перейти к такту (индекс с 0); панель после этого закрывает экран. */
  onGoTo: (index: number) => void;
  /** Режим игры: выбор рук вместо листания (в игре — только страницы). */
  practice?: { hands: Hands; onHands: (value: Hands) => void };
};

const DENSITY = [1, 2, 3].map((v) => ({ value: v as Density, label: String(v) }));
const FLIP = [
  { value: 'pages' as Flip, label: 'Кнопки' },
  { value: 'ribbon' as Flip, label: 'Лента' },
];

/**
 * Настройки экрана «Ноты» (холст, «Ноты — настройки»): перейти к такту, тактов на экране (1, 2, 3),
 * листание, название. Одно содержимое и для правой панели (горизонтально), и для шторки (вертикально).
 */
export function SettingsPanel(p: Props) {
  const ribbon = !p.vertical && p.flip === 'ribbon';
  const first = p.measures[0]?.number;
  const last = p.measures[p.measures.length - 1]?.number;
  return (
    <>
      <div className={s.settingsHead}>
        <h2>Настройки</h2>
        <span className="caps-notes">Ноты</span>
      </div>
      <div>
        <div className={`caps-notes ${s.settingsLabel}`}>Перейти к такту</div>
        <GoToField
          placeholder={first && last ? `${first}–${last}` : ''}
          hint={p.current ? `Сейчас: ${p.current}` : undefined}
          onSubmit={(text) => {
            const result = resolveMeasureInput(text, p.measures);
            if (!result.ok) return result.hint;
            p.onGoTo(result.index);
            return null;
          }}
        />
      </div>
      <div>
        <div className={`caps-notes ${s.settingsLabel}`}>{p.vertical ? 'Тактов в строке' : 'Тактов на экране'}</div>
        <Segmented label="Тактов на экране" options={DENSITY} value={p.density} onChange={p.onDensity} />
        {ribbon ? <Hint>В ленте это плотность нот: чем больше тактов на экране, тем теснее.</Hint> : null}
      </div>
      {p.practice ? (
        <div>
          <div className={`caps-notes ${s.settingsLabel}`}>Руки</div>
          <Segmented label="Руки" options={HANDS_OPTIONS} value={p.practice.hands} onChange={p.practice.onHands} />
          <Hint>Ждём ноты только выбранных рук. Смена рук начинает попытку заново с текущего такта.</Hint>
        </div>
      ) : null}
      {p.vertical || p.practice ? null : (
        <div>
          <div className={`caps-notes ${s.settingsLabel}`}>Листание</div>
          <Segmented label="Листание" options={FLIP} value={p.flip} onChange={p.onFlip} />
          <Hint>
            {ribbon
              ? 'Ноты едут пальцем одной лентой. Кнопки справа: нажатие — на такт, удержание — плавная прокрутка.'
              : 'Кнопки справа или нажатие по нотам: справа — дальше, слева — назад.'}
          </Hint>
        </div>
      )}
      <ToggleRow label="Название произведения" checked={p.showTitle} onChange={p.onShowTitle} />
      <div className={`caps-notes ${s.settingsFoot}`}>
        {p.vertical ? 'Лента — в горизонтальном виде. Поверните телефон.' : 'Ориентация — по повороту телефона. Экран не гаснет, пока открыты ноты.'}
      </div>
    </>
  );
}

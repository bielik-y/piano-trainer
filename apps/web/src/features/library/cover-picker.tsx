import type { Piece, PieceCover } from '@piano/contracts';
import { useEffect, useState } from 'react';

import {
  Button,
  CheckIcon,
  Cover,
  COVER_KIND_NAMES,
  COVER_KINDS,
  COVER_PALETTES,
  COVER_TINT_NAMES,
  COVER_TINTS,
  randomCover,
  Sheet,
  ShuffleIcon,
  useToast,
} from '@/ui';

import s from './cover-picker.module.css';
import { requestErrorText } from './errors';
import { useSetCover } from './queries';

/**
 * Выбор обложки поверх шторки произведения: живое превью, «Случайно», 6 сюжетов в выбранном цвете
 * и 10 цветов палитры. «Готово» сохраняет (сразу в списке, на сервер — следом), «Отмена» и тап
 * мимо — без изменений.
 */
export function CoverPicker({ piece, open, onClose }: { piece: Piece; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const setCover = useSetCover({ onError: (e) => toast(requestErrorText(e)) });
  const [draft, setDraft] = useState<PieceCover>(piece.cover);

  // Каждое открытие начинается с текущей обложки.
  useEffect(() => {
    if (open) setDraft(piece.cover);
  }, [open, piece.cover]);

  const done = () => {
    if (draft.kind !== piece.cover.kind || draft.tint !== piece.cover.tint) {
      setCover.mutate({ id: piece.id, cover: draft, before: piece.cover });
    }
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Обложка произведения"
      nested
      footer={
        <>
          <Button tone="sec" onClick={onClose}>
            Отмена
          </Button>
          <Button onClick={done}>Готово</Button>
        </>
      }
    >
      <div className={s.head}>
        <span className={s.preview}>
          <Cover cover={draft} size={128} radius={26} />
        </span>
        <div className={s.info}>
          <span className="caps">Обложка</span>
          <h2 className={s.title}>{piece.title || 'Без названия'}</h2>
          <span className="sub">
            {COVER_KIND_NAMES[draft.kind]} · {COVER_TINT_NAMES[draft.tint]}
          </span>
          <button type="button" className={s.random} onClick={() => setDraft((d) => randomCover(d))}>
            <ShuffleIcon size={16} />
            Случайно
          </button>
        </div>
      </div>

      <div className={s.label}>
        <span className="caps">Сюжет</span>
        <span className={`caps ${s.value}`}>{COVER_KIND_NAMES[draft.kind]}</span>
      </div>
      <div className={s.kinds} role="radiogroup" aria-label="Сюжет">
        {COVER_KINDS.map((kind) => (
          <button key={kind} type="button" role="radio" aria-checked={draft.kind === kind} aria-label={COVER_KIND_NAMES[kind]} className={s.kind} onClick={() => setDraft((d) => ({ ...d, kind }))}>
            <span className={s.kindCover}>
              <Cover cover={{ kind, tint: draft.tint }} size={100} radius={20} motion={false} />
            </span>
            <span className={s.kindName}>{COVER_KIND_NAMES[kind]}</span>
          </button>
        ))}
      </div>

      <div className={s.label}>
        <span className="caps">Цвет</span>
        <span className={`caps ${s.value}`}>{COVER_TINT_NAMES[draft.tint]}</span>
      </div>
      <div className={s.tints} role="radiogroup" aria-label="Цвет">
        {COVER_TINTS.map((tint) => (
          <button
            key={tint}
            type="button"
            role="radio"
            aria-checked={draft.tint === tint}
            aria-label={COVER_TINT_NAMES[tint]}
            className={s.tint}
            style={{ background: COVER_PALETTES[tint].d }}
            onClick={() => setDraft((d) => ({ ...d, tint }))}
          >
            {draft.tint === tint ? <CheckIcon size={18} /> : null}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

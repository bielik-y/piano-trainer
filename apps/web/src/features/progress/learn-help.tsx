import { Button, InfoIcon, Sheet, SheetHeader, Tag } from '@/ui';

import s from './progress.module.css';

/**
 * Справка «Как разучивать пьесу» (холст, «Справка — как разучивать пьесу»; DESIGN.md §15): статусы и
 * переходы простыми словами, без терминов вроде «попытка free». Открывается кружком «i» в библиотеке.
 */
export function LearnHelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Как разучивать пьесу"
      footer={
        <Button onClick={onClose}>
          Понятно
        </Button>
      }
    >
      <SheetHeader eyebrow="Справка" title="Как разучивать пьесу" />
      <p className={s.helpLead}>
        Играйте в «Учить» — приложение само считает выученные такты. В библиотеке под автором видно, сколько тактов выучено,
        например «52 из 73».
      </p>
      <dl className={s.helpRows}>
        <div className={s.helpRow}>
          <dt>
            <Tag tone="learn">Разучиваю</Tag>
          </dt>
          <dd>
            Начинается, когда вы впервые сыграете пьесу <b>двумя руками</b> в «Учить».
          </dd>
        </div>
        <div className={s.helpRow}>
          <dt>
            <Tag tone="known">Такт выучен</Tag>
          </dt>
          <dd>
            Когда <b>последние 3 раза</b> вы сыграли его без ошибок, и <b>не за один день</b>: хотя бы один чистый раз — в
            другой день. Так видно, что такт запомнился, а не просто «разыгрался». Ошиблись — такт снова учится, пока не наберёт
            3 чистых раза подряд.
            <span className={s.dots} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </dd>
        </div>
        <div className={s.helpRow}>
          <dt>
            <Tag tone="known">Знаю ноты</Tag>
          </dt>
          <dd>
            Когда все такты выучены, в библиотеке появится «Нужна проверка»: сыграйте пьесу <b>целиком первым делом в новый день</b>.
            Ошибиться можно не больше нескольких раз — в пьесе из 48 тактов не больше трёх.
          </dd>
        </div>
      </dl>
      <div className={s.helpNote}>
        <InfoIcon size={18} />
        <span>Игра одной рукой и после перехода к такту — это тренировка, в счёт не идёт.</span>
      </div>
      <p className={s.helpLater}>
        Дальше появится статус <b>Играю</b> — когда вы сыграете пьесу в темпе под метроном.
      </p>
    </Sheet>
  );
}

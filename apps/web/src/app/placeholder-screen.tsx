import { useTitle } from '@/hooks/use-title';
import { BackIcon, RoundButton, Screen, ScreenHeader } from '@/ui';

import { useGoBack } from './navigation';
import s from './placeholder-screen.module.css';

type Props = {
  title: string;
  text: string;
  /** Фаза из docs/ROADMAP.md, когда здесь появится экран. */
  phase: string;
  /** Экран вне вкладок («Практика», «Урок дня»): с кнопкой «Назад», как стековый экран в apps/mobile. */
  back?: string;
};

/** Экран-заглушка (как placeholder-screen в apps/mobile): что здесь будет и в какой фазе. */
export function PlaceholderScreen({ title, text, phase, back }: Props) {
  useTitle(title);
  const goBack = useGoBack(back ?? '/');
  return (
    <Screen label={title}>
      {back ? (
        <div className={s.topbar}>
          <RoundButton label="Назад" onClick={goBack}>
            <BackIcon size={20} />
          </RoundButton>
        </div>
      ) : null}
      <ScreenHeader eyebrow="Скоро" title={title} />
      <div className={s.card}>
        <p className={s.text}>{text}</p>
        <span className={s.phase}>{phase}</span>
      </div>
    </Screen>
  );
}

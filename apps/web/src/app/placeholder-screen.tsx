import styles from './placeholder-screen.module.css';

/** Экран-заглушка: заголовок, пояснение и фаза из ROADMAP. Как placeholder-screen в apps/mobile. */
export function PlaceholderScreen({ title, text, phase }: { title: string; text: string; phase: string }) {
  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{text}</p>
      <p className={styles.phase}>{phase}</p>
    </main>
  );
}

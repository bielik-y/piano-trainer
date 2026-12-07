import type { ReactNode } from 'react';

/**
 * Иконки «Мягкого звука»: контур 24×24, цвет — currentColor, скругления round. Пути — из разметки
 * артбордов холста (V1Library, V1Notes, V1Profile); CloseIcon — из apps/mobile (в макете его нет).
 * Иконки декоративные (aria-hidden): подпись даёт кнопка, в которой иконка стоит.
 */
type IconProps = { size?: number; strokeWidth?: number; className?: string };

function Stroke({ size = 22, strokeWidth = 1.8, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

function Filled({ size = 20, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

export const PlusIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);

export const CloseIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);

export const BackIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Stroke>
);

export const NextIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.2} {...p}>
    <path d="M9 5l7 7-7 7" />
  </Stroke>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M9 6l6 6-6 6" />
  </Stroke>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M6 9l6 6 6-6" />
  </Stroke>
);

export const ChevronUpIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M5 15l7-7 7 7" />
  </Stroke>
);

export const ArrowDownIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.2} {...p}>
    <path d="M5 9l7 7 7-7" />
  </Stroke>
);

/** Лента: «назад» и «вперёд» — нажатие на такт, удержание — плавная прокрутка. */
export const DoubleChevronLeftIcon = (p: IconProps) => (
  <Stroke strokeWidth={2} {...p}>
    <path d="M12 5l-7 7 7 7M19 5l-7 7 7 7" />
  </Stroke>
);

export const DoubleChevronRightIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.2} {...p}>
    <path d="M5 5l7 7-7 7M12 5l7 7-7 7" />
  </Stroke>
);

/** «К началу пьесы»: черта и стрелка влево. */
export const ToStartIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.9} {...p}>
    <path d="M6 5v14M18 6l-8 6 8 6" />
  </Stroke>
);

/** «Заново» в режиме игры: круговая стрелка (холст, «Ожидание — демо»). */
export const RestartIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.9} {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
    <path d="M4 4v4.5h4.5" />
  </Stroke>
);

/** Настройки нот: два ползунка. */
export const SettingsIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Stroke>
);

export const CheckIcon = (p: IconProps) => (
  <Stroke strokeWidth={3} {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Stroke>
);

export const EditIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
  </Stroke>
);

export const TrashIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Stroke>
);

/** «Случайно» в выборе обложки: перекрещённые стрелки. */
export const ShuffleIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.8 0 3.1-1.6 4.2-3.6M13.3 9.6C14.4 8 15.7 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3" />
  </Stroke>
);

export const SearchIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </Stroke>
);

export const FileIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.7} {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Stroke>
);

export const CameraIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.7} {...p}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </Stroke>
);

export const GalleryIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.7} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <circle cx="9" cy="10" r="2" />
    <path d="M21 16l-5-5-9 9" />
  </Stroke>
);

/** Ноты: две восьмые. */
export const NotesIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </Stroke>
);

export const InfoIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Stroke>
);

export const UsbIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M12 3v15" />
    <path d="M9.5 5.5L12 3l2.5 2.5" />
    <path d="M12 13l-4.5-2.5V8" />
    <path d="M12 15.5l4.5-2.5v-2.5" />
    <circle cx="7.5" cy="7" r="1.3" />
    <rect x="15.3" y="8.3" width="2.4" height="2.4" />
    <circle cx="12" cy="19.5" r="1.8" />
  </Stroke>
);

/** Пианино: корпус, клавиши, чёрные клавиши залиты. */
export const PianoIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.6} {...p}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
    <path d="M7.25 12.5V19M12 12.5V19M16.75 12.5V19" />
    <path d="M5.6 5v7.5h3.3V5M10.35 5v7.5h3.3V5M15.1 5v7.5h3.3V5" fill="currentColor" stroke="none" />
  </Stroke>
);

/* Вкладки таб-бара: 22 px, контур 1.6 */
export const TodayIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.6} {...p}>
    <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1.1-3.6 2.2-4.6.3 1.6 1.1 2.6 2.3 2.9C11 9 11 6 12 3z" />
  </Stroke>
);

export const LibraryIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.6} {...p}>
    <path d="M5 4h3v16H5zM10 4h3v16h-3zM15.5 4.6l2.9-.8 3.6 15.4-2.9.8z" />
  </Stroke>
);

export const ProfileIcon = (p: IconProps) => (
  <Stroke strokeWidth={1.6} {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </Stroke>
);

export const MoreIcon = (p: IconProps) => (
  <Filled {...p}>
    <circle cx="5" cy="12" r="1.7" />
    <circle cx="12" cy="12" r="1.7" />
    <circle cx="19" cy="12" r="1.7" />
  </Filled>
);

export const PlayIcon = (p: IconProps) => (
  <Filled size={18} {...p}>
    <path d="M8 5.5v13l10.5-6.5z" />
  </Filled>
);

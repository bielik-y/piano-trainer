import { OMR_LIMITS, TimeSignatureChoice } from '@piano/contracts';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';

import { Button, Chip, ChipGroup, CloseIcon, Disclosure, Hint, RoundButton, Sheet, SheetHeader, SourceRow, useToast } from '@/ui';
import { CameraIcon, FileIcon, GalleryIcon } from '@/ui/icons';

import { requestErrorText } from './errors';
import { useUpload } from './queries';
import { pl } from './text';
import s from './add-sheet.module.css';

const METERS = TimeSignatureChoice.options;
const MAX_MB = Math.round(OMR_LIMITS.maxFileBytes / 1024 / 1024);

const AddSheetContext = createContext<() => void>(() => {});

/** Открыть шторку «Новое произведение» (кнопка «+» таб-бара, «Добавить ноты» в пустой библиотеке). */
export function useOpenAddSheet() {
  return useContext(AddSheetContext);
}

export function AddSheetProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <AddSheetContext.Provider value={() => setOpen(true)}>
      {children}
      <AddSheet open={open} onClose={() => setOpen(false)} />
    </AddSheetContext.Provider>
  );
}

/**
 * Шторка «Новое произведение» (как add-sheet в apps/mobile): один PDF, снимки с камеры по одному
 * (до 10, затем «Отправить») или фото из галереи. Размер такта — в «Дополнительно».
 * Файлы — из скрытых <input type="file">; камеру открывает capture="environment".
 */
function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const upload = useUpload({ onError: (e) => toast(requestErrorText(e)) });
  const [meter, setMeter] = useState<TimeSignatureChoice>('auto');
  const [shots, setShots] = useState<File[]>([]);
  const pdfInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  const close = () => {
    setShots([]);
    onClose();
  };

  const send = (files: File[]) => {
    if (files.length === 0) return;
    if (files.some((f) => f.size > OMR_LIMITS.maxFileBytes)) {
      toast(`Файл больше ${MAX_MB} МБ`);
      return;
    }
    upload.mutate({ files, timeSignature: meter });
    close();
    setMeter('auto');
  };

  /** Файлы из поля; поле очищается, чтобы тот же файл можно было выбрать снова. */
  const take = (input: HTMLInputElement | null): File[] => {
    const files = input?.files ? [...input.files] : [];
    if (input) input.value = '';
    return files;
  };

  const n = shots.length;

  return (
    <Sheet open={open} onClose={close} label="Добавить произведение">
      <SheetHeader
        eyebrow={`PDF до ${OMR_LIMITS.maxPdfPages} стр. · до ${OMR_LIMITS.maxImages} фото`}
        title="Новое произведение"
        action={
          <RoundButton label="Закрыть" onClick={close}>
            <CloseIcon size={20} />
          </RoundButton>
        }
      />

      {n > 0 ? (
        <div className={s.shots}>
          <div className={s.shotsText} role="status">
            Снято {n} {pl(n, 'страница', 'страницы', 'страниц')} из {OMR_LIMITS.maxImages}
          </div>
          <div className={s.shotsButtons}>
            {n < OMR_LIMITS.maxImages ? (
              <Button tone="sec" size="md" onClick={() => cameraInput.current?.click()}>
                Ещё снимок
              </Button>
            ) : null}
            <Button size="md" onClick={() => send(shots)}>
              Отправить
            </Button>
          </div>
        </div>
      ) : (
        <>
          <SourceRow icon={<FileIcon />} title="Выбрать файл" sub={`PDF до ${MAX_MB} МБ`} onClick={() => pdfInput.current?.click()} />
          <SourceRow icon={<CameraIcon />} title="Сфотографировать" sub={`До ${OMR_LIMITS.maxImages} снимков по порядку страниц`} onClick={() => cameraInput.current?.click()} />
          <SourceRow icon={<GalleryIcon />} title="Выбрать из галереи" sub="Фото или снимки экрана с нотами" onClick={() => galleryInput.current?.click()} />
        </>
      )}

      <Disclosure title="Дополнительно">
        <div className={s.meterLabel}>Размер такта</div>
        <ChipGroup label="Размер такта">
          {METERS.map((m) => (
            <Chip key={m} selected={meter === m} onClick={() => setMeter(m)}>
              {m === 'auto' ? 'Авто' : m}
            </Chip>
          ))}
        </ChipGroup>
        <Hint>Не обязательно. Укажите, если в нотах нет знака размера или он распознаётся неверно.</Hint>
      </Disclosure>

      <input ref={pdfInput} type="file" accept="application/pdf" hidden onChange={(e) => send(take(e.currentTarget).slice(0, 1))} />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const files = take(e.currentTarget);
          setShots((prev) => [...prev, ...files].slice(0, OMR_LIMITS.maxImages));
        }}
      />
      <input ref={galleryInput} type="file" accept="image/*" multiple hidden onChange={(e) => send(take(e.currentTarget).slice(0, OMR_LIMITS.maxImages))} />
    </Sheet>
  );
}

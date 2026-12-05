import type { Piece } from '@piano/contracts';
import { useEffect, useState } from 'react';

import { Button, Sheet, SheetHeader, TextField, useToast } from '@/ui';

import { requestErrorText } from './errors';
import { useRenamePiece } from './queries';

/** «Название и автор» поверх шторки произведения (как RenameSheet в apps/mobile). */
export function RenameSheet({ piece, open, onClose }: { piece: Piece; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const rename = useRenamePiece();
  const [title, setTitle] = useState(piece.title);
  const [composer, setComposer] = useState(piece.composer ?? '');

  // При каждом открытии — актуальные значения.
  useEffect(() => {
    if (!open) return;
    setTitle(piece.title);
    setComposer(piece.composer ?? '');
  }, [open, piece.title, piece.composer]);

  const canSave = title.trim().length > 0 && !rename.isPending;
  const save = () => {
    if (!canSave) return;
    rename.mutate(
      { id: piece.id, body: { title: title.trim(), composer: composer.trim() || null } },
      { onSuccess: onClose, onError: (e) => toast(requestErrorText(e)) },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Название и автор"
      nested
      footer={
        <>
          <Button tone="sec" onClick={onClose}>
            Отмена
          </Button>
          <Button onClick={save} disabled={!canSave}>
            Сохранить
          </Button>
        </>
      }
    >
      <SheetHeader title="Название и автор" />
      <TextField label="Название" value={title} onChange={setTitle} maxLength={200} placeholder="Название произведения" onEnter={save} />
      <TextField label="Автор" value={composer} onChange={setComposer} placeholder="Не указан" onEnter={save} />
    </Sheet>
  );
}

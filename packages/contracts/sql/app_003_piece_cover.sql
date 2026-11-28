-- Миграция 3: обложка, выбранная пользователем (сюжет и цвет, docs/DESIGN.md).
-- cover_kind / cover_tint — CoverKind и CoverTint из контрактов. NULL — обложка по умолчанию,
-- она выводится из hue (coverFromHue), поэтому у старых пьес ничего не меняется.
ALTER TABLE pieces ADD COLUMN cover_kind TEXT;
ALTER TABLE pieces ADD COLUMN cover_tint TEXT;

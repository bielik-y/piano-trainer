import type { CoverTint } from '@piano/contracts';
import { useState } from 'react';

import { useTitle } from '@/hooks/use-title';
import { Cover, COVER_KIND_NAMES, COVER_KINDS, COVER_PALETTES, COVER_TINT_NAMES, COVER_TINTS, Screen, ScreenHeader } from '@/ui';

import { DESIGN_COVERS } from './dev-covers-design';

/** SVG сюжета из макета с подставленным цветом палитры. */
export function designSvg(kind: string, tint: CoverTint): string {
  const c = COVER_PALETTES[tint] as unknown as Record<string, string>;
  return (DESIGN_COVERS[kind] ?? '').replace(/\{\{c\.(\w+)\}\}/g, (_, role: string) => c[role] ?? '#f0f').replace(/\{\{t\}\}/g, tint);
}

const SIZE = 150;

/**
 * Сравнение обложек с макетом (только в разработке): слева — SVG из холста (V1Cover.dc.html) как есть,
 * справа — наш компонент. Анимация выключена у обоих, чтобы сравнивать одно и то же мгновение.
 */
export function DevCoversScreen() {
  useTitle('Обложки: сравнение');
  const [tint, setTint] = useState<CoverTint>('cobalt');
  return (
    <Screen label="Сравнение обложек">
      <ScreenHeader eyebrow="Макет ↔ веб" title="Обложки" />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {COVER_TINTS.map((t) => (
          <button key={t} type="button" onClick={() => setTint(t)} aria-pressed={t === tint} style={{ width: 28, height: 28, borderRadius: 14, border: t === tint ? '3px solid #141414' : 0, background: COVER_PALETTES[t].d }} aria-label={COVER_TINT_NAMES[t]} />
        ))}
      </div>
      <div data-compare style={{ display: 'grid', gridTemplateColumns: `repeat(2, ${SIZE}px)`, gap: '10px 14px' }}>
        {COVER_KINDS.map((kind) => (
          <div key={kind} style={{ display: 'contents' }}>
            <div>
              <div
                data-design={kind}
                style={{ width: SIZE, height: SIZE, borderRadius: 28, overflow: 'hidden', background: '#EEEAE3' }}
                dangerouslySetInnerHTML={{ __html: designSvg(kind, tint).replace('<svg ', `<svg style="display:block;width:100%;height:100%" `) }}
              />
              <div className="caps" style={{ marginTop: 4 }}>
                макет · {COVER_KIND_NAMES[kind]}
              </div>
            </div>
            <div>
              <div data-ours={kind}>
                <Cover cover={{ kind, tint }} size={SIZE} motion={false} />
              </div>
              <div className="caps" style={{ marginTop: 4 }}>
                веб · {COVER_KIND_NAMES[kind]}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Screen>
  );
}

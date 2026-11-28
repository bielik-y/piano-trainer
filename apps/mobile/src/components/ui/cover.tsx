import type { CoverKind, PieceCover } from '@piano/contracts';
import { useEffect, useMemo } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { COVER_PALETTES, type CoverPalette } from '@/theme/covers';

const GRAIN = require('../../../assets/images/grain.png');

/**
 * Обложка произведения «Мягкого звука» — по мотивам референса Soft / Sound: чёткие круги, дуги и клинья
 * с тонким светлым краем, залитые «аэрографом» (мягкие радиальные пятна вместо размытия) на кремовой бумаге,
 * поверх — зерно. Шесть сюжетов и десять цветов палитры (`theme/covers.ts`); пара задаётся при добавлении
 * случайно, пользователь может выбрать свою. Туман медленно дрейфует, линза в круге поворачивается, формы
 * чуть поднимаются; при «Уменьшении движения» или motion = false — статично. С ошибками — обесцвечена.
 */
type Props = {
  cover: PieceCover;
  size: number;
  radius: number;
  gray?: boolean;
  /** false — без анимации (миниатюры в выборе обложки). */
  motion?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Cover({ cover, size, radius, gray = false, motion = true, style }: Props) {
  const reduce = useReducedMotion() || !motion;
  const t1 = useLoop(14000, reduce);
  const t2 = useLoop(18000, reduce);
  const t3 = useLoop(20000, reduce);
  const t4 = useLoop(16000, reduce);
  const d = size * 0.04;

  const drift1 = useAnimatedStyle(() => ({
    transform: [{ translateX: t1.value * d }, { translateY: t1.value * d * 0.75 }],
  }));
  const drift2 = useAnimatedStyle(() => ({
    transform: [{ translateX: -t2.value * d }, { translateY: t2.value * d * 0.5 }],
  }));
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${-7 * t3.value}deg` }] }));
  const rise = useAnimatedStyle(() => ({
    transform: [{ translateX: -t4.value * d * 0.25 }, { translateY: -t4.value * d * 0.75 }],
  }));

  const palette = COVER_PALETTES[cover.tint] ?? COVER_PALETTES.cobalt;
  const spec = useMemo(() => buildSpec(cover.kind, palette), [cover.kind, palette]);
  const layer = (content: React.ReactNode) => (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
      {content}
    </Svg>
  );

  return (
    <View
      style={[{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {layer(spec.base)}
      {spec.drift1 ? <Animated.View style={[StyleSheet.absoluteFill, drift1]}>{layer(spec.drift1)}</Animated.View> : null}
      {spec.drift2 ? <Animated.View style={[StyleSheet.absoluteFill, drift2]}>{layer(spec.drift2)}</Animated.View> : null}
      {spec.rise ? <Animated.View style={[StyleSheet.absoluteFill, rise]}>{layer(spec.rise)}</Animated.View> : null}
      {spec.lens ? (
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: spec.lens.origin }, turn]}>
          {layer(spec.lens.content)}
        </Animated.View>
      ) : null}
      {spec.top ? layer(spec.top) : null}
      <View style={[StyleSheet.absoluteFill, styles.grain]} pointerEvents="none">
        <Image source={GRAIN} resizeMode="repeat" style={StyleSheet.absoluteFill} />
      </View>
      {gray ? <View style={[StyleSheet.absoluteFill, styles.gray]} pointerEvents="none" /> : null}
    </View>
  );
}

/** Бесконечное «туда и обратно» 0 → 1 → 0. */
function useLoop(duration: number, reduce: boolean) {
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      v.value = 0;
      return;
    }
    v.value = withRepeat(
      withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [duration, reduce, v]);
  return v;
}

// ───────────── сюжеты: координаты в квадрате 100×100, как на холсте ─────────────

/** Пятно «аэрографа»: радиальный градиент от цвета к прозрачному, вместо размытия. */
function Mist({
  id,
  cx,
  cy,
  rx,
  ry,
  color,
  opacity = 1,
  rotate,
}: {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  color: string;
  opacity?: number;
  rotate?: number;
}) {
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="0.42" stopColor={color} stopOpacity={opacity * 0.82} />
          <Stop offset="0.75" stopColor={color} stopOpacity={opacity * 0.3} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={`url(#${id})`}
        transform={rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined}
      />
    </>
  );
}

function Lin({
  id,
  x1,
  y1,
  x2,
  y2,
  stops,
}: {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: [number, string][];
}) {
  return (
    <LinearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops.map(([o, c]) => (
        <Stop key={o} offset={o} stopColor={c} />
      ))}
    </LinearGradient>
  );
}

const Rim = ({ cx, cy, r, o = 0.55 }: { cx: number; cy: number; r: number; o?: number }) => (
  <Circle cx={cx} cy={cy} r={r} fill="none" stroke="#fff" strokeOpacity={o} strokeWidth={0.4} />
);

type Spec = {
  base: React.ReactNode;
  drift1?: React.ReactNode;
  drift2?: React.ReactNode;
  rise?: React.ReactNode;
  lens?: { origin: string; content: React.ReactNode };
  top?: React.ReactNode;
};

/** Сюжет в цветах палитры c; кремовые и белые блики от цвета не зависят. */
function buildSpec(kind: CoverKind, c: CoverPalette): Spec {
  switch (kind) {
    case 'still':
      return {
        base: (
          <>
            <Rect width={100} height={100} fill="#EEEAE3" />
            <Mist id="s3" cx={100} cy={102} rx={34} ry={32} color={c.m} opacity={0.75} />
          </>
        ),
        drift1: (
          <>
            <Mist id="s1" cx={52} cy={2} rx={50} ry={44} color={c.d} opacity={0.95} />
            <Mist id="s2" cx={88} cy={20} rx={30} ry={38} color={c.d} opacity={0.85} />
          </>
        ),
        drift2: (
          <>
            <Mist id="s4" cx={10} cy={84} rx={62} ry={46} color={c.d} />
            <Mist id="s5" cx={34} cy={104} rx={48} ry={26} color={c.d2} />
          </>
        ),
        rise: (
          <>
            <Defs>
              <ClipPath id="sc">
                <Circle cx={63} cy={57} r={34} />
              </ClipPath>
              <Lin id="sg" x1={0.95} y1={0.05} x2={0.2} y2={0.95} stops={[[0, c.d2], [0.42, c.d], [0.66, c.s], [0.84, '#ECE8E0']]} />
            </Defs>
            <G clipPath="url(#sc)">
              <Rect width={100} height={100} fill="url(#sg)" />
            </G>
          </>
        ),
        lens: {
          origin: '63% 57%',
          content: (
            <>
              <Defs>
                <ClipPath id="slc">
                  <Circle cx={63} cy={57} r={34} />
                </ClipPath>
              </Defs>
              <G clipPath="url(#slc)">
                <Mist id="sl" cx={46} cy={74} rx={44} ry={20} rotate={42} color="#EEEAE3" />
              </G>
            </>
          ),
        },
        top: <Rim cx={63} cy={57} r={34} />,
      };
    case 'morning':
      return {
        base: (
          <>
            <Defs>
              <Lin id="mb" x1={0} y1={0} x2={1} y2={1} stops={[[0, c.w], [0.35, c.s], [0.72, c.m], [1, c.d2]]} />
            </Defs>
            <Rect width={100} height={100} fill="url(#mb)" />
            <Circle cx={-14} cy={118} r={96} fill="none" stroke="#fff" strokeOpacity={0.3} strokeWidth={3} />
            <Circle cx={-14} cy={118} r={96} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={0.6} />
          </>
        ),
        drift1: <Mist id="m1" cx={6} cy={10} rx={48} ry={44} color="#F1EFEA" opacity={0.9} />,
        drift2: <Mist id="m2" cx={96} cy={30} rx={38} ry={48} color={c.d} opacity={0.6} />,
        rise: (
          <>
            <Defs>
              <ClipPath id="mc">
                <Circle cx={74} cy={104} r={40} />
              </ClipPath>
              <Lin id="mg" x1={0.2} y1={0} x2={0.8} y2={1} stops={[[0, c.l], [0.5, '#EDEAE4'], [1, '#F3F0EA']]} />
            </Defs>
            <G clipPath="url(#mc)">
              <Rect width={100} height={110} fill="url(#mg)" />
              <Mist id="m3" cx={90} cy={70} rx={32} ry={22} color={c.m} opacity={0.6} />
            </G>
            <Rim cx={74} cy={104} r={40} o={0.6} />
          </>
        ),
      };
    case 'quiet':
      return {
        base: (
          <>
            <Defs>
              <Lin id="qb" x1={0} y1={0} x2={1} y2={1} stops={[[0, '#F3F0EB'], [1, c.mist]]} />
              <ClipPath id="qc">
                <Circle cx={-4} cy={106} r={82} />
              </ClipPath>
              <Lin id="qg" x1={1} y1={0} x2={0} y2={1} stops={[[0, c.l], [0.45, c.m], [1, c.d]]} />
            </Defs>
            <Rect width={100} height={100} fill="url(#qb)" />
            <G clipPath="url(#qc)">
              <Rect width={100} height={100} fill="url(#qg)" />
              <Mist id="q2" cx={8} cy={96} rx={42} ry={32} color={c.d2} />
            </G>
          </>
        ),
        drift1: <Mist id="q1" cx={80} cy={14} rx={44} ry={40} color="#FFFFFF" opacity={0.6} />,
        lens: {
          origin: '-4% 106%',
          content: (
            <>
              <Defs>
                <ClipPath id="qlc">
                  <Circle cx={-4} cy={106} r={82} />
                </ClipPath>
              </Defs>
              <G clipPath="url(#qlc)">
                <Mist id="ql" cx={52} cy={40} rx={34} ry={24} color={c.w} opacity={0.8} />
              </G>
            </>
          ),
        },
        top: <Rim cx={-4} cy={106} r={82} o={0.7} />,
      };
    case 'horizon':
      return {
        base: (
          <>
            <Defs>
              <Lin id="hb" x1={0} y1={0} x2={1} y2={1} stops={[[0, c.d], [1, c.x]]} />
            </Defs>
            <Rect width={100} height={100} fill="url(#hb)" />
          </>
        ),
        rise: (
          <>
            <Defs>
              <Lin id="hc" x1={0} y1={1} x2={1} y2={0} stops={[[0, c.m], [1, c.s]]} />
            </Defs>
            <Circle cx={104} cy={-6} r={64} fill="url(#hc)" />
            <Rim cx={104} cy={-6} r={64} o={0.5} />
          </>
        ),
        drift1: <Mist id="h1" cx={78} cy={22} rx={38} ry={32} color="#FFFFFF" opacity={0.45} />,
        top: (
          <>
            <Defs>
              <Lin id="hw" x1={0} y1={1} x2={1} y2={0} stops={[[0, c.l], [0.5, '#F3F0EA'], [1, c.w]]} />
              <Lin id="hd" x1={0} y1={1} x2={1} y2={0} stops={[[0, c.x], [1, c.m]]} />
            </Defs>
            <Path d="M-5 92 C 22 68, 60 56, 106 52 L106 66 C 70 68, 36 80, 12 106 Z" fill="url(#hw)" />
            <Path d="M-5 92 C 22 68, 60 56, 106 52" fill="none" stroke="#fff" strokeOpacity={0.7} strokeWidth={0.4} />
            <Path d="M12 106 C 36 80, 70 68, 106 66 L106 106 Z" fill="url(#hd)" />
          </>
        ),
        drift2: <Mist id="h2" cx={80} cy={92} rx={38} ry={22} color={c.m} opacity={0.5} />,
      };
    case 'falling':
      return {
        base: (
          <>
            <Defs>
              <Lin id="fb" x1={0} y1={0} x2={1} y2={1} stops={[[0, '#EEEAE3'], [0.45, c.l], [0.8, c.m], [1, c.d2]]} />
              <ClipPath id="fc">
                <Circle cx={92} cy={96} r={56} />
              </ClipPath>
              <Lin id="fg" x1={0} y1={0} x2={1} y2={1} stops={[[0, c.m], [1, c.x]]} />
            </Defs>
            <Rect width={100} height={100} fill="url(#fb)" />
            <G clipPath="url(#fc)">
              <Rect width={100} height={100} fill="url(#fg)" />
            </G>
          </>
        ),
        drift1: <Mist id="f1" cx={14} cy={14} rx={52} ry={46} color="#F1EEE8" />,
        lens: {
          origin: '92% 96%',
          content: (
            <>
              <Defs>
                <ClipPath id="flc">
                  <Circle cx={92} cy={96} r={56} />
                </ClipPath>
              </Defs>
              <G clipPath="url(#flc)">
                <Mist id="fl" cx={50} cy={56} rx={34} ry={16} rotate={-30} color={c.w} opacity={0.85} />
              </G>
            </>
          ),
        },
        top: <Rim cx={92} cy={96} r={56} o={0.6} />,
      };
    case 'softer':
      return {
        base: (
          <>
            <Defs>
              <Lin id="ob" x1={0} y1={0} x2={1} y2={1} stops={[[0, c.l], [1, c.m]]} />
            </Defs>
            <Rect width={100} height={100} fill="url(#ob)" />
          </>
        ),
        drift1: <Mist id="o1" cx={30} cy={30} rx={44} ry={38} color="#FFFFFF" opacity={0.55} />,
        rise: (
          <>
            <Defs>
              <Lin id="ow" x1={0} y1={1} x2={1} y2={0} stops={[[0, c.w], [0.6, '#F4F1EB'], [1, '#ECE8E1']]} />
            </Defs>
            <Circle cx={120} cy={-10} r={84} fill="url(#ow)" />
            <Rim cx={120} cy={-10} r={84} o={0.8} />
          </>
        ),
        drift2: (
          <>
            <Defs>
              <Lin id="od" x1={1} y1={0} x2={0} y2={1} stops={[[0, c.m], [1, c.x]]} />
            </Defs>
            <Circle cx={-6} cy={106} r={48} fill="url(#od)" />
            <Rim cx={-6} cy={106} r={48} o={0.45} />
          </>
        ),
      };
  }
}

const styles = StyleSheet.create({
  grain: { opacity: 0.55, mixBlendMode: 'overlay' },
  /** Серая заливка в режиме «насыщенность» обесцвечивает всё под ней (iOS и Android). */
  gray: { backgroundColor: '#8A8A8A', mixBlendMode: 'saturation' },
});

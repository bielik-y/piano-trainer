import { Asset } from 'expo-asset';

const GRAIN = Asset.fromModule(require('../../../assets/images/grain.png')).uri;

/**
 * Зерно поверх обложки в вебе. <Image resizeMode="repeat"> из react-native-web повторяет текстуру
 * только в пределах своего естественного размера, и зерно лежало квадратом в углу обложки.
 * Поэтому здесь обычный CSS-фон: та же текстура 160×160, повтор на всю площадь.
 */
export function CoverGrain() {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: `url(${GRAIN})`,
        backgroundRepeat: 'repeat',
        backgroundSize: '160px 160px',
        opacity: 0.55,
        mixBlendMode: 'overlay',
        pointerEvents: 'none',
      }}
    />
  );
}

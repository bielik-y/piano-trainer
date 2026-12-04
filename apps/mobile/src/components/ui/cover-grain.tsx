import { Image, StyleSheet, View } from 'react-native';

const GRAIN = require('../../../assets/images/grain.png');

/** Зерно поверх обложки: текстура 160×160 повторяется на всю площадь. В вебе — cover-grain.web.tsx. */
export function CoverGrain() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.grain]} pointerEvents="none">
      <Image source={GRAIN} resizeMode="repeat" style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  grain: { opacity: 0.55, mixBlendMode: 'overlay' },
});

import React from 'react';
import { Image, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { club, clubCrest } from '../config/club';
import { useTheme } from '../theme/ThemeProvider';
export function Crest({ size = 68, height = club.id === 'esporte' ? size : size * 1.27 }: { size?: number; height?: number }) {
  return <Image source={clubCrest} accessibilityLabel={`Escudo do ${club.name}`} resizeMode="contain" style={{ width: size, height }} />;
}

export function CrestBadge({ size }: { size: number }) {
  const { colors, isDark } = useTheme();
  const crestSize = Math.round(size * 0.74);
  return <LinearGradient colors={[colors.primary, colors.gold]} style={{ width: size, height: size, padding: 2, borderRadius: size / 2 }}>
    <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: isDark ? colors.header : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      <Crest size={crestSize} height={crestSize} />
    </View>
  </LinearGradient>;
}

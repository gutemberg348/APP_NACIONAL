import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Newspaper, Home, QrCode, ShoppingBag, User } from 'lucide-react-native';
import type { Tab } from '@nacional/shared/types';
import { Text } from '../components/Typography';
import { useLiveReducedMotion } from '../hooks/useLiveReducedMotion';
import { useTheme } from '../theme/ThemeProvider';

const tabs = [
  { id: 'home', icon: Home, label: 'Início' },
  { id: 'news', icon: Newspaper, label: 'Notícias' },
  { id: 'card', icon: QrCode, label: 'Carteira' },
  { id: 'shop', icon: ShoppingBag, label: 'Loja' },
  { id: 'profile', icon: User, label: 'Perfil' },
] as const;

type TabId = typeof tabs[number]['id'];
type ViewRef = React.RefObject<React.ComponentRef<typeof View> | null>;

export function ClubTabs({ active, onChange, blurTarget }: { active: Tab | null; onChange: (tab: TabId) => void; blurTarget: ViewRef }) {
  const { colors, isDark } = useTheme();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useLiveReducedMotion();
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const offset = useRef(new Animated.Value(0)).current;
  const rowWidth = useRef(0);
  const lastOffset = useRef(0);
  const [slotWidth, setSlotWidth] = useState(0);
  const [preview, setPreview] = useState<number | null>(null);
  const selectedIndex = tabs.findIndex(tab => tab.id === active);
  const latest = useRef({ active, onChange });
  latest.current = { active, onChange };
  const dragging = preview !== null;

  useEffect(() => {
    if (dragging || !slotWidth) return;
    const toValue = selectedIndex >= 0 ? selectedIndex * slotWidth : lastOffset.current;
    if (reduceMotion) {
      offset.setValue(toValue);
      return;
    }
    const animation = Animated.spring(offset, {
      toValue, stiffness: 350, damping: 30, mass: 0.75, overshootClamping: true,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [dragging, offset, reduceMotion, selectedIndex, slotWidth]);

  const drag = useMemo(() => {
    let pageX: number | undefined;
    let fingerX = 0;
    let settledIndex = 0;
    let gestureId = 0;
    let cancelled = false;
    function move() {
      const widthPerTab = rowWidth.current / tabs.length;
      if (pageX === undefined || !widthPerTab || cancelled) return;
      const next = Math.max(0, Math.min(fingerX - pageX - widthPerTab / 2, widthPerTab * (tabs.length - 1)));
      settledIndex = Math.round(next / widthPerTab);
      lastOffset.current = next;
      offset.setValue(next);
      setPreview(settledIndex);
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, state) => rowWidth.current > 0 && state.numberActiveTouches === 1
        && Math.abs(state.dx) > 8 && Math.abs(state.dx) > 1.25 * Math.abs(state.dy),
      onPanResponderGrant: (_, state) => {
        const id = ++gestureId;
        pageX = undefined;
        fingerX = state.x0;
        settledIndex = Math.max(0, tabs.findIndex(tab => tab.id === latest.current.active));
        cancelled = false;
        offset.stopAnimation();
        setPreview(settledIndex);
        row.current?.measure((_x, _y, _width, _height, leftEdge) => {
          if (id !== gestureId) return;
          pageX = leftEdge;
          move();
        });
      },
      onPanResponderMove: (_, state) => {
        if (state.numberActiveTouches !== 1) cancelled = true;
        fingerX = state.moveX;
        move();
      },
      onPanResponderRelease: () => {
        gestureId++;
        setPreview(null);
        const next = tabs[settledIndex]?.id;
        if (!cancelled && pageX !== undefined && next && latest.current.active !== next) latest.current.onChange(next);
      },
      onPanResponderTerminate: () => {
        gestureId++;
        setPreview(null);
      },
    });
  }, [offset]);

  return <View style={[styles.bar, { marginLeft: Math.max(left, 12), marginRight: Math.max(right, 12), marginBottom: Math.max(bottom, 10), borderColor: colors.navBorder }]}>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glass]}>
      <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={43} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: `${colors.nav}E0` }]} />
    </View>
    <View ref={row} collapsable={false} accessibilityRole="tablist" {...drag.panHandlers} onLayout={({ nativeEvent }) => {
      rowWidth.current = nativeEvent.layout.width;
      const nextWidth = rowWidth.current / tabs.length;
      offset.setValue(Math.max(0, selectedIndex) * nextWidth);
      setSlotWidth(nextWidth);
    }} style={[styles.row, Platform.OS === 'web' && { touchAction: 'pan-y' } as object]}>
      {slotWidth > 0 && (selectedIndex >= 0 || dragging) && <Animated.View pointerEvents="none" style={[styles.capsule, {
        width: slotWidth, backgroundColor: colors.navActive, transform: [{ translateX: offset }],
      }]} />}
    {tabs.map(({ id, icon: Icon, label }, index) => {
      const selected = active === id;
      const highlighted = dragging ? preview === index : selected;
      const color = highlighted ? colors.navActiveText : colors.navText;
      return <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="tab" accessibilityLabel={label}
        aria-selected={selected} style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.7 : 1, minHeight: height < 720 ? 56 : 60 }]}>
        <Icon size={24} color={color} fill={id === 'home' && highlighted ? color : 'none'} strokeWidth={1.7} />
        <Text style={{ fontSize: width <= 360 ? 10 : 11, lineHeight: 16, fontWeight: highlighted ? '700' : '500', color }}>{label}</Text>
      </Pressable>;
    })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  bar: { marginTop: -8, padding: 7, borderRadius: 40, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 18, elevation: 5 },
  glass: { borderRadius: 39, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  capsule: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 30 },
  tab: { flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'center', paddingVertical: 5, gap: 4, borderRadius: 30 },
});

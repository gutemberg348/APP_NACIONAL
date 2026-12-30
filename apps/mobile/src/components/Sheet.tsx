import React from 'react';
import { Modal, View, Pressable, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import type { ScrollViewProps } from 'react-native';
import { Text } from './Typography';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { AdminButton } from './admin/AdminControls';
import { AdminModalBackdrop, useAdminModalBackdrop } from './admin/AdminModalBackdrop';
export function Sheet({ visible, title, description, onClose, children, footer, closeDisabled = false, centered = false, editor = false, expandedOnPhone = false, reduceMotion = false, scrollRef, onContentSizeChange, scrollEvents }: React.PropsWithChildren<{
  visible: boolean; title: string; description?: string; onClose: () => void; footer?: React.ReactNode; closeDisabled?: boolean; centered?: boolean; editor?: boolean;
  expandedOnPhone?: boolean; reduceMotion?: boolean;
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>; onContentSizeChange?: (width: number, height: number) => void;
  scrollEvents?: Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'scrollEventThrottle'>;
}>) {
  const { colors, variant, isDark } = useTheme();
  const adminBackdrop = useAdminModalBackdrop();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = width >= 768 && (Platform.OS === 'web' || variant === 'admin');
  const expanded = expandedOnPhone && width < 768;
  const dialog = centered || desktop;
  const radius = variant === 'admin' ? 12 : 20;
  const close = () => { if (!closeDisabled) onClose(); };

  if (expanded) return <Modal visible={visible} animationType={reduceMotion || adminBackdrop ? 'none' : 'fade'}
    presentationStyle="overFullScreen" transparent hardwareAccelerated onRequestClose={close}>
    <View style={[phoneStyles.frame, {
      paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + 8,
      paddingBottom: Math.max(8, Platform.OS === 'android' ? 0 : insets.bottom),
      paddingLeft: Math.max(insets.left, 8), paddingRight: Math.max(insets.right, 8),
    }]}>
      {adminBackdrop ? <AdminModalBackdrop onDismiss={closeDisabled ? undefined : close} />
        : <Pressable onPress={close} disabled={closeDisabled} accessible={false} style={[StyleSheet.absoluteFill, phoneStyles.scrim]} />}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={phoneStyles.fill}>
        <View role="dialog" aria-modal accessibilityLabel={title} accessibilityViewIsModal
          style={[phoneStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[phoneStyles.header, { borderColor: colors.border }]}>
            <View style={editorStyles.heading}>
              <Text heading accessibilityRole="header" style={{ color: colors.text, fontSize: 21, lineHeight: 25, fontWeight: '700' }}>{title}</Text>
              {!!description && <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{description}</Text>}
            </View>
            <Pressable onPress={close} disabled={closeDisabled} accessibilityRole="button" accessibilityLabel="Fechar janela" style={phoneStyles.close}>
              <X color={colors.muted} size={22} />
            </Pressable>
          </View>
          <ScrollView ref={scrollRef} {...scrollEvents} onContentSizeChange={onContentSizeChange} style={phoneStyles.fill}
            contentContainerStyle={editorStyles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {children}
          </ScrollView>
          {!!footer && <View style={[phoneStyles.footer, { borderColor: colors.border }]}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </View>
  </Modal>;

  if (adminBackdrop) return <Modal visible={visible} presentationStyle="overFullScreen" transparent hardwareAccelerated
    animationType="none" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[editorStyles.overlay, { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) }]}>
      <AdminModalBackdrop onDismiss={!editor && !closeDisabled ? onClose : undefined} />
      <View role="dialog" aria-modal accessibilityLabel={title} accessibilityViewIsModal
        style={[editorStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[editorStyles.header, { borderColor: colors.border }]}>
          <View style={editorStyles.heading}>
            <Text heading accessibilityRole="header" style={{ fontSize: 23, lineHeight: 29, fontWeight: '700', color: colors.text }}>{title}</Text>
            {!!description && <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>{description}</Text>}
          </View>
          <AdminButton label="Fechar janela" icon={X} iconOnly variant="ghost" disabled={closeDisabled} onPress={close} />
        </View>
        <ScrollView ref={scrollRef} {...scrollEvents} onContentSizeChange={onContentSizeChange} style={[editorStyles.scroll, Platform.OS === 'web' && { colorScheme: isDark ? 'dark' : 'light' } as object]}
          contentContainerStyle={editorStyles.content} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {children}
        </ScrollView>
        {!!footer && <View style={[editorStyles.footer, { borderColor: colors.border, backgroundColor: colors.surface }]}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
  return <Modal visible={visible} animationType={reduceMotion ? 'none' : dialog || variant === 'admin' ? 'fade' : 'slide'} presentationStyle="overFullScreen" transparent onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: dialog ? 'center' : 'flex-end', padding: desktop ? 24 : centered ? 16 : 0 }}>
      <Pressable onPress={close} disabled={closeDisabled} accessibilityLabel="Fechar janela" style={[StyleSheet.absoluteFill, { backgroundColor: variant === 'admin' ? '#11111155' : '#000a' }]} />
      <View accessibilityViewIsModal style={{ width: '100%', maxWidth: centered ? 620 : desktop ? 720 : 640, alignSelf: 'center', backgroundColor: variant === 'admin' ? colors.surface : colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: dialog ? radius : undefined, borderTopLeftRadius: dialog || variant === 'admin' ? radius : 32, borderTopRightRadius: dialog || variant === 'admin' ? radius : 32, padding: desktop ? 24 : variant === 'admin' ? 16 : 24, paddingBottom: centered ? 18 : Math.max(insets.bottom, variant === 'admin' ? 16 : 24), maxHeight: dialog ? '90%' : variant === 'admin' ? '92%' : '88%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: variant === 'admin' ? 14 : 20, paddingBottom: variant === 'admin' ? 16 : 0, borderBottomWidth: variant === 'admin' ? 1 : 0, borderColor: colors.border }}><Text accessibilityRole="header" style={{ fontSize: variant === 'admin' ? 19 : 22, lineHeight: 28, fontWeight: variant === 'admin' ? '600' : '700', color: colors.text, flex: 1 }}>{title}</Text>{variant === 'admin' ? <AdminButton label="Fechar janela" icon={X} iconOnly variant="ghost" disabled={closeDisabled} onPress={close} /> : <Pressable onPress={close} disabled={closeDisabled} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12}><X color={colors.muted} size={24} /></Pressable>}</View>
        <ScrollView ref={scrollRef} {...scrollEvents} onContentSizeChange={onContentSizeChange} style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>{children}</ScrollView>
        {footer && <View style={{ flexShrink: 0, marginTop: 16 }}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const phoneStyles = StyleSheet.create({
  frame: { flex: 1 },
  fill: { flex: 1, minHeight: 0 },
  scrim: { backgroundColor: '#000a' },
  card: { flex: 1, minHeight: 0, borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, borderBottomWidth: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  footer: { flexShrink: 0, borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
});

const editorStyles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  card: {
    width: '100%', maxWidth: 760, maxHeight: '94%', borderRadius: 20, borderWidth: 1,
    shadowColor: '#080507', shadowOffset: { width: 0, height: 12 }, shadowRadius: 36, shadowOpacity: 0.42, elevation: 16,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderBottomWidth: 1 },
  heading: { flex: 1, gap: 4 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 16, gap: 16 },
  footer: { flexShrink: 0, borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 9, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
});

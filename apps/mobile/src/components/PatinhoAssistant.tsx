import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { ArrowUp, ArrowUpRight, Sparkles } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLiveReducedMotion } from '../hooks/useLiveReducedMotion';
import { useServerClock } from '../hooks/useServerClock';
import { useTheme } from '../theme/ThemeProvider';
import { club } from '../config/club';
import { patinhoApi, type FanButton, type FanCheckout, type FanDestination, type FanMatchCard, type PatinhoAction, type PatinhoMessage } from '../services/patinho';
import { money } from '../utils/format';
import { Text, TextInput } from './Typography';
import { Sheet } from './Sheet';
import { ProductImage } from './shop/ProductImage';
import { matchTitle, reportPeriods, usePatinhoWorkflow } from './usePatinhoWorkflow';
import { CanarioMatchCard, CanarioTickets, type CanarioTicketView } from './CanarioTickets';

type Props = {
  admin?: { token: string; onSaved: () => void };
  onOpenChange?: (open: boolean) => void;
  onNavigate?: (destination: FanDestination) => void;
  checkoutRequest?: FanCheckout | null;
  onCheckoutResumed?: () => void;
  hidden?: boolean;
};
type ReplyOptions = { buttons?: FanButton[]; quickReplies?: string[]; matchCards?: FanMatchCard[] };
type ChatMessage = PatinhoMessage & ReplyOptions & { id: number };
type RevealingReply = { id: number; characters: string[] };
const shortcuts: { action: PatinhoAction; label: string }[] = [
  { action: 'news', label: 'Criar notícia' },
  { action: 'product', label: 'Cadastrar produto' },
  { action: 'report', label: 'Relatório de ingressos' },
  { action: 'ticket', label: 'Emitir ingresso manual' },
];
const fanShortcuts = [
  { label: 'Comprar ingresso', question: 'Como compro ingresso?', type: 'tickets' },
  { label: 'Próximo jogo', question: 'Qual é o próximo jogo do Nacional?', type: 'tickets' },
  { label: 'Sócio-torcedor', question: 'Como faço para virar sócio-torcedor?', type: 'membership' },
  { label: 'Camisas do Naça', question: 'Quais camisas encontro na loja?', type: 'shop' },
] as const;

export function PatinhoAssistant(props: Props) {
  return club.id === 'nacional' ? <PatinhoChat {...props} /> : null;
}

function PatinhoChat({ admin, onOpenChange, onNavigate, hidden, checkoutRequest, onCheckoutResumed }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useLiveReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [reveal, setReveal] = useState<RevealingReply | null>(null);
  const [visibleCharacters, setVisibleCharacters] = useState(0);
  const [ticketView, setTicketView] = useState<CanarioTicketView | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const latestCatalog = messages.findLast(row => row.matchCards?.length)?.matchCards?.[0]?.match.serverTime;
  const latestMessage = messages.at(-1);
  const latestListId = latestMessage && (latestMessage.matchCards?.length ?? 0) > 1 ? latestMessage.id : null;
  const { now } = useServerClock(latestCatalog, open && !hidden && !ticketView && !!latestCatalog);
  const lock = useRef(false);
  const openRef = useRef(false);
  const messageId = useRef(0);
  const followingLatest = useRef(true);
  const scrollY = useRef(0);
  const listStart = useRef<{ id: number; y: number } | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollToTop = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []);
  const append = (role: PatinhoMessage['role'], content: string, options?: ReplyOptions) => {
    const id = ++messageId.current;
    setMessages(current => [...current, { id, role, content, ...options }].slice(-30));
    return id;
  };
  const workflow = usePatinhoWorkflow({ token: admin?.token, append, run, onSaved: admin?.onSaved });

  useEffect(() => {
    let live = true;
    void patinhoApi.status().then(status => { if (live) setEnabled(status.enabled); }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!checkoutRequest) return;
    setTicketView(checkoutRequest);
    openRef.current = true;
    setOpen(true);
    onCheckoutResumed?.();
  }, [checkoutRequest, onCheckoutResumed]);

  const ticketPage = ticketView ? `${ticketView.type}:${ticketView.id}` : '';
  useEffect(() => {
    if (ticketPage) scrollToTop();
  }, [ticketPage, scrollToTop]);

  useEffect(() => {
    if (!reveal) return;
    if (reduceMotion || hidden || !open) {
      setReveal(null);
      return;
    }
    const total = reveal.characters.length;
    const step = Math.max(2, Math.ceil(total / 38));
    let shown = step;
    const timer = setInterval(() => {
      shown += step;
      if (shown >= total) {
        clearInterval(timer);
        setReveal(null);
      } else setVisibleCharacters(shown);
    }, 35);
    return () => clearInterval(timer);
  }, [hidden, open, reduceMotion, reveal]);

  function scrollToLatest() {
    if (ticketView || !followingLatest.current) return;
    if (latestListId === null) {
      scroll.current?.scrollToEnd({ animated: false });
    } else if (listStart.current?.id === latestListId && reveal?.id !== latestListId) {
      scroll.current?.scrollTo({ y: listStart.current.y, animated: false });
    }
  }

  function trackScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (ticketView) return;
    const { contentSize, layoutMeasurement, contentOffset } = nativeEvent;
    if (contentSize.height - layoutMeasurement.height - contentOffset.y < 64) followingLatest.current = true;
    else if (contentOffset.y < scrollY.current) followingLatest.current = false;
    scrollY.current = contentOffset.y;
  }

  function show(opened: boolean) {
    openRef.current = opened;
    if (opened) followingLatest.current = true;
    else { setReveal(null); setTicketView(null); }
    setOpen(opened);
    onOpenChange?.(opened);
    if (opened && !enabled) void patinhoApi.status().then(status => setEnabled(status.enabled)).catch(() => {});
  }
  function navigate(destination: FanDestination) {
    if (destination.type === 'match') {
      openTicket({ type: 'details', id: destination.id });
      return;
    }
    show(false);
    onNavigate?.(destination);
  }

  function openTicket(view: CanarioTicketView) {
    Keyboard.dismiss();
    setReveal(null);
    setTicketView(view);
  }

  function backToChat() {
    followingLatest.current = true;
    setTicketView(null);
  }

  function signInToBuy(request: FanCheckout) {
    setTicketView(request);
    onNavigate?.(request);
  }

  async function run(work: () => Promise<void>, onError?: () => void) {
    if (lock.current) return;
    lock.current = true;
    followingLatest.current = true;
    setReveal(null);
    setPending(true);
    setError('');
    try {
      await work();
    } catch (err) {
      onError?.();
      setError(err instanceof Error ? err.message : 'Tente enviar a mensagem novamente.');
    } finally {
      lock.current = false;
      setPendingQuestion(null);
      setPending(false);
    }
  }

  function send(raw: string, fromComposer = false) {
    const message = raw.trim();
    if (!message || !workflow.acceptsText) return;
    return run(async () => {
      if (fromComposer) setInput('');
      if (workflow.flow) {
        if (workflow.flow.kind !== 'ticket') append('user', message);
        await workflow.answer(message);
      } else {
        setPendingQuestion(message);
        const recent = messages.slice(-8);
        const shownList = messages.findLast(row => (row.matchCards?.length ?? 0) > 1) || messages.findLast(row => row.matchCards?.length);
        if (shownList && !recent.includes(shownList)) recent.splice(0, 1, shownList);
        const history = recent.map(({ role, content, buttons, quickReplies, matchCards }) => {
          const options = [
            quickReplies?.length ? `Respostas sugeridas: ${quickReplies.join(' | ')}` : '',
            buttons?.length ? `Destinos apresentados: ${buttons.map(button => button.label).join(' | ')}` : '',
          ].filter(Boolean).join('\n').slice(0, 800);
          const context = options ? `\n${options}` : '';
          return { role, content: content.slice(0, 2200 - context.length) + context,
            ...(matchCards?.length && { shownMatchIds: matchCards.map(card => card.match.id) }) };
        });
        const reply = await patinhoApi.chat(message, history, admin?.token);
        setPendingQuestion(null);
        append('user', message);
        if (admin && reply.action) await workflow.start(reply.action);
        else {
          const id = append('assistant', reply.message, { buttons: reply.buttons, quickReplies: reply.quickReplies, matchCards: reply.matchCards });
          if (!reduceMotion && openRef.current) {
            const characters = Array.from(reply.message);
            setVisibleCharacters(Math.max(2, Math.ceil(characters.length / 38)));
            setReveal({ id, characters });
          }
        }
      }
    }, fromComposer ? () => setInput(current => current || raw) : undefined);
  }

  if (hidden || (!enabled && admin)) return null;
  const flow = workflow.flow;
  return <>
    {!open && <CanarioLauncher bottom={Math.max(insets.bottom, admin ? 16 : 10) + (admin ? 8 : 84)} reduceMotion={reduceMotion} onOpen={() => show(true)} />}
    {open && <Sheet visible centered expandedOnPhone reduceMotion={reduceMotion} title="Canário" description={ticketView ? 'Ingressos do Nacional de Patos' : admin ? 'Assistente da administração' : `Assistente do ${club.programName}`} closeDisabled={checkoutBusy} onClose={() => show(false)}
      scrollRef={scroll} onContentSizeChange={scrollToLatest} scrollEvents={{ onLayout: scrollToLatest, onScroll: trackScroll, scrollEventThrottle: 32 }}
      footer={!ticketView && <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 13 }}>{error}</Text>}
        {enabled && workflow.acceptsText && <View style={styles.composer}>
          <TextInput accessibilityLabel="Mensagem para o Canário" placeholder="Pergunte do seu jeito…" placeholderTextColor={colors.subtle}
            value={input} onChangeText={setInput} maxLength={1200} multiline
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.soft }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Enviar mensagem" disabled={pending || !input.trim()} onPress={() => void send(input, true)}
            style={[styles.send, { backgroundColor: colors.primaryStrong, opacity: pending || !input.trim() ? 0.45 : 1 }]}>
            {pending && !reduceMotion ? <ActivityIndicator size="small" color={colors.onPrimary} /> : <ArrowUp size={21} color={colors.onPrimary} />}
          </Pressable>
        </View>}
      </View>}>
      {ticketView ? <CanarioTickets key={ticketPage} view={ticketView} busy={checkoutBusy} onBusyChange={setCheckoutBusy} onStageChange={scrollToTop}
        onBuy={openTicket} onBack={backToChat} onLogin={signInToBuy} onMyTickets={() => navigate({ type: 'orders' })} />
        : <View style={{ gap: 12 }}>
        {!messages.length && !pendingQuestion && <>
          <Text style={{ color: colors.text, fontSize: 16, lineHeight: 23 }}>
            {admin ? 'O que vamos preparar hoje?' : 'Oi! Como posso ajudar?'}
          </Text>
          {!admin && <View style={styles.suggestions}>
            {fanShortcuts.map(({ label, question, type }) => <ChoiceButton key={label} label={label} disabled={pending}
              onPress={() => enabled ? void send(question) : navigate({ type })} />)}
          </View>}
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>{enabled
            ? 'Mantenha senhas, documentos e dados de pagamento nos formulários do app.'
            : 'O chat está indisponível neste momento. Você pode usar os atalhos acima.'}</Text>
        </>}
        {messages.map((row, index) => {
          const revealing = !reduceMotion && reveal?.id === row.id;
          const cards = row.matchCards ?? [];
          const links = row.buttons?.filter(button => button.type !== 'match' || !cards.some(card => card.match.id === button.id));
          return <View key={row.id} style={cards.length ? styles.matchMessage : undefined}
            onLayout={row.id === latestListId ? ({ nativeEvent }) => {
              listStart.current = { id: row.id, y: nativeEvent.layout.y };
              scrollToLatest();
            } : undefined}>
            <View style={[styles.bubble, (links?.length || row.quickReplies?.length) ? styles.withButtons : undefined, row.role === 'user'
              ? { alignSelf: 'flex-end', backgroundColor: colors.primarySoft }
              : { alignSelf: 'flex-start', backgroundColor: colors.soft }]}>
              <Text selectable={!revealing} accessibilityLabel={revealing ? row.content : undefined} style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>
                {revealing ? reveal.characters.slice(0, visibleCharacters).join('') : row.content}
              </Text>
              {!revealing && enabled && !pendingQuestion && index === messages.length - 1 && !!row.quickReplies?.length && <View style={[styles.suggestions, styles.quickReplies]}>
                {row.quickReplies.map(answer => <ChoiceButton key={answer} label={answer} disabled={pending} onPress={() => void send(answer)} />)}
              </View>}
              {!revealing && !!links?.length && onNavigate && <View style={styles.replyButtons}>
                {links.map(button => <Pressable key={'id' in button ? `${button.type}:${button.id}` : button.type} accessibilityRole="button"
                    onPress={() => navigate(button)} style={({ pressed }) => [styles.replyButton, { borderColor: colors.brandBorder, backgroundColor: colors.surface, opacity: pressed ? 0.72 : 1 }]}>
                    <Text style={{ flex: 1, color: colors.primary, fontSize: 13, lineHeight: 19, fontWeight: '700' }}>{button.label}</Text>
                    <ArrowUpRight size={17} color={colors.primary} />
                  </Pressable>)}
              </View>}
            </View>
            {!revealing && cards.map(card => <CanarioMatchCard key={card.match.id} card={card} now={now}
              onDetails={() => openTicket({ type: 'details', id: card.match.id, quantity: card.quantity })}
              onBuy={card.purchaseRequested ? () => openTicket({ type: 'checkout', id: card.match.id, quantity: card.quantity ?? 1 }) : undefined} />)}
          </View>;
        })}
        {!!pendingQuestion && <View style={[styles.bubble, { alignSelf: 'flex-end', backgroundColor: colors.primarySoft }]}>
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{pendingQuestion}</Text>
        </View>}
        {pending && <View style={[styles.bubble, { alignSelf: 'flex-start', backgroundColor: colors.soft }]}>
          <Text role="status" accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: 13 }}>
            {pendingQuestion ? 'Canário está digitando…' : 'Só um instante…'}
          </Text>
        </View>}
        {admin && !flow && <View style={styles.suggestions}>
          {shortcuts.map(({ label, action }) => <ChoiceButton key={action} label={label} disabled={pending} onPress={() => {
            setInput(''); void run(async () => { append('user', label); await workflow.start(action); });
          }} />)}
        </View>}
        {flow?.kind === 'news' && flow.step === 'review' && <Preview title={flow.title} imageUrl={flow.imageUrl}>
          {flow.illustrative && <Text style={{ color: colors.muted, fontSize: 12 }}>Capa ilustrativa gerada por IA</Text>}
          <Text style={{ color: colors.muted, fontSize: 13 }}>{flow.summary}</Text>
          <Text selectable style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{flow.body}</Text>
        </Preview>}
        {flow?.kind === 'product' && flow.step === 'review' && <Preview title={flow.name} imageUrl={flow.imageUrl}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{money(flow.priceCents)}</Text>
          <Text style={{ color: colors.muted }}>{flow.category}</Text>
          <Text style={{ color: colors.text, lineHeight: 20 }}>{flow.variants.map(variant => `${variant.label} · ${variant.initialStock} un.`).join('\n')}</Text>
          <Text style={{ color: colors.muted }}>{flow.weightGrams} g · {flow.widthCm} × {flow.heightCm} × {flow.lengthCm} cm</Text>
          {!!flow.description && <Text style={{ color: colors.muted }}>{flow.description}</Text>}
        </Preview>}
        {flow?.kind === 'report' && flow.data && <Preview title={`Ingressos · ${reportPeriods[flow.data.range]}`}>
          <ReportLine title="App" issued={flow.data.onlineIssued} used={flow.data.onlineUsed} revenue={`Bruto registrado ${money(flow.data.onlineGrossCents)} · Estornos ${money(flow.data.onlineRefundedCents)}`} />
          <ReportLine title="Bilheteria" issued={flow.data.counterIssued} used={flow.data.counterUsed} revenue={`Pedidos pagos ${money(flow.data.counterPaidCents)}`} />
          <Text style={{ color: colors.muted, fontSize: 12 }}>Período pela data do pedido ou da emissão, no horário de Patos.</Text>
        </Preview>}
        {flow?.kind === 'ticket' && flow.step === 'review' && flow.match && flow.lot && <Preview title={matchTitle(flow.match)}>
          <Text style={{ color: colors.text }}>{flow.holder} · {money(flow.lot.precoCentavos)}</Text>
          <Text style={{ color: colors.muted }}>{flow.sector?.setor.nome} · {flow.lot.nome}</Text>
          {flow.seat && <Text style={{ color: colors.muted }}>Bloco {flow.seat.blocoEscolhido} · Fileira {flow.seat.fileiraEscolhida} · Assento {flow.seat.assentoEscolhido}</Text>}
        </Preview>}
        {!!workflow.ticketCode && <Preview title="Código do ingresso"><Text selectable style={{ color: colors.text }}>{workflow.ticketCode}</Text></Preview>}
        {!!workflow.choices.length && <View style={styles.suggestions}>
          {workflow.choices.map(({ label, primary, run: applyChoice }) => <ChoiceButton key={label} label={label} primary={primary} disabled={pending} onPress={() => {
            setError(''); setInput(''); applyChoice();
          }} />)}
        </View>}
      </View>}
    </Sheet>}
  </>;
}

function CanarioLauncher({ bottom, reduceMotion, onOpen }: { bottom: number; reduceMotion: boolean; onOpen: () => void }) {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const animation = Animated.loop(Animated.timing(pulse, {
      toValue: 1, duration: 1350, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web',
    }), { iterations: 3 });
    animation.start();
    return () => { animation.stop(); pulse.setValue(0); };
  }, [pulse, reduceMotion]);
  return <View pointerEvents="box-none" style={[styles.launcherPosition, { bottom }]}>
    {!reduceMotion && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pulseRing, {
      borderColor: colors.primary, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.48, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }],
    }]} />}
    <Pressable accessibilityRole="button" accessibilityLabel="Conversar com o Canário"
      onPress={onOpen} style={({ pressed }) => [styles.launcher, { backgroundColor: colors.cardMiddle, opacity: pressed ? 0.82 : 1 }]}>
      <LinearGradient colors={[colors.cardStart, colors.cardMiddle]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
        style={[styles.launcherFace, { borderColor: colors.primary }]}>
        <Image source={require('../../assets/nacional-canario.png')} accessible={false} style={styles.mascot} resizeMode="contain" fadeDuration={0} />
      </LinearGradient>
      <View pointerEvents="none" style={[styles.sparkle, { backgroundColor: colors.primaryStrong, borderColor: colors.cardMiddle }]}>
        <Sparkles size={12} color={colors.onPrimary} strokeWidth={2} />
      </View>
    </Pressable>
  </View>;
}

function ChoiceButton({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled: boolean }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={[styles.suggestion, { borderColor: primary ? colors.primaryStrong : colors.border, backgroundColor: primary ? colors.primaryStrong : colors.surface, opacity: disabled ? 0.55 : 1 }]}>
    <Text style={{ color: primary ? colors.onPrimary : colors.text, fontSize: 13, fontWeight: primary ? '700' : '500' }}>{label}</Text>
  </Pressable>;
}

function Preview({ title, imageUrl, children }: React.PropsWithChildren<{ title: string; imageUrl?: string | null }>) {
  const { colors } = useTheme();
  return <View style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <Text heading style={{ color: colors.text, fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{title}</Text>
    {imageUrl && <ProductImage uri={imageUrl} label="Foto da prévia" style={styles.image} />}
    {children}
  </View>;
}

function ReportLine({ title, issued, used, revenue }: { title: string; issued: number; used: number; revenue: string }) {
  const { colors } = useTheme();
  return <View style={{ gap: 4 }}>
    <Text style={{ color: colors.text, fontWeight: '700' }}>{title}</Text>
    <Text style={{ color: colors.text }}>{issued} emitidos · {used} utilizados</Text>
    <Text style={{ color: colors.muted, fontSize: 12 }}>{revenue}</Text>
  </View>;
}

const launcherSize = 62;
const launcherRadius = launcherSize / 2;
const styles = StyleSheet.create({
  launcherPosition: { position: 'absolute', right: 16, zIndex: 12, width: launcherSize, height: launcherSize },
  launcher: { flex: 1, borderRadius: launcherRadius, elevation: 9, shadowColor: '#000', shadowOpacity: 0.28,
    shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  launcherFace: { flex: 1, borderRadius: launcherRadius, borderWidth: 1.5, overflow: 'hidden', alignItems: 'center' },
  pulseRing: { borderWidth: 2, borderRadius: launcherRadius },
  sparkle: { position: 'absolute', bottom: -2, right: -3, borderWidth: 2, borderRadius: 12, width: 23, height: 23,
    alignItems: 'center', justifyContent: 'center' },
  mascot: { position: 'absolute', top: -1, width: 61, height: 125 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 46, maxHeight: 112, borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, lineHeight: 20, textAlignVertical: 'top' },
  send: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bubble: { maxWidth: '92%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  withButtons: { width: '92%' },
  matchMessage: { gap: 8, alignSelf: 'stretch' },
  replyButtons: { gap: 6, marginTop: 10 },
  quickReplies: { marginTop: 10 },
  replyButton: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderRadius: 10 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  suggestion: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9 },
  preview: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 9 },
  image: { width: '100%', height: 210, borderRadius: 10 },
});

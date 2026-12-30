import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { CheckCircle, ShieldCheck, MapPin, SlidersHorizontal, TriangleAlert } from 'lucide-react-native';
import type { Match, Ticket, TicketQuote } from '@nacional/shared/types';
import { Sheet } from './Sheet';
import { Button, Panel, TextAction } from './ui';
import { Text } from './Typography';
import { useClub } from '../providers/ClubProvider';
import { useSession } from '../providers/SessionProvider';
import { useTheme } from '../theme/ThemeProvider';
import { clubApi } from '../services/club';
import { ApiError } from '../services/api';
import { useServerClock } from '../hooks/useServerClock';
import { matchDate, money, messageOf } from '../utils/format';
import { activeTicket, matchSaleState, ticketStatus, ticketStatusLabels } from '../utils/ticket-state';
import { PixCheckout } from './PixCheckout';
import { TicketGateAccess } from './TicketGateAccess';

import { usePurchaseCpf } from './PurchaseCpfField';
import { canReviewTicket, defaultTicketSelection, TicketSelection, type TicketSelectionValue } from './TicketSelection';

type QuoteUpdate = 'initial' | 'updating' | 'updated' | 'changed' | 'failed';

export function TicketSheet({ visible, onClose, selectedMatch, onMyTickets, embedded = false, initialSelection, onBusyChange, onStageChange }: {
  visible: boolean; onClose: () => void; selectedMatch?: Match; onMyTickets?: () => void;
  embedded?: boolean; initialSelection?: { quantity: number; sectorId?: string }; onBusyChange?: (busy: boolean) => void; onStageChange?: () => void;
}) {
  const cpf = usePurchaseCpf();
  const { data, requestTicket, refresh } = useClub();
  const { member, demoMode, token } = useSession();
  const { colors } = useTheme();
  const dashboardMatch = data?.matches.find(item => item.id === selectedMatch?.id);
  const match = selectedMatch
    ? (dashboardMatch && (dashboardMatch.serverTime || '') >= (selectedMatch.serverTime || '') ? dashboardMatch : selectedMatch)
    : data?.nextMatch;
  const [selection, setSelection] = useState(() => defaultTicketSelection(match ?? undefined, initialSelection?.quantity ?? 1, initialSelection?.sectorId));
  const { sectorId: selected, quantity } = selection;
  const [quote, setQuote] = useState<TicketQuote | null>(null);
  const [{ deadline, duration }, setQuoteTiming] = useState({ deadline: 0, duration: 0 });
  const [quoteUpdate, setQuoteUpdate] = useState<QuoteUpdate>('initial');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<Ticket | null>(null);
  const [instructions, setInstructions] = useState('');
  const { now, monotonic } = useServerClock(quote?.serverTime || data?.tickets[0]?.serverTime || match?.serverTime);
  const lock = useRef(false);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => {
    let alive = true;
    if (token && !demoMode) void clubApi.ticketInstructions(token).then((value) => { if (alive) setInstructions(value.instructions); }).catch(() => {});
    return () => { alive = false; };
  }, [token, demoMode]);
  const existing = match ? activeTicket(data?.tickets || [], match.id, now) : undefined;
  const order = success ? data?.tickets.find((ticket) => ticket.id === success.id) || success : existing;
  const stage = order ? 'order' : uncertain ? 'recover' : quote ? 'review' : 'selection';
  useEffect(() => { onStageChange?.(); }, [onStageChange, stage]);
  const sector = match?.sectors.find((item) => item.id === selected);
  const state = match ? matchSaleState(match, now) : null;
  const canReview = !!match && canReviewTicket(match, selection, now);
  const remaining = Math.max(0, deadline - monotonic);
  const quoteLive = Boolean(quote && remaining > 0 && quoteUpdate !== 'updating' && quoteUpdate !== 'failed');
  const estimateDiscount = member?.membership?.status === 'ACTIVE' && Date.parse(member.membership.validUntil) > now ? member.membership.plan.discountPercent : 0;
  const estimate = sector ? Math.round(sector.priceCents * (100 - estimateDiscount) / 100) * quantity : 0;
  const matchId = match?.id;
  const review = useCallback(async (automatic = false) => {
    if (lock.current || !matchId || !selected || !token || demoMode || (!automatic && !canReview)) return;
    lock.current = true; setBusy(true); setError('');
    if (automatic) setQuoteUpdate('updating');
    try {
      const started = performance.now();
      const value = await clubApi.quoteTicket(token, matchId, selected, quantity);
      const duration = Date.parse(value.expiresAt) - Date.parse(value.serverTime) - 1500;
      const deadline = started + duration;
      if (!Number.isFinite(deadline) || deadline - performance.now() < 1000) {
        throw new Error('O prazo de confirmação encerrou. Confira a disponibilidade.');
      }
      const priceChanged = quote && value.totalCents !== quote.totalCents;
      setQuote(value);
      setQuoteTiming({ deadline, duration });
      setQuoteUpdate(priceChanged ? 'changed' : automatic ? 'updated' : 'initial');
    } catch (err) {
      if (automatic) setQuoteUpdate('failed');
      setError(messageOf(err));
      await refresh({ silent: true });
    }
    finally { lock.current = false; setBusy(false); }
  }, [canReview, demoMode, matchId, quantity, quote, refresh, selected, token]);

  useEffect(() => {
    if (!visible || !quote || order || busy || uncertain || quoteUpdate === 'failed') return;
    const updateIfExpired = () => {
      if (performance.now() >= deadline && (!AppState.currentState || AppState.currentState === 'active')) void review(true);
    };
    const timer = setTimeout(updateIfExpired, Math.max(0, Math.ceil(deadline - performance.now())));
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') updateIfExpired(); });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [visible, quote, order, busy, uncertain, quoteUpdate, deadline, review]);
  async function recover() {
    const tickets = await clubApi.tickets(token!);
    const found = match ? activeTicket(tickets, match.id, Date.parse(tickets[0]?.serverTime || '') || now) : undefined;
    if (found) { setSuccess(found); setUncertain(false); setError(''); await refresh(); return true; }
    return false;
  }
  async function consult() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { if (!await recover()) setError('Nenhum pedido confirmado foi encontrado ainda. Consulte novamente ou abra Meus ingressos antes de tentar outra compra.'); }
    catch (err) { setError(messageOf(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function submit() {
    if (lock.current || !quote || !quoteLive || performance.now() >= deadline || uncertain) return;
    lock.current = true; setBusy(true); setError('');
    try {
      try { await cpf.save(); } catch (err) { setError(messageOf(err)); return; }
      if (performance.now() >= deadline) return;
      setSuccess(await requestTicket(quote.sector.id, quote.quantity, quote.match.id, quote.totalCents));
    }
    catch (err) {
      if (err instanceof ApiError && err.code === 'TICKET_PRICE_CHANGED') {
        setQuoteTiming((current) => ({ ...current, deadline: 0 }));
        return;
      }
      const definitive = err instanceof ApiError && err.status >= 400 && err.status < 500;
      const needsLookup = !definitive || (err instanceof ApiError && err.code === 'TICKET_EXISTS');
      if (needsLookup) {
        setUncertain(true);
        try { if (await recover()) return; } catch { /* Keep an unknown result blocked until the account is checked. */ }
      }
      setQuote(null); setError(needsLookup ? 'Não conseguimos confirmar a resposta da compra. Consulte seus pedidos antes de tentar novamente.' : messageOf(err));
      await refresh();
    } finally { lock.current = false; setBusy(false); }
  }
  function myTickets() { onClose(); onMyTickets?.(); }
  function changeSelection(next: TicketSelectionValue) { setSelection(next); setError(''); }
  const title = order ? 'Seu pedido' : quote ? 'Revise sua compra' : 'Seu lugar na torcida';
  const content = match ? <>
      {embedded && <Text heading accessibilityRole="header" style={{ color: colors.primary, fontSize: 16, fontWeight: '800' }}>{title}</Text>}
      <Text heading style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{match.homeTeam} × {match.awayTeam}</Text>
      <Text style={{ color: colors.muted }}>{matchDate(match.startsAt)} · horário de Patos</Text>
      <View style={{ flexDirection: 'row', gap: 7 }}><MapPin size={18} color={colors.muted} /><Text style={{ color: colors.muted, flex: 1 }}>{match.stadium}</Text></View>
      {order ? <>
        <CheckCircle size={32} color={colors.primary} />
        <Text accessibilityRole="alert" style={{ color: ticketStatus(order, now) === 'ISSUED' ? colors.primary : colors.gold, fontWeight: '700' }}>{ticketStatusLabels[ticketStatus(order, now)]}</Text>
        <Text style={{ color: colors.text }}>{order.quantity} ingresso(s) · {order.sector.name} · {money(order.priceCents)}</Text>
        <Text selectable style={{ color: colors.muted, fontSize: 12 }}>Número do pedido: {order.id}</Text>
        {ticketStatus(order, now) === 'ISSUED' && <TicketGateAccess ticketId={order.id} match={order.match} now={now} onUsed={() => void refresh({ silent: true })} />}
        {ticketStatus(order, now) === 'PENDING' && <PixCheckout ticketId={order.id} reservation={{ expiresAt: order.expiresAt, serverTime: order.serverTime, instructions: quote?.paymentInstructions || instructions }} onChanged={refresh} />}
        <Button secondary={ticketStatus(order, now) === 'PENDING'} label="Ver meus ingressos" onPress={myTickets} />
      </> : uncertain ? <Panel style={{ gap: 12, borderColor: colors.gold }}>
        <Text style={{ color: colors.gold, fontWeight: '700' }}>Conferir resposta da compra</Text><Text style={{ color: colors.muted }}>A conexão falhou e o pedido pode ter sido registrado. A consulta não cria outra reserva.</Text><Button label="Consultar meus pedidos no servidor" loading={busy} onPress={() => void consult()} /><Button secondary label="Abrir meus ingressos" disabled={busy} onPress={myTickets} />
      </Panel> : quote ? <>
        <TicketReviewTable quote={quote} holder={member?.name || 'Titular da conta'} />
        <Text style={{ color: colors.muted, fontSize: 14 }}>{quote.totalCents === 0 ? 'Ingresso gratuito. A confirmação emite o ingresso na sua conta.' : quote.paymentInstructions}</Text>
        {cpf.field}
        <QuoteNotice remaining={remaining} duration={duration} live={quoteLive} update={quoteUpdate} />
        <Button label={quote.totalCents === 0 ? 'Confirmar emissão gratuita' : `Confirmar reserva · ${money(quote.totalCents)}`} loading={busy && quoteUpdate !== 'updating'} disabled={!quoteLive} onPress={() => void submit()} />
        <TextAction icon={SlidersHorizontal} label="Alterar setor ou quantidade" disabled={busy} onPress={() => { setQuote(null); setError(''); }} />
      </> : <>
        <TicketSelection match={match} now={now} value={selection} busy={busy} onChange={changeSelection} />
        <Text style={{ color: colors.muted, fontSize: 12 }}>Até 4 pessoas no mesmo pedido. Apenas uma compra ou reserva ativa por conta e partida. O titular deve apresentar o ingresso para o grupo.</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: colors.muted }}>Total estimado</Text><Text heading style={{ color: colors.text, fontWeight: '800', fontSize: 22, lineHeight: 30 }}>{money(estimate)}</Text></View>
        <Button label="Revisar compra" loading={busy} disabled={!canReview || demoMode} onPress={() => void review()} />
        {!state?.canBuy && <Button secondary label="Atualizar disponibilidade" loading={busy} onPress={() => void refresh()} />}
        {demoMode && <Text style={{ color: colors.gold, fontSize: 14 }}>Demonstração. Conecte à API para comprar ingressos reais.</Text>}
      </>}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
      {!order && <View style={{ flexDirection: 'row', gap: 8 }}><ShieldCheck size={18} color={colors.primary} /><Text style={{ color: colors.muted, flex: 1, fontSize: 12 }}>Preço, desconto e vagas são conferidos pelo clube. Reservar não confirma um pagamento.</Text></View>}
    </> : <Text style={{ color: colors.muted }}>Nenhum jogo disponível para compra.</Text>;
  return embedded ? <View style={{ gap: 14 }}>{content}</View>
    : <Sheet visible={visible} title={title} closeDisabled={busy} onClose={onClose}>{content}</Sheet>;
}

function TicketReviewTable({ quote, holder }: { quote: TicketQuote; holder: string }) {
  const { colors } = useTheme();
  const payment = quote.totalCents === 0 ? 'Isento' : quote.paymentMethod === 'PIX' ? 'Pix' : 'Pagamento orientado pelo clube';
  const rows = [
    ['Titular', holder], ['Setor', quote.sector.name], ['Quantidade', String(quote.quantity)],
    ['Preço unitário', money(quote.sector.priceCents)], ['Subtotal', money(quote.subtotalCents)],
    ['Desconto', quote.discountCents > 0 ? `${quote.discountPercent}% · − ${money(quote.discountCents)}` : money(0)],
    ['Forma de pagamento', payment], ['Total', money(quote.totalCents)],
  ];
  return <Panel style={{ gap: 0 }}>
    {rows.map(([label, value], index) => <View key={label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12,
      paddingVertical: 9, borderTopWidth: index ? 1 : 0, borderColor: colors.border }}>
      <Text style={{ flex: 1, color: colors.muted }}>{label}</Text>
      <Text style={{ flex: 1, textAlign: 'right', color: label === 'Total' ? colors.primary : colors.text, fontWeight: label === 'Total' ? '800' : '600' }}>{value}</Text>
    </View>)}
  </Panel>;
}

function QuoteNotice({ remaining, duration, live, update }: { remaining: number; duration: number; live: boolean; update: QuoteUpdate }) {
  const { colors } = useTheme();
  const seconds = live ? Math.ceil(remaining / 1000) : 0;
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const progress = live ? Math.min(1, remaining / duration) : 0;
  const title = live ? 'Tempo para confirmar' : update === 'failed' ? 'Revisão indisponível' : 'Prazo encerrado';
  const detail = live
    ? update === 'changed' ? 'O valor mudou. Confira o novo total.' : update === 'updated' ? 'Valores e vagas atualizados.' : 'As vagas são reservadas na confirmação.'
    : update === 'failed' ? 'Altere o setor ou a quantidade para revisar de novo.' : 'Atualizando valores e vagas…';

  return <View style={{ gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: `${colors.gold}55`, backgroundColor: `${colors.gold}14` }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
      <View style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: `${colors.gold}20` }}>
        <TriangleAlert size={20} color={colors.gold} />
      </View>
      <View style={{ flex: 1, minWidth: 124 }} accessibilityLiveRegion="polite">
        <Text style={{ color: colors.gold, fontSize: 14, lineHeight: 20, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: colors.text, fontSize: 12, lineHeight: 18 }}>{detail}</Text>
      </View>
      {update === 'updating' ? <ActivityIndicator color={colors.gold} /> : <Text heading accessibilityLabel={`${seconds} segundos restantes`} style={{ color: colors.gold, fontSize: 23, lineHeight: 30, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{time}</Text>}
    </View>
    <View importantForAccessibility="no" style={{ height: 4, borderRadius: 2, backgroundColor: `${colors.gold}30`, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${progress * 100}%`, backgroundColor: colors.gold, borderRadius: 2 }} />
    </View>
  </View>;
}

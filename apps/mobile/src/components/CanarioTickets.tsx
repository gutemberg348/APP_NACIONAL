import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { CalendarDays, MapPin, Shield } from 'lucide-react-native';
import type { Match } from '@nacional/shared/types';
import { clubCrests, type ClubId } from '../config/club';
import { useServerClock } from '../hooks/useServerClock';
import { useSession } from '../providers/SessionProvider';
import { clubApi } from '../services/club';
import type { FanCheckout, FanMatchCard } from '../services/patinho';
import { useTheme } from '../theme/ThemeProvider';
import { matchDate, money } from '../utils/format';
import { matchSaleState } from '../utils/ticket-state';
import { canReviewTicket, defaultTicketSelection, sectorAvailability, TicketSelection, type TicketSelectionValue } from './TicketSelection';
import { TicketSheet } from './TicketSheet';
import { Text } from './Typography';
import { Button, Panel } from './ui';

export type CanarioTicketView = { type: 'details'; id: string; quantity?: number } | FanCheckout;

const testMarker = /^\[(?:teste|demo)\b[^\]]*\]\s*/i;
const visibleTeamName = (name: string) => name.replace(testMarker, '').trim() || name;

function knownCrest(name: string): ClubId | undefined {
  const normalized = visibleTeamName(name).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (/^(?:nacional(?: de patos| pb| atletico clube)?|naca)$/.test(normalized) || /\bnacional\b.*\bpatos\b/.test(normalized)) return 'nacional';
  if (/^(?:esporte(?: clube de patos| de patos| pb| patos)?|patinho terror do sertao)$/.test(normalized)) return 'esporte';
}

function MatchTeam({ name, side, crest }: { name: string; side: 'Mandante' | 'Visitante'; crest?: ClubId }) {
  const { colors } = useTheme();
  return <View style={styles.team} accessible accessibilityLabel={`${side}: ${name}`}>
    <View style={[styles.emblem, { backgroundColor: colors.soft, borderColor: colors.border }]}>
      {crest ? <Image source={clubCrests[crest]} accessible={false} resizeMode="contain" style={styles.crest} />
        : <Shield size={23} color={colors.muted} strokeWidth={1.6} accessible={false} />}
    </View>
    <Text heading style={{ color: colors.text, textAlign: 'center', fontSize: 13, lineHeight: 17, fontWeight: '800' }}>{name}</Text>
  </View>;
}

export function CanarioMatchCard({ card, now, expanded = false, onDetails, onBuy }: {
  card: FanMatchCard; now: number; expanded?: boolean; onDetails?: () => void; onBuy?: () => void;
}) {
  const { colors } = useTheme();
  const { match } = card;
  const state = matchSaleState(match, now);
  const homeCrest = knownCrest(match.homeTeam);
  const awayCrest = knownCrest(match.awayTeam);
  const nationalSide = homeCrest === 'nacional' || awayCrest === 'nacional' ? null : match.isHome === false ? 'away' : 'home';
  const testMatch = /^demo-/i.test(match.id) || [match.homeTeam, match.awayTeam, match.competition, match.stadium].some(value => /\bteste\b/i.test(value));
  const showBuy = state.canBuy && onBuy;
  return <Panel style={[styles.card, { borderColor: colors.brandBorder }]}>
    <View style={styles.cardHeader}>
      <Text style={{ flex: 1, color: colors.muted, fontSize: 12, fontWeight: '700' }}>{match.competition}</Text>
      {testMatch && <Text style={[styles.tag, { color: colors.gold, backgroundColor: colors.soft }]}>Jogo de teste</Text>}
    </View>
    <View style={styles.teams}>
      <MatchTeam name={visibleTeamName(match.homeTeam)} side="Mandante" crest={homeCrest || (nationalSide === 'home' ? 'nacional' : undefined)} />
      <Text accessible={false} style={[styles.versus, { color: colors.muted }]}>×</Text>
      <MatchTeam name={visibleTeamName(match.awayTeam)} side="Visitante" crest={awayCrest || (nationalSide === 'away' ? 'nacional' : undefined)} />
    </View>
    <View style={styles.metadata}><CalendarDays size={15} color={colors.primary} /><Text style={[styles.detailText, { color: colors.text }]}>{matchDate(match.startsAt)} · horário de Patos</Text></View>
    <View style={styles.metadata}><MapPin size={15} color={colors.primary} /><Text style={[styles.detailText, { color: colors.text }]}>{match.stadium}</Text></View>
    <Text style={[styles.tag, { alignSelf: 'flex-start', color: state.canBuy ? colors.primary : colors.text, backgroundColor: state.canBuy ? colors.primarySoft : colors.soft }]}>{state.label}</Text>
    {state.code === 'SCHEDULED' && !!match.salesOpenAt && <Text style={{ color: colors.muted }}>Abertura em {matchDate(match.salesOpenAt)}</Text>}
    {expanded && match.sectors.map(sector => <View key={sector.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 }}>
      <View style={{ flex: 1, gap: 2 }}><Text style={{ color: colors.text, fontWeight: '700' }}>{sector.name}</Text><Text style={{ color: colors.muted, fontSize: 12 }}>{sectorAvailability(sector)}</Text></View>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{sector.priceCents === 0 ? 'Gratuito' : money(sector.priceCents)}</Text>
    </View>)}
    {expanded && !!match.sectors.length && <Text style={{ color: colors.muted, fontSize: 12 }}>Preço por ingresso antes do desconto. Vagas consultadas no clube.</Text>}
    {(onDetails || showBuy) && <View style={styles.actions}>
      {onDetails && <View style={styles.action}><Button label="Ver jogo" secondary onPress={onDetails} /></View>}
      {showBuy && <View style={styles.action}><Button label="Comprar" onPress={onBuy} /></View>}
    </View>}
  </Panel>;
}

export function CanarioTickets({ view, onBuy, onBack, onLogin, onMyTickets, onBusyChange, onStageChange, busy }: {
  view: CanarioTicketView; onBuy: (request: FanCheckout) => void; onBack: () => void; onLogin: (request: FanCheckout) => void;
  onMyTickets: () => void; onBusyChange: (busy: boolean) => void; onStageChange: () => void; busy: boolean;
}) {
  const { colors } = useTheme();
  const { member } = useSession();
  const [match, setMatch] = useState<Match | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const { now } = useServerClock(match?.serverTime);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void clubApi.matches().then(matches => {
      if (!active) return;
      const exact = matches.find(item => item.id === view.id);
      setMatch(exact || null);
      if (!exact) setError('Esta partida não está disponível no catálogo publicado.');
    }).catch(() => {
      if (active) setError('Não foi possível atualizar a disponibilidade desta partida.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view.id, attempt]);

  const buy = () => onBuy({ type: 'checkout', id: view.id, quantity: view.quantity ?? 1 });
  return <View style={{ gap: 14 }}>
    <Button secondary label="Voltar à conversa" disabled={busy} onPress={onBack} />
    {loading && <ActivityIndicator accessibilityLabel="Consultando partida" color={colors.primary} />}
    {!loading && !!error && <>
      <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>
      <Button secondary label="Atualizar partida" onPress={() => setAttempt(value => value + 1)} />
    </>}
    {!loading && !error && match && (view.type === 'details'
      ? <CanarioMatchCard card={{ match }} now={now} expanded onBuy={buy} />
      : member
        ? <TicketSheet visible embedded selectedMatch={match} initialSelection={view} onClose={onBack} onMyTickets={onMyTickets}
          onBusyChange={onBusyChange} onStageChange={onStageChange} />
        : <GuestTicketCheckout match={match} request={view} onLogin={onLogin} />)}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 12, borderRadius: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teams: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 8 },
  team: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  emblem: { width: 40, height: 40, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  crest: { width: 29, height: 29 },
  versus: { paddingTop: 9, fontSize: 20, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  metadata: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  detailText: { flex: 1, fontSize: 12, lineHeight: 16 },
  tag: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  action: { flex: 1, minWidth: 0 },
});

function GuestTicketCheckout({ match, request, onLogin }: { match: Match; request: FanCheckout; onLogin: (request: FanCheckout) => void }) {
  const { colors } = useTheme();
  const { now } = useServerClock(match.serverTime);
  const [selection, setSelection] = useState<TicketSelectionValue>(() => defaultTicketSelection(match, request.quantity, request.sectorId));
  return <>
    <Text heading style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{match.homeTeam} × {match.awayTeam}</Text>
    <Text style={{ color: colors.muted }}>{matchDate(match.startsAt)} · {match.stadium}</Text>
    <TicketSelection match={match} now={now} value={selection} onChange={setSelection} />
    <Button label="Entrar para continuar" disabled={!canReviewTicket(match, selection, now)}
      onPress={() => onLogin({ ...request, ...selection })} />
  </>;
}

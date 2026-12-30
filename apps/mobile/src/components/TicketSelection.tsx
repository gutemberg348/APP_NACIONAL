import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Match, Sector } from '@nacional/shared/types';
import { useTheme } from '../theme/ThemeProvider';
import { matchDate, money } from '../utils/format';
import { availablePlaces, matchSaleState } from '../utils/ticket-state';
import { Text } from './Typography';

export type TicketSelectionValue = { sectorId: string; quantity: number };

export function sectorAvailability(sector: Sector) {
  const places = availablePlaces(sector);
  if (sector.salesEnabled === false) return 'Setor pausado';
  if (places === null) return 'Disponibilidade não confirmada';
  if (!places) return 'Esgotado';
  return places === 1 ? '1 vaga disponível' : `${places} vagas disponíveis`;
}

export function defaultTicketSelection(match: Match | undefined, quantity: number, sectorId?: string): TicketSelectionValue {
  const enabled = match?.sectors.filter(sector => sector.salesEnabled !== false) || [];
  const fit = enabled.find(sector => (availablePlaces(sector) ?? 0) >= quantity);
  return { quantity, sectorId: sectorId ?? fit?.id ?? '' };
}

export function canReviewTicket(match: Match, selection: TicketSelectionValue, now: number) {
  const sector = match.sectors.find(item => item.id === selection.sectorId);
  return !!sector && sector.salesEnabled !== false && (availablePlaces(sector) ?? 0) >= selection.quantity && matchSaleState(match, now).canBuy;
}

export function TicketSelection({ match, now, value, busy = false, onChange }: {
  match: Match; now: number; value: TicketSelectionValue; busy?: boolean; onChange: (value: TicketSelectionValue) => void;
}) {
  const { colors } = useTheme();
  const state = matchSaleState(match, now);
  const selected = match.sectors.find(sector => sector.id === value.sectorId);
  const places = selected && selected.salesEnabled !== false ? availablePlaces(selected) : null;
  return <>
    <Text style={{ color: state.canBuy ? colors.primary : colors.gold, fontWeight: '700' }}>{state.label}</Text>
    {state.code === 'SCHEDULED' && match.salesOpenAt && <Text style={{ color: colors.muted }}>Abertura em {matchDate(match.salesOpenAt)}</Text>}
    <Text heading style={{ color: colors.text, fontWeight: '700' }}>Setor</Text>
    {match.sectors.map(sector => {
      const disabled = busy || !state.canBuy || sector.salesEnabled === false || !availablePlaces(sector);
      const checked = sector.id === value.sectorId;
      return <Pressable key={sector.id} disabled={disabled} accessibilityRole="radio" aria-checked={checked} aria-disabled={disabled}
        accessibilityLabel={`${sector.name}, ${sectorAvailability(sector)}, ${money(sector.priceCents)}`}
        onPress={() => onChange({ ...value, sectorId: sector.id })}
        style={[styles.option, { backgroundColor: checked ? colors.primarySoft : colors.soft, borderColor: checked ? colors.primary : colors.border, opacity: disabled ? 0.62 : 1 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{sector.name}</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{sectorAvailability(sector)}</Text>
        </View>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{sector.priceCents === 0 ? 'Gratuito' : money(sector.priceCents)}</Text>
      </Pressable>;
    })}
    <Text heading style={{ color: colors.text, fontWeight: '700' }}>Quantidade</Text>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {[1, 2, 3, 4].map(quantity => {
        const checked = value.quantity === quantity;
        const disabled = busy || !state.canBuy || (!!selected && quantity > (places ?? 0));
        return <Pressable key={quantity} disabled={disabled} accessibilityRole="radio" aria-checked={checked} aria-disabled={disabled}
          accessibilityLabel={`${quantity} ingresso${quantity === 1 ? '' : 's'}`} onPress={() => onChange({ ...value, quantity })}
          style={[styles.quantity, { borderColor: checked ? colors.primary : colors.border, backgroundColor: checked ? colors.primarySoft : colors.soft, opacity: disabled ? 0.45 : 1 }]}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{quantity}</Text>
        </Pressable>;
      })}
    </View>
    {state.canBuy && selected && value.quantity > (places ?? 0) && <Text style={{ color: colors.gold }}>Escolha outro setor ou reduza a quantidade para continuar.</Text>}
  </>;
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderWidth: 1, borderRadius: 14 },
  quantity: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1 },
});

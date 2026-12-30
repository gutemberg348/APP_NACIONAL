import { request } from './api';
import type { Match } from '@nacional/shared/types';

export type PatinhoMessage = { role: 'user' | 'assistant'; content: string; shownMatchIds?: string[] };
export type PatinhoAction = 'news' | 'product' | 'report' | 'ticket';
export type FanCheckout = { type: 'checkout'; id: string; quantity: number; sectorId?: string };
export type FanDestination =
  | { type: 'tickets' | 'orders' | 'membership' | 'shop' | 'wallet' | 'news' }
  | { type: 'match' | 'product'; id: string }
  | FanCheckout;
export type FanButton = Exclude<FanDestination, FanCheckout> & { label: string };
export type FanMatchCard = { match: Match; quantity?: number; purchaseRequested?: boolean };
const pendingKey = 'sociocanario.assistant.destination';
const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);

export function pendingFanDestination(value?: FanDestination | null): FanDestination | null {
  try {
    if (value !== undefined) {
      if (value) window.sessionStorage.setItem(pendingKey, JSON.stringify({ destination: value, until: Date.now() + 20 * 60_000 }));
      else window.sessionStorage.removeItem(pendingKey);
      return value;
    }
    const entry = JSON.parse(window.sessionStorage.getItem(pendingKey) || 'null');
    const destination = entry?.destination;
    if (!destination || !Number.isFinite(entry.until) || entry.until <= Date.now()) return null;
    switch (destination.type) {
      case 'tickets': case 'orders': case 'membership': case 'shop': case 'wallet': case 'news':
        return { type: destination.type };
      case 'match': case 'product':
        return validId(destination.id) ? { type: destination.type, id: destination.id } : null;
      case 'checkout':
        if (!validId(destination.id) || !Number.isInteger(destination.quantity) || destination.quantity < 1 || destination.quantity > 4) return null;
        if (destination.sectorId !== undefined && !validId(destination.sectorId)) return null;
        return { type: 'checkout', id: destination.id, quantity: destination.quantity, sectorId: destination.sectorId };
      default:
        return null;
    }
  } catch {
    return value ?? null;
  }
}
export type TicketReportPeriod = 'today' | 'week' | 'all';
export type PatinhoTicketReport = {
  range: TicketReportPeriod; onlineIssued: number; onlineUsed: number; counterIssued: number; counterUsed: number;
  onlineGrossCents: number; onlineRefundedCents: number; counterPaidCents: number;
};
type PatinhoReply = { message: string; action?: PatinhoAction | null; buttons?: FanButton[]; quickReplies?: string[]; matchCards?: FanMatchCard[] };

export const patinhoApi = {
  status: () => request<{ enabled: boolean }>('/assistant'),
  chat: (message: string, history: PatinhoMessage[], adminToken?: string) => request<PatinhoReply>(
    adminToken ? '/admin/assistant' : '/assistant',
    { method: 'POST', token: adminToken, body: { message, history }, timeoutMs: 32000 },
  ),
  article: (token: string, body: { title: string; subject: string; revision?: string }) =>
    request<{ summary: string; body: string }>('/admin/assistant/article', { method: 'POST', token, body, timeoutMs: 32000 }),
  async cover(token: string, body: { title: string; subject: string; style?: string }) {
    const { id } = await request<{ id: string }>('/admin/assistant/cover', { method: 'POST', token, body });
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      const image = await request<{ state: 'pending' | 'ready' | 'failed'; url?: string }>(`/admin/assistant/cover?id=${encodeURIComponent(id)}`, { token });
      if (image.state === 'ready' && image.url) return { url: image.url };
      if (image.state === 'failed') throw new Error('Não foi possível gerar a capa. Tente novamente ou envie uma foto.');
    }
    throw new Error('A capa está demorando. Tente gerar novamente ou envie uma foto.');
  },
  report: (token: string, period: TicketReportPeriod) => request<PatinhoTicketReport>(`/admin/assistant/ticket-report?period=${period}`, { token }),
};

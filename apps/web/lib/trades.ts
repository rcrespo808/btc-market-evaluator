import type { TradeDirection, TradeEntryType, TradeEvaluation, TradeIntentStatus, TradeLifecycleState, TradeMarketType, TradeTimeframe } from '@bme/shared-types';
import { api } from './api';

export type TradeIntentRow = {
  id: string;
  userId: string;
  instrument: string;
  marketType: TradeMarketType;
  direction: TradeDirection;
  status: TradeIntentStatus;
  lifecycleState: TradeLifecycleState;
  entryType: TradeEntryType | null;
  entryPrice: string | null;
  entryMin: string | null;
  entryMax: string | null;
  stopPrice: string | null;
  targets: string[];
  timeframe: TradeTimeframe | null;
  leverage: string | null;
  positionNotional: string | null;
  collateral: string | null;
  liquidationPrice: string | null;
  marginMode: 'isolated' | 'cross' | null;
  actualEntryPrice: string | null;
  openedAt: string | null;
  closedAt: string | null;
  thesis: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TradeDraft = {
  instrument: 'BTCUSDT';
  marketType: TradeMarketType;
  direction: TradeDirection;
  status: TradeIntentStatus;
  entryType: TradeEntryType;
  entryPrice?: string;
  entryMin?: string;
  entryMax?: string;
  stopPrice: string;
  targets: string[];
  timeframe: TradeTimeframe;
  leverage?: number;
  positionNotional?: string;
  collateral?: string;
  liquidationPrice?: string;
  marginMode?: 'isolated' | 'cross';
  actualEntryPrice?: string;
  openedAt?: string;
  thesis?: string;
  expiresAt?: string;
};

export const CLOSED_LIFECYCLE_STATES: TradeLifecycleState[] = ['closed', 'invalidated', 'expired'];
export const ACTIVE_LIFECYCLE_STATES: TradeLifecycleState[] = [
  'activation_met',
  'entered',
  'strengthening',
  'stable',
  'weakening',
  'at_risk',
  'partially_realized',
];
export const WATCHING_LIFECYCLE_STATES: TradeLifecycleState[] = ['draft', 'watching'];

export function tradeBucket(state: TradeLifecycleState): 'active' | 'watching' | 'closed' {
  if (CLOSED_LIFECYCLE_STATES.includes(state)) return 'closed';
  if (ACTIVE_LIFECYCLE_STATES.includes(state)) return 'active';
  return 'watching';
}

export async function listTrades(): Promise<TradeIntentRow[]> {
  const response = await api.get<{ items: TradeIntentRow[] }>('/api/v1/trades?limit=100');
  return response.data.items;
}

export async function getTrade(id: string): Promise<TradeIntentRow> {
  const response = await api.get<TradeIntentRow>(`/api/v1/trades/${id}`);
  return response.data;
}

export async function getCurrentEvaluation(id: string): Promise<TradeEvaluation | null> {
  const response = await api.get<TradeEvaluation | null>(`/api/v1/trades/${id}/evaluation/current`);
  return response.data;
}

export async function listEvaluations(id: string): Promise<TradeEvaluation[]> {
  const response = await api.get<{ items: TradeEvaluation[] }>(`/api/v1/trades/${id}/evaluations?limit=100`);
  return response.data.items;
}

export async function createTrade(draft: TradeDraft): Promise<TradeIntentRow> {
  const response = await api.post<TradeIntentRow>('/api/v1/trades', draft);
  return response.data;
}

export async function evaluateTradeNow(id: string): Promise<{
  evaluation: TradeEvaluation;
  lifecycleState: TradeLifecycleState;
  lifecycleTransitionReasons: string[];
}> {
  const response = await api.post<{
    evaluation: TradeEvaluation;
    lifecycleState: TradeLifecycleState;
    lifecycleTransitionReasons: string[];
  }>(`/api/v1/trades/${id}/evaluate`);
  return response.data;
}

export async function closeTrade(id: string): Promise<TradeIntentRow> {
  const response = await api.post<TradeIntentRow>(`/api/v1/trades/${id}/close`);
  return response.data;
}

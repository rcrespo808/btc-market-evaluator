import { api } from './api';

export type ProposalHistoryRow = {
  id: string;
  direction: 'long' | 'short' | 'none';
  status: string;
  setupType: string;
  entryMin: string | null;
  entryMax: string | null;
  invalidationPrice: string | null;
  target1: string | null;
  target2: string | null;
  target3: string | null;
  expectedRewardRisk: string | null;
  confidenceScore: number;
  confidenceBand: string;
  abstentionReason: string | null;
  createdAt: string;
};

export async function loadProposalHistory(limit = 50): Promise<ProposalHistoryRow[]> {
  const response = await api.get<{ items: ProposalHistoryRow[] }>(`/api/v1/proposals/history?limit=${limit}`);
  return response.data.items;
}

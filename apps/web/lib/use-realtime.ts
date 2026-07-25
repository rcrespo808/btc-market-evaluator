'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CollectorHealthSnapshot,
  DataQualitySnapshot,
  MarketStateEvaluationSnapshot,
  PositionProposalSnapshot,
  RealtimeMessage,
  TickerSnapshot,
  TradeEvaluation,
  TradeNotification,
} from '@bme/shared-types';
import { RealtimeClient, type ConnectionStatus } from './realtime';

export interface RealtimeState {
  status: ConnectionStatus;
  ticker: TickerSnapshot | null;
  marketState: MarketStateEvaluationSnapshot | null;
  proposal: PositionProposalSnapshot | null;
  dataQuality: DataQualitySnapshot | null;
  collectorHealth: CollectorHealthSnapshot[];
  lastHeartbeatAt: string | null;
  latestTradeEvaluation: TradeEvaluation | null;
  latestNotification: TradeNotification | null;
  lastMessageAt: string | null;
}

const initialState: RealtimeState = {
  status: 'connecting',
  ticker: null,
  marketState: null,
  proposal: null,
  dataQuality: null,
  collectorHealth: [],
  lastHeartbeatAt: null,
  latestTradeEvaluation: null,
  latestNotification: null,
  lastMessageAt: null,
};

/** Subscribes to the realtime WebSocket feed for the lifetime of the component. */
export function useRealtime(): RealtimeState & { resync: () => void } {
  const [state, setState] = useState<RealtimeState>(initialState);
  const clientRef = useRef<RealtimeClient | null>(null);

  useEffect(() => {
    const client = new RealtimeClient();
    clientRef.current = client;

    const unsubscribeStatus = client.onStatus((status) => {
      setState((prev) => ({ ...prev, status }));
    });

    const unsubscribeMessage = client.onMessage((message: RealtimeMessage) => {
      setState((prev) => {
        const next = { ...prev, lastMessageAt: message.timestamp };
        switch (message.type) {
          case 'snapshot':
            return {
              ...next,
              ticker: message.payload.ticker ?? prev.ticker,
              marketState: message.payload.marketState ?? prev.marketState,
              proposal: message.payload.proposal ?? prev.proposal,
              dataQuality: message.payload.dataQuality ?? prev.dataQuality,
              collectorHealth: message.payload.collectorHealth ?? prev.collectorHealth,
            };
          case 'ticker.updated':
            return { ...next, ticker: message.payload };
          case 'market_state.updated':
            return { ...next, marketState: message.payload };
          case 'proposal.updated':
            return { ...next, proposal: message.payload };
          case 'data_quality.updated':
            return { ...next, dataQuality: message.payload };
          case 'collector_health.updated':
            return {
              ...next,
              collectorHealth: [
                ...prev.collectorHealth.filter(
                  (row) => !(row.connector === message.payload.connector && row.stream === message.payload.stream),
                ),
                message.payload,
              ],
            };
          case 'trade_evaluation.updated':
            return { ...next, latestTradeEvaluation: message.payload };
          case 'trade_alert.created':
            return { ...next, latestNotification: message.payload };
          case 'heartbeat':
            return { ...next, lastHeartbeatAt: message.timestamp };
          default:
            return next;
        }
      });
    });

    void client.connect();

    return () => {
      unsubscribeStatus();
      unsubscribeMessage();
      client.close();
    };
  }, []);

  const resync = useCallback(() => {
    clientRef.current?.resync();
  }, []);

  return {
    ...state,
    resync,
  };
}

'use client';

import type { RealtimeMessage } from '@bme/shared-types';
import { authHeaders } from './api';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export type RealtimeListener = (message: RealtimeMessage) => void;
export type StatusListener = (status: ConnectionStatus) => void;

const HEARTBEAT_TIMEOUT_MS = 40_000;
const MAX_BACKOFF_MS = 20_000;
const BASE_BACKOFF_MS = 1_000;

function wsBase(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}`;
  }
  return 'ws://localhost:3001';
}

/**
 * Manages a single WebSocket connection to `/api/v1/ws` with exponential backoff
 * reconnection, heartbeat-based liveness detection, and resync-on-reconnect.
 */
export class RealtimeClient {
  private socket: WebSocket | null = null;
  private attempt = 0;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedByUser = false;
  private status: ConnectionStatus = 'closed';
  private readonly messageListeners = new Set<RealtimeListener>();
  private readonly statusListeners = new Set<StatusListener>();
  private token: string | null = null;

  async connect(): Promise<void> {
    this.closedByUser = false;
    const headers = await authHeaders();
    this.token = headers.Authorization?.replace(/^Bearer\s+/i, '') ?? null;
    const demoUserId = headers['x-demo-user-id'] ?? null;
    this.open(demoUserId);
  }

  private open(demoUserId: string | null): void {
    if (this.closedByUser) return;
    this.setStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');

    const url = new URL(`${wsBase()}/api/v1/ws`);
    if (this.token) url.searchParams.set('token', this.token);
    else if (demoUserId) url.searchParams.set('demoUserId', demoUserId);

    const socket = new WebSocket(url.toString());
    this.socket = socket;

    socket.addEventListener('open', () => {
      this.attempt = 0;
      this.setStatus('open');
      this.armHeartbeatWatchdog();
    });

    socket.addEventListener('message', (event) => {
      this.armHeartbeatWatchdog();
      let parsed: RealtimeMessage | null = null;
      try {
        parsed = JSON.parse(event.data as string) as RealtimeMessage;
      } catch {
        return;
      }
      for (const listener of this.messageListeners) listener(parsed);
    });

    socket.addEventListener('close', () => {
      this.clearHeartbeatWatchdog();
      if (this.closedByUser) {
        this.setStatus('closed');
        return;
      }
      this.scheduleReconnect(demoUserId);
    });

    socket.addEventListener('error', () => {
      socket.close();
    });
  }

  private scheduleReconnect(demoUserId: string | null): void {
    this.setStatus('reconnecting');
    const delay = Math.min(BASE_BACKOFF_MS * 2 ** this.attempt, MAX_BACKOFF_MS);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => this.open(demoUserId), delay);
  }

  private armHeartbeatWatchdog(): void {
    this.clearHeartbeatWatchdog();
    this.heartbeatTimer = setTimeout(() => {
      this.socket?.close();
    }, HEARTBEAT_TIMEOUT_MS);
  }

  private clearHeartbeatWatchdog(): void {
    if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  /**
   * Asks the server to resend a full snapshot (e.g. after a suspected gap).
   * If the socket is not open, kicks an immediate reconnect so the next
   * connection delivers a fresh snapshot.
   */
  resync(): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'resync' }));
      return;
    }
    this.attempt = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.close();
      return;
    }
    void this.connect();
  }

  onMessage(listener: RealtimeListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.clearHeartbeatWatchdog();
    this.socket?.close();
    this.socket = null;
    this.setStatus('closed');
  }
}

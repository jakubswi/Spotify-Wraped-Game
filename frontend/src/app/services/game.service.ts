import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

export interface LobbyInfo {
  id: string;
  host_id: string;
  player_count: number;
  state: string;
  created_at: number;
}

export interface Song {
  id: string;
  uri: string;
  name: string;
  artist: string;
  img: string;
  owner_ids?: string[];
}

export interface GameState {
  state: 'LOBBY' | 'SUBMIT' | 'VOTING' | 'REVEAL' | 'END';
  round?: number;
  host: string;
  host_spotify_connected?: boolean;
  playlist_url?: string;
  playback_error?: string;
  current_song?: Song;
  players: string[];
  connected_players?: Record<string, boolean>;
  submitted_players: Record<string, boolean>;
  voted_players?: Record<string, boolean>;
  scores?: Record<string, number>;
  votes?: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class GameService implements OnDestroy {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manualDisconnect = false;
  private currentLobbyId = '';

  public gameState$ = new BehaviorSubject<GameState | null>(null);
  public username = '';

  private getWebSocketUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  public lobbyClosed$ = new Subject<string>();

  constructor(private http: HttpClient) {}

  getLobbies(): Observable<LobbyInfo[]> {
    return this.http.get<LobbyInfo[]>('/api/lobbies');
  }

  connect(lobbyId: string, username: string) {
    const cleanLobbyId = lobbyId.trim().toUpperCase();
    const cleanUsername = username.trim();

    if (!cleanLobbyId || !cleanUsername) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.manualDisconnect = true;
      this.ws.close();
      this.ws = null;
    }

    this.manualDisconnect = false;
    this.currentLobbyId = cleanLobbyId;
    this.username = cleanUsername;
    this.ws = new WebSocket(this.getWebSocketUrl());

    this.ws.onopen = () => {
      this.sendAction('JOIN_LOBBY', {
        lobby_id: cleanLobbyId,
        username: cleanUsername
      });
    };

    this.ws.onmessage = (event) => {
      try {
        const data: GameState & { type?: string; reason?: string } = JSON.parse(event.data);
        if (data.type === 'STATE_UPDATE') {
          const prev = this.gameState$.value;

          if (
            prev?.current_song &&
            data.current_song &&
            prev.round === data.round &&
            prev.current_song.uri === data.current_song.uri &&
            this.sameOwnerIds(prev.current_song.owner_ids, data.current_song.owner_ids)
          ) {
            data.current_song = prev.current_song;
          }

          this.gameState$.next(data);
        } else if (data.type === 'LOBBY_CLOSED') {
          const reason = data.reason ?? 'This lobby has been closed.';
          this.disconnect();
          this.lobbyClosed$.next(reason);
        }
      } catch (e) {
        console.error('Failed to parse WebSocket payload', e);
      }
    };

    this.ws.onclose = () => {
      this.ws = null;
      if (!this.manualDisconnect && this.currentLobbyId && this.username) {
        console.warn('WebSocket disconnected. Reconnecting in 2s...');
        this.reconnectTimer = setTimeout(() => {
          this.connect(this.currentLobbyId, this.username);
        }, 2000);
      }
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket encountered an error:', error);
    };
  }

  sendAction(action: string, payload: any = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action, ...payload }));
    } else {
      console.warn(`Dropped action [${action}]: WebSocket is not open.`);
    }
  }

  disconnect() {
    this.manualDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.gameState$.next(null);
  }
  
  private sameOwnerIds(a?: string[], b?: string[]): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((id, i) => id === right[i]);
  }

  ngOnDestroy() {
    this.disconnect();
  }
}

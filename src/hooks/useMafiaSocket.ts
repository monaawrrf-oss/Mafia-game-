import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSnapshot, RoomSettings, Vec3 } from '../game/types';

export function useMafiaSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const playerIdRef = useRef<string>(
    typeof window !== 'undefined'
      ? localStorage.getItem('mafia_player_id') || ''
      : '',
  );

  // Also keep smooth 1s client countdown sync between snapshots
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const connectWs = useCallback((isDisposed: () => boolean, scheduleReconnect: () => void) => {
    if (typeof window === 'undefined' || isDisposed()) return;
    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!isDisposed()) setConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'state:snapshot' && msg.snapshot) {
          const snap = msg.snapshot as GameSnapshot;
          if (snap.selfId) {
            playerIdRef.current = snap.selfId;
            localStorage.setItem('mafia_player_id', snap.selfId);
          }
          setSnapshot(snap);
        } else if (msg.type === 'player:moved') {
          setSnapshot((prev) => {
            if (!prev) return prev;
            const players = prev.players.map((p) =>
              p.id === msg.playerId
                ? { ...p, position: msg.position, yaw: msg.yaw }
                : p,
            );
            return { ...prev, players };
          });
        } else if (msg.type === 'error' && msg.message) {
          setErrorMsg(msg.message);
          window.setTimeout(() => setErrorMsg(null), 4000);
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (!isDisposed()) {
        setConnected(false);
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // Handled via onclose reconnect
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let timer = 0;
    const scheduleReconnect = () => {
      if (disposed || timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        connectWs(() => disposed, scheduleReconnect);
      }, 1500);
    };
    connectWs(() => disposed, scheduleReconnect);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connectWs]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const createRoom = useCallback(
    (playerName: string, settings?: Partial<RoomSettings>) => {
      send({
        type: 'room:create',
        playerName,
        playerId: playerIdRef.current || undefined,
        settings,
      });
    },
    [send],
  );

  const quickSolo = useCallback(
    (playerName: string, maxPlayers = 14) => {
      const attempt = () => {
        if (!send({ type: 'room:quick_solo', playerName, settings: { maxPlayers } })) {
          window.setTimeout(attempt, 120);
        }
      };
      attempt();
    },
    [send],
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string) => {
      send({
        type: 'room:join',
        roomCode,
        playerName,
        playerId: playerIdRef.current || undefined,
      });
    },
    [send],
  );

  const updateSettings = useCallback(
    (settings: Partial<RoomSettings>) => {
      send({ type: 'room:update_settings', settings });
    },
    [send],
  );

  const startMatch = useCallback(() => {
    send({ type: 'room:start' });
  }, [send]);

  const sendMove = useCallback(
    (position: Vec3, yaw: number) => {
      send({ type: 'player:move', position, yaw });
    },
    [send],
  );

  const submitNightAction = useCallback(
    (
      actionType:
        | 'mafia_kill'
        | 'mafia_silence'
        | 'doctor_protect'
        | 'detective_inspect'
        | 'sniper_shoot'
        | 'sniper_hold',
      targetId: string | null,
    ) => {
      send({ type: 'night:action', actionType, targetId });
    },
    [send],
  );

  const revealMayor = useCallback(() => {
    send({ type: 'day:mayor_reveal' });
  }, [send]);

  const submitVote = useCallback(
    (targetId: string | 'skip') => {
      send({ type: 'day:vote', targetId });
    },
    [send],
  );

  const skipDiscussion = useCallback(() => {
    send({ type: 'day:skip_discussion' });
  }, [send]);

  const finishDefense = useCallback(() => {
    send({ type: 'day:finish_defense' });
  }, [send]);

  const submitAvengerPick = useCallback(
    (targetId: string) => {
      send({ type: 'avenger:pick', targetId });
    },
    [send],
  );

  const sendChat = useCallback(
    (text: string) => {
      send({ type: 'chat:send', text });
    },
    [send],
  );

  const setMicMuted = useCallback(
    (muted: boolean) => {
      send({ type: 'mic:mute', muted });
    },
    [send],
  );

  const leaveToTitle = useCallback(() => {
    setSnapshot(null);
  }, []);

  const liveRemainingSec =
    snapshot && snapshot.phaseEndsAt > 0
      ? Math.max(0, Math.ceil((snapshot.phaseEndsAt - nowMs) / 1000))
      : 0;

  return {
    connected,
    snapshot: snapshot ? { ...snapshot, phaseRemainingSec: liveRemainingSec } : null,
    errorMsg,
    clearError: () => setErrorMsg(null),
    createRoom,
    quickSolo,
    joinRoom,
    updateSettings,
    startMatch,
    sendMove,
    submitNightAction,
    revealMayor,
    submitVote,
    skipDiscussion,
    finishDefense,
    submitAvengerPick,
    sendChat,
    setMicMuted,
    leaveToTitle,
  };
}

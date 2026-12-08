import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { RoomManager, type RoomInternal } from './src/server/roomManager';
import type { RoomSettings, Vec3 } from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface SocketClient {
  ws: WebSocket;
  playerId: string | null;
  roomCode: string | null;
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  const playerSockets = new Map<string, WebSocket>();
  const clients = new Set<SocketClient>();

  const sendJson = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const broadcastRoomState = (room: RoomInternal) => {
    for (const p of room.players) {
      if (p.isBot) continue;
      const ws = playerSockets.get(p.id);
      if (ws) {
        sendJson(ws, {
          type: 'state:snapshot',
          snapshot: roomManager.buildSnapshotForPlayer(room, p.id),
        });
      }
    }
  };

  const roomManager = new RoomManager(
    (room) => broadcastRoomState(room),
    (targetPlayerId, payload) => {
      const ws = playerSockets.get(targetPlayerId);
      if (ws) sendJson(ws, payload);
    },
  );

  // Authoritative 250ms game loop tick
  setInterval(() => {
    roomManager.tick();
  }, 250);

  wss.on('connection', (ws) => {
    const client: SocketClient = { ws, playerId: null, roomCode: null };
    clients.add(client);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          playerName?: string;
          playerId?: string;
          roomCode?: string;
          settings?: Partial<RoomSettings>;
          position?: Vec3;
          yaw?: number;
          actionType?:
            | 'mafia_kill'
            | 'mafia_silence'
            | 'doctor_protect'
            | 'detective_inspect'
            | 'sniper_shoot'
            | 'sniper_hold';
          targetId?: string | null;
          text?: string;
          muted?: boolean;
          targetPlayerId?: string;
          data?: unknown;
        };

        switch (msg.type) {
          case 'room:create': {
            const { room, playerId } = roomManager.createRoom(
              msg.playerName || 'القائد',
              msg.settings,
              msg.playerId,
            );
            client.playerId = playerId;
            client.roomCode = room.code;
            playerSockets.set(playerId, ws);
            sendJson(ws, {
              type: 'state:snapshot',
              snapshot: roomManager.buildSnapshotForPlayer(room, playerId),
            });
            break;
          }

          case 'room:quick_solo': {
            const { room, playerId } = roomManager.createRoom(
              msg.playerName || 'أنت',
              {
                maxPlayers: msg.settings?.maxPlayers || 14,
                fillWithBots: true,
                ...msg.settings,
              },
              msg.playerId,
            );
            client.playerId = playerId;
            client.roomCode = room.code;
            playerSockets.set(playerId, ws);
            const startRes = roomManager.startMatch(playerId);
            if (startRes.error) {
              sendJson(ws, { type: 'error', message: startRes.error });
            } else {
              sendJson(ws, {
                type: 'state:snapshot',
                snapshot: roomManager.buildSnapshotForPlayer(room, playerId),
              });
            }
            break;
          }

          case 'room:join': {
            const res = roomManager.joinRoom(
              msg.roomCode || '',
              msg.playerName || 'لاعب',
              msg.playerId,
            );
            if ('error' in res) {
              sendJson(ws, { type: 'error', message: res.error });
              return;
            }
            client.playerId = res.playerId;
            client.roomCode = res.room.code;
            playerSockets.set(res.playerId, ws);
            broadcastRoomState(res.room);
            break;
          }

          case 'room:update_settings': {
            if (!client.playerId || !msg.settings) return;
            const res = roomManager.updateSettings(client.playerId, msg.settings);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'room:start': {
            if (!client.playerId) return;
            const res = roomManager.startMatch(client.playerId);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'player:move': {
            if (!client.playerId || !msg.position) return;
            roomManager.movePlayer(client.playerId, msg.position, msg.yaw || 0);
            const room = roomManager.getRoomByPlayer(client.playerId);
            if (room) {
              for (const p of room.players) {
                if (p.isBot || p.id === client.playerId) continue;
                const peerWs = playerSockets.get(p.id);
                if (peerWs) {
                  sendJson(peerWs, {
                    type: 'player:moved',
                    playerId: client.playerId,
                    position: msg.position,
                    yaw: msg.yaw || 0,
                  });
                }
              }
            }
            break;
          }

          case 'night:action': {
            if (!client.playerId || !msg.actionType) return;
            const res = roomManager.submitNightAction(
              client.playerId,
              msg.actionType,
              msg.targetId ?? null,
            );
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'day:mayor_reveal': {
            if (!client.playerId) return;
            const res = roomManager.revealMayor(client.playerId);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'day:vote': {
            if (!client.playerId || !msg.targetId) return;
            const res = roomManager.submitVote(client.playerId, msg.targetId);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'day:skip_discussion': {
            if (!client.playerId) return;
            roomManager.skipDiscussion(client.playerId);
            break;
          }

          case 'day:finish_defense': {
            if (!client.playerId) return;
            roomManager.finishDefenseEarly(client.playerId);
            break;
          }

          case 'avenger:pick': {
            if (!client.playerId || !msg.targetId) return;
            const res = roomManager.submitAvengerPick(client.playerId, msg.targetId);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'chat:send': {
            if (!client.playerId || !msg.text) return;
            const res = roomManager.sendChat(client.playerId, msg.text);
            if (res.error) sendJson(ws, { type: 'error', message: res.error });
            break;
          }

          case 'mic:mute': {
            if (!client.playerId) return;
            roomManager.toggleMicMute(client.playerId, Boolean(msg.muted));
            break;
          }

          case 'rtc:offer':
          case 'rtc:answer':
          case 'rtc:ice': {
            if (!client.playerId || !msg.targetPlayerId) return;
            roomManager.relayWebRTC(
              client.playerId,
              msg.targetPlayerId,
              msg.type,
              msg.data,
            );
            break;
          }

          default:
            break;
        }
      } catch (err) {
        console.error('WS message parse error:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(client);
      if (client.playerId) {
        if (playerSockets.get(client.playerId) === ws) {
          playerSockets.delete(client.playerId);
        }
        roomManager.handleDisconnect(client.playerId);
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Mafia Village 3D server running at http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Server bootstrap failed:', err);
  process.exit(1);
});

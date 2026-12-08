import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { WebSocket, WebSocketServer } from 'ws';
import type { GameSnapshot, RoomSettings, Vec3 } from '../game/types';
import { RoomManager, type RoomInternal } from './roomManager';

interface TestHarness {
  port: number;
  roomManager: RoomManager;
  close: () => Promise<void>;
  tickNow: () => void;
}

async function startTestWsServer(): Promise<TestHarness> {
  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });
  const playerSockets = new Map<string, WebSocket>();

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

  wss.on('connection', (ws) => {
    let clientPlayerId: string | null = null;

    ws.on('message', (raw) => {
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
      };

      switch (msg.type) {
        case 'room:create': {
          const { room, playerId } = roomManager.createRoom(
            msg.playerName || 'القائد',
            msg.settings,
            msg.playerId,
          );
          clientPlayerId = playerId;
          playerSockets.set(playerId, ws);
          sendJson(ws, {
            type: 'state:snapshot',
            snapshot: roomManager.buildSnapshotForPlayer(room, playerId),
          });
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
          clientPlayerId = res.playerId;
          playerSockets.set(res.playerId, ws);
          broadcastRoomState(res.room);
          break;
        }
        case 'room:update_settings': {
          if (!clientPlayerId || !msg.settings) return;
          const res = roomManager.updateSettings(clientPlayerId, msg.settings);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'room:start': {
          if (!clientPlayerId) return;
          const res = roomManager.startMatch(clientPlayerId);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'player:move': {
          if (!clientPlayerId || !msg.position) return;
          roomManager.movePlayer(clientPlayerId, msg.position, msg.yaw || 0);
          const room = roomManager.getRoomByPlayer(clientPlayerId);
          if (room) {
            for (const p of room.players) {
              if (p.isBot || p.id === clientPlayerId) continue;
              const peerWs = playerSockets.get(p.id);
              if (peerWs) {
                sendJson(peerWs, {
                  type: 'player:moved',
                  playerId: clientPlayerId,
                  position: msg.position,
                  yaw: msg.yaw || 0,
                });
              }
            }
          }
          break;
        }
        case 'night:action': {
          if (!clientPlayerId || !msg.actionType) return;
          const res = roomManager.submitNightAction(
            clientPlayerId,
            msg.actionType,
            msg.targetId ?? null,
          );
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'day:mayor_reveal': {
          if (!clientPlayerId) return;
          const res = roomManager.revealMayor(clientPlayerId);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'day:vote': {
          if (!clientPlayerId || !msg.targetId) return;
          const res = roomManager.submitVote(clientPlayerId, msg.targetId);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'day:skip_discussion': {
          if (!clientPlayerId) return;
          roomManager.skipDiscussion(clientPlayerId);
          break;
        }
        case 'day:finish_defense': {
          if (!clientPlayerId) return;
          roomManager.finishDefenseEarly(clientPlayerId);
          break;
        }
        case 'avenger:pick': {
          if (!clientPlayerId || !msg.targetId) return;
          const res = roomManager.submitAvengerPick(clientPlayerId, msg.targetId);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        case 'chat:send': {
          if (!clientPlayerId || !msg.text) return;
          const res = roomManager.sendChat(clientPlayerId, msg.text);
          if (res.error) sendJson(ws, { type: 'error', message: res.error });
          break;
        }
        default:
          break;
      }
    });

    ws.on('close', () => {
      if (clientPlayerId) {
        if (playerSockets.get(clientPlayerId) === ws) {
          playerSockets.delete(clientPlayerId);
        }
        roomManager.handleDisconnect(clientPlayerId);
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    port,
    roomManager,
    tickNow: () => roomManager.tick(),
    close: async () => {
      for (const client of wss.clients) client.close();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

class ClientPeer {
  public ws: WebSocket;
  public snapshots: GameSnapshot[] = [];
  public errors: string[] = [];
  public moves: Array<{ playerId: string; position: Vec3; yaw: number }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        snapshot?: GameSnapshot;
        message?: string;
        playerId?: string;
        position?: Vec3;
        yaw?: number;
      };
      if (msg.type === 'state:snapshot' && msg.snapshot) {
        this.snapshots.push(msg.snapshot);
      } else if (msg.type === 'error' && msg.message) {
        this.errors.push(msg.message);
      } else if (msg.type === 'player:moved' && msg.playerId && msg.position) {
        this.moves.push({
          playerId: msg.playerId,
          position: msg.position,
          yaw: msg.yaw || 0,
        });
      }
    });
  }

  public static async connect(port: number): Promise<ClientPeer> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    return new ClientPeer(ws);
  }

  public get latest(): GameSnapshot {
    const s = this.snapshots[this.snapshots.length - 1];
    assert.ok(s, 'Expected client to have received at least one snapshot');
    return s;
  }

  public send(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }

  public async waitFor(
    predicate: (snap: GameSnapshot) => boolean,
    timeoutMs = 2000,
  ): Promise<GameSnapshot> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const last = this.snapshots[this.snapshots.length - 1];
      if (last && predicate(last)) return last;
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error('Timed out waiting for snapshot condition');
  }

  public async waitForError(minCount = 1, timeoutMs = 1500): Promise<string> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.errors.length >= minCount) return this.errors[this.errors.length - 1];
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error('Timed out waiting for error message');
  }

  public async waitForMove(minCount = 1, timeoutMs = 1500): Promise<{ playerId: string; position: Vec3; yaw: number }> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.moves.length >= minCount) return this.moves[this.moves.length - 1];
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error('Timed out waiting for player:moved broadcast');
  }

  public close(): void {
    this.ws.close();
  }
}

test('Online multiplayer: room creation, validation, 5-player join, secret roles, movement, night actions, chat/silence, mayor vote, and win condition', async () => {
  const harness = await startTestWsServer();
  const peers: ClientPeer[] = [];

  try {
    // 1. Connect 5 real WebSocket clients
    for (let i = 0; i < 5; i++) {
      peers.push(await ClientPeer.connect(harness.port));
    }
    const [host, p2, p3, p4, p5] = peers;

    // 2. Host creates room
    host.send({ type: 'room:create', playerName: 'القائد' });
    const hostLobby = await host.waitFor((s) => s.phase === 'lobby');
    const code = hostLobby.roomCode;
    assert.equal(code.length, 5);

    // 3. Invalid join code produces Arabic error cleanly
    p2.send({ type: 'room:join', roomCode: 'ZZZZZ', playerName: 'أحمد' });
    const badErr = await p2.waitForError(1);
    assert.match(badErr, /لم يتم العثور/);

    // 4. Host tries setting 0 Mafia -> rejected on start
    host.send({
      type: 'room:update_settings',
      settings: {
        maxPlayers: 5,
        fillWithBots: false,
        roles: {
          mafia_boss: 0,
          mafia_silencer: 0,
          mafia_regular: 0,
          doctor: 1,
          detective: 1,
          sniper: 0,
          mayor: 1,
          avenger: 0,
          citizen: 2,
        },
      },
    });
    await host.waitFor((s) => s.settings.maxPlayers === 5);
    host.send({ type: 'room:start' });
    const zeroMafiaErr = await host.waitForError(1);
    assert.match(zeroMafiaErr, /المافيا/);

    // 5. Configure balanced 5-player human match: Boss + Silencer + Doctor + Detective + Mayor
    host.send({
      type: 'room:update_settings',
      settings: {
        maxPlayers: 5,
        fillWithBots: false,
        roles: {
          mafia_boss: 1,
          mafia_silencer: 1,
          mafia_regular: 0,
          doctor: 1,
          detective: 1,
          sniper: 0,
          mayor: 1,
          avenger: 0,
          citizen: 0,
        },
      },
    });

    // 6. Players 2..5 join the room online
    const names = ['أحمد', 'سارة', 'خالد', 'نورة'];
    for (let i = 1; i < 5; i++) {
      peers[i].send({ type: 'room:join', roomCode: code, playerName: names[i - 1] });
    }
    await host.waitFor((s) => s.players.length === 5);
    await p5.waitFor((s) => s.players.length === 5);

    // 7. Start match!
    host.send({ type: 'room:start' });
    for (const peer of peers) {
      await peer.waitFor((s) => s.phase === 'role_reveal');
    }

    // Verify secret role isolation across WebSocket snapshots
    const mafiaPeers = peers.filter((p) => p.latest.selfTeam === 'mafia');
    const townPeers = peers.filter((p) => p.latest.selfTeam === 'town');
    assert.equal(mafiaPeers.length, 2);
    assert.equal(townPeers.length, 3);

    for (const tp of townPeers) {
      assert.equal(tp.latest.mafiaTeammates.length, 0);
      for (const pl of tp.latest.players) {
        if (pl.id !== tp.latest.selfId) {
          assert.equal(pl.role, undefined, 'Town player must not see other players roles');
        }
      }
    }
    for (const mp of mafiaPeers) {
      assert.equal(mp.latest.mafiaTeammates.length, 2);
    }

    // 8. Real-time movement sync across clients
    host.send({ type: 'player:move', position: { x: 4.5, y: 0, z: -2.5 }, yaw: 1.25 });
    const moveBroadcast = await p2.waitForMove(1);
    assert.equal(moveBroadcast.playerId, host.latest.selfId);
    assert.equal(moveBroadcast.position.x, 4.5);

    // 9. Fast-forward role_reveal timer -> Night 1
    const room = harness.roomManager.getRoom(code)!;
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    for (const peer of peers) {
      await peer.waitFor((s) => s.phase === 'night');
    }

    // Identify role holders
    const boss = peers.find((p) => p.latest.selfRole === 'mafia_boss')!;
    const silencer = peers.find((p) => p.latest.selfRole === 'mafia_silencer')!;
    const doctor = peers.find((p) => p.latest.selfRole === 'doctor')!;
    const detective = peers.find((p) => p.latest.selfRole === 'detective')!;
    const mayor = peers.find((p) => p.latest.selfRole === 'mayor')!;

    // Mafia night secret chat stays strictly private to Mafia
    boss.send({ type: 'chat:send', text: 'سأستهدف المحقق الليلة' });
    await silencer.waitFor((s) => s.chat.some((c) => c.channel === 'mafia'));
    assert.equal(
      mayor.latest.chat.some((c) => c.channel === 'mafia'),
      false,
      'Town must never receive Mafia night chat',
    );

    // Night 1 actions: Boss kills Detective, Silencer silences Mayor, Doctor self-protects, Detective inspects Boss
    boss.send({ type: 'night:action', actionType: 'mafia_kill', targetId: detective.latest.selfId });
    silencer.send({ type: 'night:action', actionType: 'mafia_silence', targetId: mayor.latest.selfId });
    doctor.send({ type: 'night:action', actionType: 'doctor_protect', targetId: doctor.latest.selfId });
    detective.send({ type: 'night:action', actionType: 'detective_inspect', targetId: boss.latest.selfId });

    // Wait slightly and trigger dawn
    await boss.waitFor((s) => s.nightSubmitted.mafiaKill && s.nightSubmitted.detective);
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();

    await boss.waitFor((s) => s.phase === 'dawn');
    assert.equal(detective.latest.detectiveHistory.length, 1);
    assert.equal(detective.latest.detectiveHistory[0].isMafia, true);
    assert.equal(mayor.latest.detectiveHistory.length, 0, 'Only Detective sees inspection card');

    // Dawn -> Day Discussion
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await mayor.waitFor((s) => s.phase === 'day_discussion');

    // Silenced Mayor cannot chat, Doctor can chat
    const mayorPrevErrs = mayor.errors.length;
    mayor.send({ type: 'chat:send', text: 'مرحبا' });
    const silencedErr = await mayor.waitForError(mayorPrevErrs + 1);
    assert.match(silencedErr, /مسكوت/);

    doctor.send({ type: 'chat:send', text: 'المحقق كان ضحية المافيا' });
    await boss.waitFor((s) => s.chat.some((c) => c.text.includes('ضحية')));

    // Mayor reveals 3x vote weight (legal even if silenced)
    mayor.send({ type: 'day:mayor_reveal' });
    await doctor.waitFor((s) => s.players.some((pl) => pl.mayorRevealed && pl.revealedRole === 'mayor'));

    // Skip discussion -> Day Vote
    mayor.send({ type: 'day:skip_discussion' });
    doctor.send({ type: 'day:skip_discussion' });
    await mayor.waitFor((s) => s.phase === 'day_vote');

    // Silenced Mayor CAN vote! Mayor (3x) + Doctor (1x) = 4 votes on Boss vs Mafia 2 votes on Doctor -> Boss accused!
    mayor.send({ type: 'day:vote', targetId: boss.latest.selfId });
    doctor.send({ type: 'day:vote', targetId: boss.latest.selfId });
    boss.send({ type: 'day:vote', targetId: doctor.latest.selfId });
    silencer.send({ type: 'day:vote', targetId: doctor.latest.selfId });

    await doctor.waitFor((s) => s.phase === 'day_defense');
    assert.equal(doctor.latest.accusedId, boss.latest.selfId);

    // Defense -> Revote -> Verdict (eliminates Boss)
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await doctor.waitFor((s) => s.phase === 'day_revote');

    mayor.send({ type: 'day:vote', targetId: boss.latest.selfId });
    doctor.send({ type: 'day:vote', targetId: boss.latest.selfId });
    boss.send({ type: 'day:vote', targetId: 'skip' });
    silencer.send({ type: 'day:vote', targetId: 'skip' });

    await new Promise((r) => setTimeout(r, 40));
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await doctor.waitFor((s) => s.phase === 'day_verdict');
    assert.equal(doctor.latest.lastTally?.eliminatedId, boss.latest.selfId);

    // Boss is eliminated -> 3 players remain (Silencer, Doctor, Mayor) with 1 Mafia alive -> Mafia Wins!
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    const endSnap = await silencer.waitFor((s) => s.phase === 'ended');
    assert.equal(endSnap.winner, 'mafia');
  } finally {
    for (const p of peers) p.close();
    await harness.close();
  }
});

test('Online multiplayer: Boss elimination transfers Kill duty to Silencer and Avenger triggers on death', async () => {
  const harness = await startTestWsServer();
  const peers: ClientPeer[] = [];

  try {
    for (let i = 0; i < 6; i++) {
      peers.push(await ClientPeer.connect(harness.port));
    }
    const [host] = peers;

    host.send({ type: 'room:create', playerName: 'مضيف' });
    const lobby = await host.waitFor((s) => s.phase === 'lobby');

    host.send({
      type: 'room:update_settings',
      settings: {
        maxPlayers: 6,
        fillWithBots: false,
        roles: {
          mafia_boss: 1,
          mafia_silencer: 1,
          mafia_regular: 0,
          doctor: 1,
          detective: 0,
          sniper: 0,
          mayor: 0,
          avenger: 1,
          citizen: 2,
        },
      },
    });

    for (let i = 1; i < 6; i++) {
      peers[i].send({
        type: 'room:join',
        roomCode: lobby.roomCode,
        playerName: `لاعب_${i + 1}`,
      });
    }
    await host.waitFor((s) => s.players.length === 6);

    host.send({ type: 'room:start' });
    for (const p of peers) {
      await p.waitFor((s) => s.phase === 'role_reveal');
    }

    const room = harness.roomManager.getRoom(lobby.roomCode)!;
    const boss = peers.find((p) => p.latest.selfRole === 'mafia_boss')!;
    const silencer = peers.find((p) => p.latest.selfRole === 'mafia_silencer')!;
    const doctor = peers.find((p) => p.latest.selfRole === 'doctor')!;
    const avenger = peers.find((p) => p.latest.selfRole === 'avenger')!;
    const citizens = peers.filter((p) => p.latest.selfRole === 'citizen');

    // role_reveal -> night 1
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await boss.waitFor((s) => s.phase === 'night');

    // Doctor protects Citizen[0] while Boss targets Citizen[0] -> 0 deaths (6 alive)
    boss.send({ type: 'night:action', actionType: 'mafia_kill', targetId: citizens[0].latest.selfId });
    doctor.send({ type: 'night:action', actionType: 'doctor_protect', targetId: citizens[0].latest.selfId });
    await boss.waitFor((s) => s.nightSubmitted.mafiaKill && s.nightSubmitted.doctor);

    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await host.waitFor((s) => s.phase === 'dawn');
    assert.equal(host.latest.lastDawnSummary?.savedByDoctor, true);

    // dawn -> day_discussion -> day_vote
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await host.waitFor((s) => s.phase === 'day_discussion');

    for (const p of peers) p.send({ type: 'day:skip_discussion' });
    await host.waitFor((s) => s.phase === 'day_vote');

    // Town votes Boss out
    for (const p of [doctor, avenger, ...citizens]) {
      p.send({ type: 'day:vote', targetId: boss.latest.selfId });
    }
    boss.send({ type: 'day:vote', targetId: 'skip' });
    silencer.send({ type: 'day:vote', targetId: 'skip' });

    await host.waitFor((s) => s.phase === 'day_defense');
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await host.waitFor((s) => s.phase === 'day_revote');

    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await host.waitFor((s) => s.phase === 'day_verdict');

    // Boss eliminated (5 alive -> Night 2), Silencer inherits Kill duty!
    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await silencer.waitFor((s) => s.phase === 'night');
    assert.equal(silencer.latest.mafiaCanKillId, silencer.latest.selfId);

    // Silencer kills Avenger -> Avenger revenge picks Silencer -> 0 Mafia left -> Town wins!
    silencer.send({ type: 'night:action', actionType: 'mafia_kill', targetId: avenger.latest.selfId });
    await silencer.waitFor((s) => s.nightSubmitted.mafiaKill);

    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await avenger.waitFor((s) => s.phase === 'dawn');

    room.phaseEndsAt = Date.now() - 10;
    harness.tickNow();
    await avenger.waitFor((s) => s.phase === 'avenger_pick');
    assert.equal(avenger.latest.pendingAvengerId, avenger.latest.selfId);

    avenger.send({ type: 'avenger:pick', targetId: silencer.latest.selfId });
    const townWin = await doctor.waitFor((s) => s.phase === 'ended');
    assert.equal(townWin.winner, 'town');
  } finally {
    for (const p of peers) p.close();
    await harness.close();
  }
});

import {
  ALL_ROLE_IDS,
  ROLES_META,
  createDefault14Roster,
  createDefaultSettings,
  createRecommendedRoster,
  expandRosterToDeck,
  shuffleArray,
  validateRoster,
} from '../game/roles';
import {
  checkWinCondition,
  getChairPosition,
  getHousePosition,
  getMafiaDutyHolders,
  resolveNightActions,
  tallyVotes,
} from '../game/rules';
import type {
  ChatMessage,
  DetectiveResult,
  EliminationRecord,
  GamePhase,
  GameSnapshot,
  NightActionsState,
  PlayerState,
  RoleId,
  RoomSettings,
  Team,
  Vec3,
  VoteTallyResult,
} from '../game/types';

const BOT_NAMES = [
  'بلال',
  'أحمد',
  'سارة',
  'خالد',
  'نورة',
  'فهد',
  'ريم',
  'طارق',
  'ليلى',
  'يوسف',
  'عمر',
  'هدى',
  'كريم',
  'منى',
];

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function generateId(prefix = 'p'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface RoomInternal {
  code: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number;
  settings: RoomSettings;
  players: PlayerState[];
  hasSilencerInMatch: boolean;
  sniperAmmo: number;
  doctorSelfProtectStreak: number;
  detectiveHistory: DetectiveResult[];
  nightActions: NightActionsState;
  votes: Record<string, string>;
  skipDiscussionVoters: Set<string>;
  accusedId: string | null;
  lastTally: VoteTallyResult | null;
  pendingAvengerId: string | null;
  avengerReturnTo: 'day_discussion' | 'night';
  lastDawnSummary: {
    eliminated: EliminationRecord[];
    savedByDoctor: boolean;
    silencedPlayerId: string | null;
    silencedPlayerName: string | null;
  } | null;
  winner: Team | null;
  winReasonAr: string | null;
  chat: ChatMessage[];
  botNightPlanned: boolean;
  botVotePlanned: boolean;
  createdAt: number;
}

export type SendToPlayerFn = (playerId: string, payload: unknown) => void;

export class RoomManager {
  private rooms = new Map<string, RoomInternal>();
  private playerRoomMap = new Map<string, string>();
  private onNotify: (room: RoomInternal) => void;
  private onRelaySignal: (targetPlayerId: string, payload: unknown) => void;

  constructor(
    onNotify: (room: RoomInternal) => void,
    onRelaySignal: (targetPlayerId: string, payload: unknown) => void,
  ) {
    this.onNotify = onNotify;
    this.onRelaySignal = onRelaySignal;
  }

  public getRoom(code: string): RoomInternal | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  public getRoomByPlayer(playerId: string): RoomInternal | undefined {
    const code = this.playerRoomMap.get(playerId);
    if (!code) return undefined;
    return this.rooms.get(code);
  }

  public createRoom(
    hostName: string,
    customSettings?: Partial<RoomSettings>,
    requestedPlayerId?: string,
  ): { room: RoomInternal; playerId: string } {
    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const baseSettings = createDefaultSettings();
    const settings: RoomSettings = {
      ...baseSettings,
      ...customSettings,
      roles: customSettings?.roles ? { ...customSettings.roles } : baseSettings.roles,
    };

    const playerId = requestedPlayerId || generateId('usr');
    const chair = getChairPosition(0, 14);
    const host: PlayerState = {
      id: playerId,
      name: hostName.trim() || 'اللاعب ١',
      seatIndex: 0,
      isHost: true,
      isBot: false,
      connected: true,
      alive: true,
      mayorRevealed: false,
      silenced: false,
      position: { x: chair.x, y: 0, z: chair.z },
      yaw: chair.yawToCenter,
      inHouse: false,
      micMuted: false,
    };

    const room: RoomInternal = {
      code,
      phase: 'lobby',
      round: 0,
      phaseEndsAt: 0,
      settings,
      players: [host],
      hasSilencerInMatch: settings.roles.mafia_silencer > 0,
      sniperAmmo: 1,
      doctorSelfProtectStreak: 0,
      detectiveHistory: [],
      nightActions: this.freshNightActions(),
      votes: {},
      skipDiscussionVoters: new Set(),
      accusedId: null,
      lastTally: null,
      pendingAvengerId: null,
      avengerReturnTo: 'day_discussion',
      lastDawnSummary: null,
      winner: null,
      winReasonAr: null,
      chat: [],
      botNightPlanned: false,
      botVotePlanned: false,
      createdAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.playerRoomMap.set(playerId, code);
    return { room, playerId };
  }

  public joinRoom(
    codeInput: string,
    playerName: string,
    requestedPlayerId?: string,
  ): { room: RoomInternal; playerId: string } | { error: string } {
    const code = codeInput.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { error: 'لم يتم العثور على غرفة بهذا الرمز.' };
    }

    if (requestedPlayerId) {
      const existing = room.players.find((p) => p.id === requestedPlayerId);
      if (existing) {
        existing.connected = true;
        if (playerName.trim()) existing.name = playerName.trim();
        this.playerRoomMap.set(existing.id, room.code);
        this.onNotify(room);
        return { room, playerId: existing.id };
      }
    }

    if (room.phase !== 'lobby') {
      return { error: 'المباراة قد بدأت بالفعل في هذه الغرفة.' };
    }

    const humanCount = room.players.filter((p) => !p.isBot).length;
    if (humanCount >= room.settings.maxPlayers) {
      return { error: 'الغرفة مكتملة العدد.' };
    }

    const seatIndex = this.findNextSeatIndex(room);
    const chair = getChairPosition(seatIndex, 14);
    const playerId = requestedPlayerId || generateId('usr');

    const newPlayer: PlayerState = {
      id: playerId,
      name: playerName.trim() || `لاعب ${room.players.length + 1}`,
      seatIndex,
      isHost: false,
      isBot: false,
      connected: true,
      alive: true,
      mayorRevealed: false,
      silenced: false,
      position: { x: chair.x, y: 0, z: chair.z },
      yaw: chair.yawToCenter,
      inHouse: false,
      micMuted: false,
    };

    room.players.push(newPlayer);
    this.playerRoomMap.set(playerId, room.code);
    this.addSystemMessage(room, `انضم ${newPlayer.name} إلى القرية.`);
    this.onNotify(room);
    return { room, playerId };
  }

  public updateSettings(
    playerId: string,
    patch: Partial<RoomSettings>,
  ): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return { error: 'الغرفة غير موجودة.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player?.isHost) return { error: 'المضيف فقط يمكنه تعديل الإعدادات.' };
    if (room.phase !== 'lobby') return { error: 'لا يمكن تعديل الإعدادات أثناء اللعب.' };

    if (typeof patch.maxPlayers === 'number') {
      const clamped = Math.max(5, Math.min(14, Math.round(patch.maxPlayers)));
      room.settings.maxPlayers = clamped;
      if (!patch.roles) {
        room.settings.roles = createRecommendedRoster(clamped);
      }
    }
    if (patch.roles) {
      room.settings.roles = { ...room.settings.roles, ...patch.roles };
    }
    if (typeof patch.fillWithBots === 'boolean') {
      room.settings.fillWithBots = patch.fillWithBots;
    }
    if (typeof patch.nightDurationSec === 'number') {
      room.settings.nightDurationSec = Math.max(25, Math.min(120, patch.nightDurationSec));
    }
    if (typeof patch.discussionDurationSec === 'number') {
      room.settings.discussionDurationSec = Math.max(30, Math.min(240, patch.discussionDurationSec));
    }

    this.onNotify(room);
    return {};
  }

  public startMatch(playerId: string): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return { error: 'الغرفة غير موجودة.' };
    const requester = room.players.find((p) => p.id === playerId);
    if (!requester?.isHost) return { error: 'المضيف فقط يمكنه بدء المباراة.' };
    if (room.phase !== 'lobby' && room.phase !== 'ended') {
      return { error: 'المباراة قيد التشغيل بالفعل.' };
    }

    const validation = validateRoster(room.settings.maxPlayers, room.settings.roles);
    if (!validation.valid) {
      return { error: validation.errorAr || 'تشكيلة الأدوار غير صالحة.' };
    }

    // Keep human players and fill or verify capacity
    room.players = room.players.filter((p) => !p.isBot);
    if (room.players.length > room.settings.maxPlayers) {
      return {
        error: `عدد اللاعبين المتصلين (${room.players.length}) يتجاوز الحد المحدد (${room.settings.maxPlayers}).`,
      };
    }

    if (!room.settings.fillWithBots && room.players.length < room.settings.maxPlayers) {
      return {
        error: `بانتظار اكتمال اللاعبين (${room.players.length}/${room.settings.maxPlayers}) أو فعّل خيار ملء المقاعد تلقائيًا.`,
      };
    }

    // Add bots if needed
    const usedNames = new Set(room.players.map((p) => p.name));
    let botIdx = 0;
    while (room.players.length < room.settings.maxPlayers) {
      let botName = BOT_NAMES[botIdx % BOT_NAMES.length];
      if (usedNames.has(botName)) {
        botName = `${botName} ${room.players.length + 1}`;
      }
      usedNames.add(botName);
      const seatIndex = this.findNextSeatIndex(room);
      const chair = getChairPosition(seatIndex, 14);
      room.players.push({
        id: generateId('bot'),
        name: botName,
        seatIndex,
        isHost: false,
        isBot: true,
        connected: true,
        alive: true,
        mayorRevealed: false,
        silenced: false,
        position: { x: chair.x, y: 0, z: chair.z },
        yaw: chair.yawToCenter,
        inHouse: false,
        micMuted: false,
      });
      botIdx++;
    }

    // Deal roles secretly
    const deck = shuffleArray(expandRosterToDeck(room.settings.roles));
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
      p.alive = true;
      p.role = deck[idx];
      p.revealedRole = undefined;
      p.mayorRevealed = false;
      p.silenced = false;
      p.inHouse = false;
      const chair = getChairPosition(idx, 14);
      p.position = { x: chair.x, y: 0, z: chair.z };
      p.yaw = chair.yawToCenter;
    });

    room.hasSilencerInMatch = (room.settings.roles.mafia_silencer || 0) > 0;
    room.round = 1;
    room.sniperAmmo = 1;
    room.doctorSelfProtectStreak = 0;
    room.detectiveHistory = [];
    room.nightActions = this.freshNightActions();
    room.votes = {};
    room.skipDiscussionVoters.clear();
    room.accusedId = null;
    room.lastTally = null;
    room.pendingAvengerId = null;
    room.lastDawnSummary = null;
    room.winner = null;
    room.winReasonAr = null;
    room.chat = [];

    this.addSystemMessage(room, 'وزّعت الأدوار سرًا. تفقد بطاقة دورك قبل حلول الليل الأول!');
    this.setPhase(room, 'role_reveal', 6);
    this.onNotify(room);
    return {};
  }

  public movePlayer(playerId: string, position: Vec3, yaw: number): void {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player || !player.alive) return;

    // Clamp inside outer village fence radius (33m)
    const dist = Math.hypot(position.x, position.z);
    if (dist > 33) {
      const scale = 33 / dist;
      player.position = { x: position.x * scale, y: 0, z: position.z * scale };
    } else {
      player.position = { x: position.x, y: 0, z: position.z };
    }
    player.yaw = yaw;
  }

  public submitNightAction(
    playerId: string,
    actionType: 'mafia_kill' | 'mafia_silence' | 'doctor_protect' | 'detective_inspect' | 'sniper_shoot' | 'sniper_hold',
    targetId: string | null,
  ): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room || room.phase !== 'night') return { error: 'هذا الإجراء متاح ليلًا فقط.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player || !player.alive || !player.role) return { error: 'اللاعب غير نشط.' };

    const target = targetId ? room.players.find((p) => p.id === targetId && p.alive) : null;
    if (actionType !== 'sniper_hold' && !target) {
      return { error: 'الهدف المختار غير صالح.' };
    }

    const duties = getMafiaDutyHolders(room.players, room.hasSilencerInMatch);

    if (actionType === 'mafia_kill') {
      if (player.id !== duties.killerId) return { error: 'لست المكلّف بتنفيذ القتل حاليًا.' };
      room.nightActions.mafiaKillTargetId = target!.id;
      room.nightActions.mafiaSubmitted = true;
    } else if (actionType === 'mafia_silence') {
      if (player.id !== duties.silencerId) return { error: 'لست المكلّف بالتسكيت حاليًا.' };
      room.nightActions.mafiaSilenceTargetId = target!.id;
      room.nightActions.mafiaSubmitted = true;
    } else if (actionType === 'doctor_protect') {
      if (player.role !== 'doctor') return { error: 'هذا الإجراء للطبيب فقط.' };
      if (target!.id === player.id && room.doctorSelfProtectStreak >= 2) {
        return { error: 'لا يمكنك حماية نفسك أكثر من ليلتين متتاليتين.' };
      }
      room.nightActions.doctorProtectTargetId = target!.id;
      room.nightActions.doctorSubmitted = true;
    } else if (actionType === 'detective_inspect') {
      if (player.role !== 'detective') return { error: 'هذا الإجراء للمحقق فقط.' };
      if (target!.id === player.id) return { error: 'اختر لاعبًا آخر للتحقق منه.' };
      room.nightActions.detectiveInspectTargetId = target!.id;
      room.nightActions.detectiveSubmitted = true;
    } else if (actionType === 'sniper_shoot') {
      if (player.role !== 'sniper' || room.sniperAmmo <= 0) {
        return { error: 'لا تملك طلقة متاحة.' };
      }
      if (target!.id === player.id) return { error: 'لا يمكنك إطلاق النار على نفسك.' };
      room.nightActions.sniperShotTargetId = target!.id;
      room.nightActions.sniperSubmitted = true;
    } else if (actionType === 'sniper_hold') {
      if (player.role !== 'sniper') return { error: 'هذا الإجراء للقناص فقط.' };
      room.nightActions.sniperShotTargetId = null;
      room.nightActions.sniperSubmitted = true;
    }

    // Move actor visually toward target's house for immersion!
    if (target) {
      const h = getHousePosition(target.seatIndex, 14, 18.5);
      player.position = { x: h.x, y: 0, z: h.z };
      player.inHouse = false;
    }

    this.checkEarlyNightCompletion(room);
    this.onNotify(room);
    return {};
  }

  public revealMayor(playerId: string): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return { error: 'الغرفة غير موجودة.' };
    if (
      room.phase !== 'day_discussion' &&
      room.phase !== 'day_vote' &&
      room.phase !== 'day_defense' &&
      room.phase !== 'day_revote'
    ) {
      return { error: 'يمكن كشف بطاقة العمدة نهارًا فقط.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player || !player.alive || player.role !== 'mayor') {
      return { error: 'هذا الإجراء متاح لعمدة الصالحين فقط.' };
    }
    if (player.mayorRevealed) return {};

    player.mayorRevealed = true;
    player.revealedRole = 'mayor';
    this.addSystemMessage(
      room,
      `كشف ${player.name} عن هويته كـ «عمدة الصالحين»! صوته الآن يساوي 3 أصوات.`,
    );
    this.onNotify(room);
    return {};
  }

  public submitVote(playerId: string, targetId: string | 'skip'): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return { error: 'الغرفة غير موجودة.' };
    if (room.phase !== 'day_vote' && room.phase !== 'day_revote') {
      return { error: 'التصويت غير متاح في هذه المرحلة.' };
    }
    const voter = room.players.find((p) => p.id === playerId);
    if (!voter || !voter.alive) return { error: 'اللاعبون الأحياء فقط يصوتون.' };

    if (targetId !== 'skip') {
      const target = room.players.find((p) => p.id === targetId && p.alive);
      if (!target) return { error: 'المرشح المختار غير متاح.' };
    }

    room.votes[playerId] = targetId;

    // Fast-advance if all living human players voted during initial vote (and any bots already voted)
    if (room.phase === 'day_vote') {
      const aliveHumans = room.players.filter((p) => p.alive && !p.isBot);
      const hasAliveBots = room.players.some((p) => p.alive && p.isBot);
      const allHumansVoted = aliveHumans.every((h) => Boolean(room.votes[h.id]));
      if (allHumansVoted && (!hasAliveBots || room.botVotePlanned)) {
        this.advanceFromDayVote(room);
        this.onNotify(room);
        return {};
      }
    }

    this.onNotify(room);
    return {};
  }

  public skipDiscussion(playerId: string): void {
    const room = this.getRoomByPlayer(playerId);
    if (!room || room.phase !== 'day_discussion') return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player || !player.alive) return;

    room.skipDiscussionVoters.add(playerId);
    const aliveHumans = room.players.filter((p) => p.alive && !p.isBot);
    const needed = Math.max(1, Math.ceil(aliveHumans.length / 2));
    if (room.skipDiscussionVoters.size >= needed) {
      this.enterDayVote(room);
    }
    this.onNotify(room);
  }

  public finishDefenseEarly(playerId: string): void {
    const room = this.getRoomByPlayer(playerId);
    if (!room || room.phase !== 'day_defense') return;
    if (room.accusedId !== playerId) return;
    this.setPhase(room, 'day_revote', room.settings.revoteDurationSec);
    this.onNotify(room);
  }

  public submitAvengerPick(playerId: string, targetId: string): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room || room.phase !== 'avenger_pick') return { error: 'المرحلة غير صحيحة.' };
    if (room.pendingAvengerId !== playerId) return { error: 'لست المنتقم.' };
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target || !target.role) return { error: 'هدف غير صالح.' };

    target.alive = false;
    target.revealedRole = target.role;
    this.addSystemMessage(
      room,
      `انتقم الصالح! اختار المنتقم إخراج ${target.name} معه — دوره: ${ROLES_META[target.role].nameAr}.`,
    );

    if (room.lastDawnSummary) {
      room.lastDawnSummary.eliminated.push({
        playerId: target.id,
        playerName: target.name,
        role: target.role,
        reason: 'avenger_revenge',
        round: room.round,
      });
    }

    room.pendingAvengerId = null;
    this.afterAvengerResolved(room);
    this.onNotify(room);
    return {};
  }

  public sendChat(playerId: string, textRaw: string): { error?: string } {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return { error: 'الغرفة غير موجودة.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'اللاعب غير موجود.' };

    const text = textRaw.trim().slice(0, 220);
    if (!text) return {};

    if (!player.alive && room.phase !== 'lobby' && room.phase !== 'ended') {
      return { error: 'اللاعب الميت لا يمكنه التحدث.' };
    }

    if (room.phase === 'night') {
      if (player.role && ROLES_META[player.role].team === 'mafia') {
        room.chat.push({
          id: generateId('msg'),
          senderId: player.id,
          senderName: player.name,
          text,
          timestamp: Date.now(),
          channel: 'mafia',
        });
        if (room.chat.length > 80) room.chat.shift();
        this.onNotify(room);
        return {};
      }
      return { error: 'المحادثة العامة مغلقة ليلًا للحفاظ على السرية.' };
    }

    if (
      player.silenced &&
      (room.phase === 'day_discussion' ||
        room.phase === 'day_defense' ||
        room.phase === 'day_vote' ||
        room.phase === 'day_revote')
    ) {
      return { error: 'أنت مسكوت في هذه الجولة — لا يمكنك الحديث، يمكنك التصويت فقط.' };
    }

    room.chat.push({
      id: generateId('msg'),
      senderId: player.id,
      senderName: player.name,
      text,
      timestamp: Date.now(),
      channel: 'public',
    });
    if (room.chat.length > 80) room.chat.shift();
    this.onNotify(room);
    return {};
  }

  public toggleMicMute(playerId: string, muted: boolean): void {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    player.micMuted = muted;
    this.onNotify(room);
  }

  public relayWebRTC(
    senderId: string,
    targetPlayerId: string,
    signalType: 'rtc:offer' | 'rtc:answer' | 'rtc:ice',
    data: unknown,
  ): void {
    const room = this.getRoomByPlayer(senderId);
    if (!room) return;
    const sender = room.players.find((p) => p.id === senderId);
    if (!sender || !sender.alive || sender.silenced) return;
    if (room.phase === 'night') return;

    this.onRelaySignal(targetPlayerId, {
      type: signalType,
      fromPlayerId: senderId,
      data,
    });
  }

  public handleDisconnect(playerId: string): void {
    const room = this.getRoomByPlayer(playerId);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (player) {
      player.connected = false;
      this.onNotify(room);
    }
  }

  /**
   * Authoritative 250ms simulation tick for phase timers and bot decisions.
   */
  public tick(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.phase === 'lobby' || room.phase === 'ended') continue;

      // Plan bot actions smoothly inside night or voting
      if (room.phase === 'night' && !room.botNightPlanned) {
        room.botNightPlanned = true;
        this.runBotNightActions(room);
      }

      if ((room.phase === 'day_vote' || room.phase === 'day_revote') && !room.botVotePlanned) {
        room.botVotePlanned = true;
        this.runBotVotes(room);
      }

      if (now >= room.phaseEndsAt) {
        this.advancePhaseOnTimer(room);
        this.onNotify(room);
      }
    }
  }

  public buildSnapshotForPlayer(room: RoomInternal, viewerId: string): GameSnapshot {
    const viewer = room.players.find((p) => p.id === viewerId);
    const viewerRole = viewer?.role || null;
    const viewerTeam = viewerRole ? ROLES_META[viewerRole].team : null;
    const revealAll = room.phase === 'ended';

    const sanitizedPlayers: PlayerState[] = room.players.map((p) => {
      const canSeeRole =
        revealAll ||
        p.id === viewerId ||
        Boolean(p.revealedRole) ||
        (viewerTeam === 'mafia' && Boolean(p.role && ROLES_META[p.role].team === 'mafia'));

      return {
        ...p,
        role: canSeeRole ? p.role : undefined,
      };
    });

    const mafiaTeammates =
      viewerTeam === 'mafia'
        ? room.players
            .filter((p) => p.role && ROLES_META[p.role].team === 'mafia')
            .map((p) => ({
              id: p.id,
              name: p.name,
              role: p.role!,
              alive: p.alive,
            }))
        : [];

    const duties = getMafiaDutyHolders(room.players, room.hasSilencerInMatch);
    const showVoteBreakdown =
      room.phase === 'day_verdict' || room.phase === 'ended' || room.phase === 'day_defense';

    const visibleVotes: Record<string, string> = {};
    if (showVoteBreakdown) {
      Object.assign(visibleVotes, room.votes);
    } else if (room.votes[viewerId]) {
      visibleVotes[viewerId] = room.votes[viewerId];
    }

    const visibleChat = room.chat.filter((msg) => {
      if (msg.channel === 'mafia') {
        return viewerTeam === 'mafia' || revealAll;
      }
      return true;
    });

    const remainingSec = Math.max(0, Math.ceil((room.phaseEndsAt - Date.now()) / 1000));

    return {
      roomCode: room.code,
      phase: room.phase,
      round: room.round,
      phaseEndsAt: room.phaseEndsAt,
      phaseRemainingSec: remainingSec,
      settings: room.settings,
      players: sanitizedPlayers,
      selfId: viewerId,
      selfRole: viewerRole,
      selfTeam: viewerTeam,
      mafiaTeammates,
      sniperAmmo: viewerRole === 'sniper' || revealAll ? room.sniperAmmo : 0,
      doctorSelfProtectStreak:
        viewerRole === 'doctor' ? room.doctorSelfProtectStreak : 0,
      detectiveHistory: viewerRole === 'detective' || revealAll ? room.detectiveHistory : [],
      nightSubmitted: {
        mafiaKill: Boolean(room.nightActions.mafiaKillTargetId),
        mafiaSilence: Boolean(room.nightActions.mafiaSilenceTargetId),
        doctor: room.nightActions.doctorSubmitted,
        detective: room.nightActions.detectiveSubmitted,
        sniper: room.nightActions.sniperSubmitted,
      },
      nightDraft: {
        mafiaKillTargetId:
          viewerTeam === 'mafia' ? room.nightActions.mafiaKillTargetId : null,
        mafiaSilenceTargetId:
          viewerTeam === 'mafia' ? room.nightActions.mafiaSilenceTargetId : null,
        doctorProtectTargetId:
          viewerRole === 'doctor' ? room.nightActions.doctorProtectTargetId : null,
        detectiveInspectTargetId:
          viewerRole === 'detective' ? room.nightActions.detectiveInspectTargetId : null,
        sniperShotTargetId:
          viewerRole === 'sniper' ? room.nightActions.sniperShotTargetId : null,
      },
      mafiaCanKillId: duties.killerId,
      mafiaCanSilenceId: duties.silencerId,
      votes: visibleVotes,
      selfVote: room.votes[viewerId] || null,
      accusedId: room.accusedId,
      lastTally: room.lastTally,
      pendingAvengerId: room.pendingAvengerId,
      lastDawnSummary: room.lastDawnSummary,
      winner: room.winner,
      winReasonAr: room.winReasonAr,
      chat: visibleChat,
    };
  }

  private advancePhaseOnTimer(room: RoomInternal): void {
    switch (room.phase) {
      case 'role_reveal':
        this.enterNight(room);
        break;
      case 'night':
        this.resolveNightAndEnterDawn(room);
        break;
      case 'dawn':
        if (room.pendingAvengerId) {
          this.setPhase(room, 'avenger_pick', 18);
          this.handleBotAvengerIfNeeded(room);
        } else {
          this.checkWinOrEnterDay(room);
        }
        break;
      case 'avenger_pick':
        room.pendingAvengerId = null;
        this.addSystemMessage(room, 'انتهت مهلة منتقم الصالح دون اختيار.');
        this.afterAvengerResolved(room);
        break;
      case 'day_discussion':
        this.enterDayVote(room);
        break;
      case 'day_vote':
        this.advanceFromDayVote(room);
        break;
      case 'day_defense':
        room.botVotePlanned = false;
        this.setPhase(room, 'day_revote', room.settings.revoteDurationSec);
        break;
      case 'day_revote':
        this.finalizeDayVote(room);
        break;
      case 'day_verdict':
        if (room.pendingAvengerId) {
          this.setPhase(room, 'avenger_pick', 18);
          this.handleBotAvengerIfNeeded(room);
        } else {
          this.checkWinOrEnterNight(room);
        }
        break;
      default:
        break;
    }
  }

  private enterNight(room: RoomInternal): void {
    room.nightActions = this.freshNightActions();
    room.votes = {};
    room.accusedId = null;
    room.lastTally = null;
    room.botNightPlanned = false;

    // Move all living players into their respective houses
    for (const p of room.players) {
      p.silenced = false;
      if (p.alive) {
        const house = getHousePosition(p.seatIndex, 14, 21.5);
        p.position = { x: house.x, y: 0, z: house.z };
        p.yaw = house.yawToCenter;
        p.inHouse = true;
      }
    }

    this.addSystemMessage(room, `حلّ الليل (${room.round}) — أغلقت الأبواب على القرية.`);
    this.setPhase(room, 'night', room.settings.nightDurationSec);
  }

  private checkEarlyNightCompletion(room: RoomInternal): void {
    const duties = getMafiaDutyHolders(room.players, room.hasSilencerInMatch);
    const killer = duties.killerId ? room.players.find((p) => p.id === duties.killerId) : null;
    const silencer = duties.silencerId ? room.players.find((p) => p.id === duties.silencerId) : null;
    const doc = room.players.find((p) => p.alive && p.role === 'doctor');
    const det = room.players.find((p) => p.alive && p.role === 'detective');
    const sniper = room.players.find((p) => p.alive && p.role === 'sniper' && room.sniperAmmo > 0);

    const killDone = !killer || Boolean(room.nightActions.mafiaKillTargetId);
    const silenceDone = !silencer || Boolean(room.nightActions.mafiaSilenceTargetId);
    const docDone = !doc || room.nightActions.doctorSubmitted;
    const detDone = !det || room.nightActions.detectiveSubmitted;
    const sniperDone = !sniper || room.nightActions.sniperSubmitted;

    // Fast-forward only if all active roles are bots or all humans have submitted their night duties
    const aliveHumansWithNightRole = room.players.filter(
      (p) =>
        p.alive &&
        !p.isBot &&
        (p.id === duties.killerId ||
          p.id === duties.silencerId ||
          p.role === 'doctor' ||
          p.role === 'detective' ||
          (p.role === 'sniper' && room.sniperAmmo > 0)),
    );

    if (
      aliveHumansWithNightRole.length > 0 &&
      killDone &&
      silenceDone &&
      docDone &&
      detDone &&
      sniperDone
    ) {
      room.phaseEndsAt = Math.min(room.phaseEndsAt, Date.now() + 1800);
    }
  }

  private resolveNightAndEnterDawn(room: RoomInternal): void {
    const result = resolveNightActions({
      round: room.round,
      players: room.players,
      actions: room.nightActions,
      doctorSelfProtectStreak: room.doctorSelfProtectStreak,
      sniperAmmo: room.sniperAmmo,
    });

    room.doctorSelfProtectStreak = result.nextDoctorSelfProtectStreak;
    room.sniperAmmo = result.nextSniperAmmo;

    if (result.detectiveResult) {
      room.detectiveHistory.push(result.detectiveResult);
    }

    for (const elim of result.eliminated) {
      const p = room.players.find((pl) => pl.id === elim.playerId);
      if (p) {
        p.alive = false;
        p.revealedRole = elim.role;
      }
    }

    let silencedPlayerName: string | null = null;
    if (result.silencedPlayerId) {
      const sp = room.players.find((p) => p.id === result.silencedPlayerId);
      if (sp && sp.alive) {
        sp.silenced = true;
        silencedPlayerName = sp.name;
      }
    }

    room.lastDawnSummary = {
      eliminated: result.eliminated,
      savedByDoctor: result.savedByDoctor,
      silencedPlayerId: result.silencedPlayerId,
      silencedPlayerName,
    };

    room.pendingAvengerId = result.triggeredAvengerId;
    room.avengerReturnTo = 'day_discussion';

    // Gather living players back to central table chairs
    for (const p of room.players) {
      if (p.alive) {
        const chair = getChairPosition(p.seatIndex, 14);
        p.position = { x: chair.x, y: 0, z: chair.z };
        p.yaw = chair.yawToCenter;
        p.inHouse = false;
      }
    }

    if (result.eliminated.length === 0) {
      this.addSystemMessage(
        room,
        result.savedByDoctor
          ? 'أشرق الفجر — نجحت حماية الطبيب ولم يسقط أحد الليلة!'
          : 'أشرق الفجر — ليلة هادئة دون ضحايا.',
      );
    } else {
      const names = result.eliminated
        .map((e) => `${e.playerName} (${ROLES_META[e.role].nameAr})`)
        .join('، ');
      this.addSystemMessage(room, `أشرق الفجر على فاجعة: خرج ${names}.`);
    }

    if (silencedPlayerName) {
      this.addSystemMessage(room, `تم تسكيت ${silencedPlayerName} لهذه الجولة.`);
    }

    this.setPhase(room, 'dawn', 6);
  }

  private checkWinOrEnterDay(room: RoomInternal): void {
    const win = checkWinCondition(room.players);
    if (win.winner) {
      room.winner = win.winner;
      room.winReasonAr = win.reasonAr;
      this.revealAllRolesAtEnd(room);
      this.setPhase(room, 'ended', 0);
      return;
    }

    room.skipDiscussionVoters.clear();
    this.addSystemMessage(room, `بدأ نقاش النهار (${room.round}) — دقيقتان للنقاش.`);
    this.setPhase(room, 'day_discussion', room.settings.discussionDurationSec);
  }

  private enterDayVote(room: RoomInternal): void {
    room.votes = {};
    room.botVotePlanned = false;
    this.addSystemMessage(room, 'انتهى النقاش — بدأ التصويت السري!');
    this.setPhase(room, 'day_vote', 30);
  }

  private advanceFromDayVote(room: RoomInternal): void {
    const tally = tallyVotes(room.players, room.votes);
    room.lastTally = tally;

    if (!tally.eliminatedId) {
      if (tally.tie) {
        this.addSystemMessage(room, 'تعادلت الأصوات في القمة — لا يخرج أحد اليوم.');
      } else {
        this.addSystemMessage(room, 'تفوق خيار «تخطي» — لا يخرج أحد اليوم.');
      }
      this.setPhase(room, 'day_verdict', 5);
      return;
    }

    room.accusedId = tally.eliminatedId;
    const accused = room.players.find((p) => p.id === tally.eliminatedId);
    this.addSystemMessage(
      room,
      `حصل ${accused?.name} على أعلى الأصوات (${tally.topCandidateVotes}) — لديه دقيقة واحدة للتبرير.`,
    );
    this.setPhase(room, 'day_defense', room.settings.defenseDurationSec);
  }

  private finalizeDayVote(room: RoomInternal): void {
    const tally = tallyVotes(room.players, room.votes);
    room.lastTally = tally;

    if (!tally.eliminatedId) {
      if (tally.tie) {
        this.addSystemMessage(room, 'انتهى التصويت بتعادل — لا يخرج أحد ويحل الليل.');
      } else {
        this.addSystemMessage(room, 'غلب خيار «تخطي» — لا يخرج أحد ويحل الليل.');
      }
      this.setPhase(room, 'day_verdict', 5);
      return;
    }

    const eliminated = room.players.find((p) => p.id === tally.eliminatedId);
    if (eliminated && eliminated.role) {
      eliminated.alive = false;
      eliminated.revealedRole = eliminated.role;
      this.addSystemMessage(
        room,
        `قررت القرية إخراج ${eliminated.name} — كان دوره: ${ROLES_META[eliminated.role].nameAr}.`,
      );

      if (eliminated.role === 'avenger') {
        room.pendingAvengerId = eliminated.id;
        room.avengerReturnTo = 'night';
      }
    }

    this.setPhase(room, 'day_verdict', 5);
  }

  private afterAvengerResolved(room: RoomInternal): void {
    const win = checkWinCondition(room.players);
    if (win.winner) {
      room.winner = win.winner;
      room.winReasonAr = win.reasonAr;
      this.revealAllRolesAtEnd(room);
      this.setPhase(room, 'ended', 0);
      return;
    }

    if (room.avengerReturnTo === 'day_discussion') {
      this.checkWinOrEnterDay(room);
    } else {
      this.checkWinOrEnterNight(room);
    }
  }

  private checkWinOrEnterNight(room: RoomInternal): void {
    const win = checkWinCondition(room.players);
    if (win.winner) {
      room.winner = win.winner;
      room.winReasonAr = win.reasonAr;
      this.revealAllRolesAtEnd(room);
      this.setPhase(room, 'ended', 0);
      return;
    }

    room.round += 1;
    this.enterNight(room);
  }

  private revealAllRolesAtEnd(room: RoomInternal): void {
    for (const p of room.players) {
      if (p.role) p.revealedRole = p.role;
    }
  }

  private runBotNightActions(room: RoomInternal): void {
    const alive = room.players.filter((p) => p.alive);
    const nonMafiaAlive = alive.filter((p) => p.role && ROLES_META[p.role].team !== 'mafia');
    const duties = getMafiaDutyHolders(room.players, room.hasSilencerInMatch);

    if (duties.killerId) {
      const killer = room.players.find((p) => p.id === duties.killerId);
      if (killer?.isBot && nonMafiaAlive.length > 0) {
        const pick = nonMafiaAlive[Math.floor(Math.random() * nonMafiaAlive.length)];
        room.nightActions.mafiaKillTargetId = pick.id;
        room.nightActions.mafiaSubmitted = true;
      }
    }

    if (duties.silencerId) {
      const silencer = room.players.find((p) => p.id === duties.silencerId);
      if (silencer?.isBot && nonMafiaAlive.length > 0) {
        const pick = nonMafiaAlive[Math.floor(Math.random() * nonMafiaAlive.length)];
        room.nightActions.mafiaSilenceTargetId = pick.id;
        room.nightActions.mafiaSubmitted = true;
      }
    }

    const doc = alive.find((p) => p.role === 'doctor');
    if (doc?.isBot) {
      const candidates = alive.filter(
        (p) => p.id !== doc.id || room.doctorSelfProtectStreak < 2,
      );
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        room.nightActions.doctorProtectTargetId = pick.id;
        room.nightActions.doctorSubmitted = true;
      }
    }

    const det = alive.find((p) => p.role === 'detective');
    if (det?.isBot) {
      const candidates = alive.filter((p) => p.id !== det.id);
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        room.nightActions.detectiveInspectTargetId = pick.id;
        room.nightActions.detectiveSubmitted = true;
      }
    }

    const sniper = alive.find((p) => p.role === 'sniper');
    if (sniper?.isBot && room.sniperAmmo > 0) {
      // Bot sniper holds early and fires occasionally
      if (room.round >= 2 && Math.random() < 0.45) {
        const candidates = alive.filter((p) => p.id !== sniper.id);
        if (candidates.length > 0) {
          room.nightActions.sniperShotTargetId =
            candidates[Math.floor(Math.random() * candidates.length)].id;
        }
      }
      room.nightActions.sniperSubmitted = true;
    }
  }

  private runBotVotes(room: RoomInternal): void {
    const alive = room.players.filter((p) => p.alive);
    for (const bot of alive) {
      if (!bot.isBot) continue;
      if (room.phase === 'day_revote' && room.accusedId) {
        const isMafiaBot = bot.role && ROLES_META[bot.role].team === 'mafia';
        const accusedIsMafia =
          room.players.find((p) => p.id === room.accusedId)?.role &&
          ROLES_META[room.players.find((p) => p.id === room.accusedId)!.role!].team === 'mafia';

        if (isMafiaBot && accusedIsMafia) {
          room.votes[bot.id] = 'skip';
        } else {
          room.votes[bot.id] = Math.random() < 0.65 ? room.accusedId : 'skip';
        }
      } else {
        // Initial vote: mix of skip and suspecting someone else
        if (Math.random() < 0.4) {
          room.votes[bot.id] = 'skip';
        } else {
          const others = alive.filter((p) => p.id !== bot.id);
          if (others.length > 0) {
            room.votes[bot.id] = others[Math.floor(Math.random() * others.length)].id;
          } else {
            room.votes[bot.id] = 'skip';
          }
        }
      }
    }
  }

  private handleBotAvengerIfNeeded(room: RoomInternal): void {
    if (!room.pendingAvengerId) return;
    const avenger = room.players.find((p) => p.id === room.pendingAvengerId);
    if (!avenger?.isBot) return;
    const alive = room.players.filter((p) => p.alive);
    if (alive.length > 0) {
      const pick = alive[Math.floor(Math.random() * alive.length)];
      this.submitAvengerPick(avenger.id, pick.id);
    }
  }

  private setPhase(room: RoomInternal, phase: GamePhase, durationSec: number): void {
    room.phase = phase;
    room.phaseEndsAt = durationSec > 0 ? Date.now() + durationSec * 1000 : 0;
  }

  private freshNightActions(): NightActionsState {
    return {
      mafiaKillTargetId: null,
      mafiaSilenceTargetId: null,
      doctorProtectTargetId: null,
      detectiveInspectTargetId: null,
      sniperShotTargetId: null,
      mafiaSubmitted: false,
      doctorSubmitted: false,
      detectiveSubmitted: false,
      sniperSubmitted: false,
    };
  }

  private findNextSeatIndex(room: RoomInternal): number {
    const used = new Set(room.players.map((p) => p.seatIndex));
    for (let i = 0; i < 14; i++) {
      if (!used.has(i)) return i;
    }
    return room.players.length % 14;
  }

  private addSystemMessage(room: RoomInternal, text: string): void {
    room.chat.push({
      id: generateId('sys'),
      senderId: 'system',
      senderName: 'الراوي',
      text,
      timestamp: Date.now(),
      channel: 'system',
    });
    if (room.chat.length > 80) room.chat.shift();
  }
}

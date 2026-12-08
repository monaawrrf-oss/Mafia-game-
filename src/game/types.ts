export type RoleId =
  | 'mafia_boss'
  | 'mafia_silencer'
  | 'mafia_regular'
  | 'doctor'
  | 'detective'
  | 'sniper'
  | 'mayor'
  | 'avenger'
  | 'citizen';

export type Team = 'mafia' | 'town';

export type GamePhase =
  | 'lobby'
  | 'role_reveal'
  | 'night'
  | 'dawn'
  | 'avenger_pick'
  | 'day_discussion'
  | 'day_vote'
  | 'day_defense'
  | 'day_revote'
  | 'day_verdict'
  | 'ended';

export type NightSubStep = 'mafia' | 'doctor' | 'detective' | 'sniper' | 'resolving';

export interface RoleMeta {
  id: RoleId;
  nameAr: string;
  team: Team;
  shortDescAr: string;
  nightOrder: number | null; // 1 = Mafia, 2 = Doctor, 3 = Detective, 4 = Sniper
  unique: boolean;
  accentHex: string;
}

export type RoleRosterConfig = Record<RoleId, number>;

export interface RoomSettings {
  maxPlayers: number; // 5..14
  roles: RoleRosterConfig;
  fillWithBots: boolean;
  nightDurationSec: number; // default 60
  discussionDurationSec: number; // default 120
  defenseDurationSec: number; // default 60
  revoteDurationSec: number; // default 15
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerState {
  id: string;
  name: string;
  seatIndex: number; // 0..13 house & chair index
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  alive: boolean;
  role?: RoleId; // Only populated for self, dead revealed players, or end of game
  revealedRole?: RoleId; // Publicly revealed upon death or Mayor card reveal
  mayorRevealed: boolean;
  silenced: boolean; // Silenced for current day round
  position: Vec3;
  yaw: number;
  inHouse: boolean;
  micMuted: boolean;
}

export interface DetectiveResult {
  round: number;
  targetId: string;
  targetName: string;
  isMafia: boolean;
}

export interface NightActionsState {
  mafiaKillTargetId: string | null;
  mafiaSilenceTargetId: string | null;
  doctorProtectTargetId: string | null;
  detectiveInspectTargetId: string | null;
  sniperShotTargetId: string | null;
  mafiaSubmitted: boolean;
  doctorSubmitted: boolean;
  detectiveSubmitted: boolean;
  sniperSubmitted: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  channel: 'public' | 'mafia' | 'system';
}

export interface VoteTallyResult {
  counts: Record<string, number>;
  skipVotes: number;
  eliminatedId: string | null;
  tie: boolean;
  beatBySkip: boolean;
  topCandidateId: string | null;
  topCandidateVotes: number;
}

export interface EliminationRecord {
  playerId: string;
  playerName: string;
  role: RoleId;
  reason: 'mafia_kill' | 'sniper_shot' | 'sniper_backfire' | 'day_vote' | 'avenger_revenge';
  round: number;
}

export interface GameSnapshot {
  roomCode: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number; // epoch ms
  phaseRemainingSec: number;
  settings: RoomSettings;
  players: PlayerState[];
  selfId: string;
  selfRole: RoleId | null;
  selfTeam: Team | null;
  mafiaTeammates: { id: string; name: string; role: RoleId; alive: boolean }[];
  sniperAmmo: number;
  doctorSelfProtectStreak: number;
  detectiveHistory: DetectiveResult[];
  nightSubmitted: {
    mafiaKill: boolean;
    mafiaSilence: boolean;
    doctor: boolean;
    detective: boolean;
    sniper: boolean;
  };
  nightDraft: {
    mafiaKillTargetId: string | null;
    mafiaSilenceTargetId: string | null;
    doctorProtectTargetId: string | null;
    detectiveInspectTargetId: string | null;
    sniperShotTargetId: string | null;
  };
  mafiaCanKillId: string | null;
  mafiaCanSilenceId: string | null;
  votes: Record<string, string>; // voterId -> targetId | 'skip' (only revealed during verdict or self vote)
  selfVote: string | null;
  accusedId: string | null;
  lastTally: VoteTallyResult | null;
  pendingAvengerId: string | null;
  lastDawnSummary: {
    eliminated: EliminationRecord[];
    savedByDoctor: boolean;
    silencedPlayerId: string | null;
    silencedPlayerName: string | null;
  } | null;
  winner: Team | null;
  winReasonAr: string | null;
  chat: ChatMessage[];
}

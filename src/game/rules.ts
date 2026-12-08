import { ROLES_META } from './roles';
import type {
  DetectiveResult,
  EliminationRecord,
  NightActionsState,
  PlayerState,
  RoleId,
  Team,
  VoteTallyResult,
} from './types';

export interface MafiaDutyHolders {
  killerId: string | null;
  silencerId: string | null;
}

/**
 * Determines who executes Kill and Silence among living Mafia members according to exact rules:
 * - Mafia Boss executes Kill; Silencer executes Silence; Regular accompanies.
 * - If Mafia Boss is out, Silencer inherits both Kill and Silence.
 * - If both Mafia Boss and Silencer are out, Regular Mafia inherits Kill (and Silence if Silencer was in the match).
 * - In custom matches without Silencer, Regular Mafia executes Kill if Boss is absent/dead.
 */
export function getMafiaDutyHolders(
  players: Pick<PlayerState, 'id' | 'alive' | 'role'>[],
  hasSilencerInMatch: boolean,
): MafiaDutyHolders {
  const aliveMafia = players.filter(
    (p) => p.alive && p.role && ROLES_META[p.role].team === 'mafia',
  );
  if (aliveMafia.length === 0) {
    return { killerId: null, silencerId: null };
  }

  const boss = aliveMafia.find((p) => p.role === 'mafia_boss') || null;
  const silencer = aliveMafia.find((p) => p.role === 'mafia_silencer') || null;
  const regular = aliveMafia.find((p) => p.role === 'mafia_regular') || null;

  if (boss) {
    return {
      killerId: boss.id,
      silencerId: silencer ? silencer.id : null,
    };
  }

  if (silencer) {
    return {
      killerId: silencer.id,
      silencerId: silencer.id,
    };
  }

  if (regular) {
    return {
      killerId: regular.id,
      silencerId: hasSilencerInMatch ? regular.id : null,
    };
  }

  return { killerId: null, silencerId: null };
}

export interface NightResolutionInput {
  round: number;
  players: PlayerState[];
  actions: NightActionsState;
  doctorSelfProtectStreak: number;
  sniperAmmo: number;
}

export interface NightResolutionOutput {
  eliminated: EliminationRecord[];
  savedByDoctor: boolean;
  silencedPlayerId: string | null;
  detectiveResult: DetectiveResult | null;
  nextDoctorSelfProtectStreak: number;
  nextSniperAmmo: number;
  triggeredAvengerId: string | null;
}

/**
 * Resolves Night actions strictly in order:
 * 1. Mafia (Kill + Silence)
 * 2. Doctor (Protect — blocks Mafia Kill if same target; max 2 consecutive self-protects)
 * 3. Detective (Investigate — inspects true allegiance)
 * 4. Town Sniper (1 bullet total — kills Mafia alone, or kills Town target + Sniper together)
 */
export function resolveNightActions(input: NightResolutionInput): NightResolutionOutput {
  const { round, players, actions, doctorSelfProtectStreak, sniperAmmo } = input;
  const byId = new Map(players.map((p) => [p.id, p]));

  const doctor = players.find((p) => p.alive && p.role === 'doctor') || null;
  const detective = players.find((p) => p.alive && p.role === 'detective') || null;
  const sniper = players.find((p) => p.alive && p.role === 'sniper') || null;

  // 1. Mafia
  const rawKillTarget =
    actions.mafiaKillTargetId && byId.get(actions.mafiaKillTargetId)?.alive
      ? actions.mafiaKillTargetId
      : null;

  const rawSilenceTarget =
    actions.mafiaSilenceTargetId && byId.get(actions.mafiaSilenceTargetId)?.alive
      ? actions.mafiaSilenceTargetId
      : null;

  // 2. Doctor (validate self-protect 2-night consecutive limit)
  let validDoctorTarget: string | null = null;
  let nextDoctorSelfProtectStreak = 0;
  if (doctor && actions.doctorProtectTargetId) {
    const docTarget = byId.get(actions.doctorProtectTargetId);
    if (docTarget && docTarget.alive) {
      if (docTarget.id === doctor.id) {
        if (doctorSelfProtectStreak < 2) {
          validDoctorTarget = docTarget.id;
          nextDoctorSelfProtectStreak = doctorSelfProtectStreak + 1;
        } else {
          validDoctorTarget = null;
          nextDoctorSelfProtectStreak = doctorSelfProtectStreak;
        }
      } else {
        validDoctorTarget = docTarget.id;
        nextDoctorSelfProtectStreak = 0;
      }
    }
  }

  const eliminated: EliminationRecord[] = [];
  const deadIds = new Set<string>();
  let savedByDoctor = false;

  if (rawKillTarget) {
    if (validDoctorTarget === rawKillTarget) {
      savedByDoctor = true;
    } else {
      const target = byId.get(rawKillTarget)!;
      if (target.role) {
        deadIds.add(target.id);
        eliminated.push({
          playerId: target.id,
          playerName: target.name,
          role: target.role,
          reason: 'mafia_kill',
          round,
        });
      }
    }
  }

  // 3. Detective
  let detectiveResult: DetectiveResult | null = null;
  if (detective && actions.detectiveInspectTargetId) {
    const inspected = byId.get(actions.detectiveInspectTargetId);
    if (inspected && inspected.role) {
      detectiveResult = {
        round,
        targetId: inspected.id,
        targetName: inspected.name,
        isMafia: ROLES_META[inspected.role].team === 'mafia',
      };
    }
  }

  // 4. Town Sniper
  let nextSniperAmmo = sniperAmmo;
  if (sniper && sniperAmmo > 0 && actions.sniperShotTargetId) {
    const shotTarget = byId.get(actions.sniperShotTargetId);
    if (shotTarget && shotTarget.alive && shotTarget.role) {
      nextSniperAmmo = 0;
      const targetTeam = ROLES_META[shotTarget.role].team;
      if (targetTeam === 'mafia') {
        if (!deadIds.has(shotTarget.id)) {
          deadIds.add(shotTarget.id);
          eliminated.push({
            playerId: shotTarget.id,
            playerName: shotTarget.name,
            role: shotTarget.role,
            reason: 'sniper_shot',
            round,
          });
        }
      } else {
        // Shot a Town player -> BOTH target and Sniper die
        if (!deadIds.has(shotTarget.id)) {
          deadIds.add(shotTarget.id);
          eliminated.push({
            playerId: shotTarget.id,
            playerName: shotTarget.name,
            role: shotTarget.role,
            reason: 'sniper_shot',
            round,
          });
        }
        if (!deadIds.has(sniper.id)) {
          deadIds.add(sniper.id);
          eliminated.push({
            playerId: sniper.id,
            playerName: sniper.name,
            role: 'sniper',
            reason: 'sniper_backfire',
            round,
          });
        }
      }
    }
  }

  const silencedPlayerId =
    rawSilenceTarget && !deadIds.has(rawSilenceTarget) ? rawSilenceTarget : null;

  const avengerDeath = eliminated.find((e) => e.role === 'avenger') || null;

  return {
    eliminated,
    savedByDoctor,
    silencedPlayerId,
    detectiveResult,
    nextDoctorSelfProtectStreak,
    nextSniperAmmo,
    triggeredAvengerId: avengerDeath ? avengerDeath.playerId : null,
  };
}

/**
 * Tallies votes with Mayor 3-vote weight when revealed, strict Skip dominance, and tie protection:
 * - Ties among top players -> no elimination
 * - Top candidate votes <= Skip votes -> no elimination
 * - Single candidate strictly > all others AND strictly > Skip -> eliminated/accused
 */
export function tallyVotes(
  players: Pick<PlayerState, 'id' | 'alive' | 'role' | 'mayorRevealed'>[],
  votes: Record<string, string>,
): VoteTallyResult {
  const byId = new Map(players.map((p) => [p.id, p]));
  const counts: Record<string, number> = {};
  let skipVotes = 0;

  for (const voter of players) {
    if (!voter.alive) continue;
    const choice = votes[voter.id] || 'skip';
    const weight = voter.role === 'mayor' && voter.mayorRevealed ? 3 : 1;

    if (choice === 'skip') {
      skipVotes += weight;
    } else {
      const target = byId.get(choice);
      if (target && target.alive) {
        counts[choice] = (counts[choice] || 0) + weight;
      } else {
        skipVotes += weight;
      }
    }
  }

  let topVotes = 0;
  let topCandidates: string[] = [];

  for (const [candidateId, voteTotal] of Object.entries(counts)) {
    if (voteTotal > topVotes) {
      topVotes = voteTotal;
      topCandidates = [candidateId];
    } else if (voteTotal === topVotes) {
      topCandidates.push(candidateId);
    }
  }

  if (topCandidates.length === 0) {
    return {
      counts,
      skipVotes,
      eliminatedId: null,
      tie: false,
      beatBySkip: true,
      topCandidateId: null,
      topCandidateVotes: 0,
    };
  }

  if (topCandidates.length > 1) {
    return {
      counts,
      skipVotes,
      eliminatedId: null,
      tie: true,
      beatBySkip: false,
      topCandidateId: null,
      topCandidateVotes: topVotes,
    };
  }

  const singleTopId = topCandidates[0];
  if (topVotes <= skipVotes) {
    return {
      counts,
      skipVotes,
      eliminatedId: null,
      tie: false,
      beatBySkip: true,
      topCandidateId: singleTopId,
      topCandidateVotes: topVotes,
    };
  }

  return {
    counts,
    skipVotes,
    eliminatedId: singleTopId,
    tie: false,
    beatBySkip: false,
    topCandidateId: singleTopId,
    topCandidateVotes: topVotes,
  };
}

export interface WinCheckResult {
  winner: Team | null;
  reasonAr: string | null;
}

/**
 * Exact user-defined win conditions:
 * - Town wins if all Mafia members are eliminated (aliveMafia === 0).
 * - Mafia wins if 3 (or fewer) players remain and at least 1 of them is Mafia.
 */
export function checkWinCondition(
  players: Pick<PlayerState, 'alive' | 'role'>[],
): WinCheckResult {
  const alive = players.filter((p) => p.alive);
  const aliveMafia = alive.filter(
    (p) => p.role && ROLES_META[p.role].team === 'mafia',
  ).length;
  const aliveTown = alive.length - aliveMafia;

  if (aliveMafia === 0) {
    return {
      winner: 'town',
      reasonAr: 'تم القضاء على جميع أفراد المافيا بنجاح — فاز الصالحون!',
    };
  }

  if (alive.length <= 3 && aliveMafia >= 1) {
    return {
      winner: 'mafia',
      reasonAr: 'بقي ثلاثة لاعبين فقط وبينهم مافيا — انتصرت المافيا!',
    };
  }

  if (aliveTown === 0 && aliveMafia >= 1) {
    return {
      winner: 'mafia',
      reasonAr: 'لم يبقَ أي لاعب صالح في القرية — انتصرت المافيا!',
    };
  }

  return { winner: null, reasonAr: null };
}

export function getHousePosition(seatIndex: number, totalHouses = 14, radius = 23): {
  x: number;
  z: number;
  yawToCenter: number;
} {
  const angle = (seatIndex / totalHouses) * Math.PI * 2 - Math.PI / 2;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const yawToCenter = Math.atan2(-x, -z);
  return { x, z, yawToCenter };
}

export function getChairPosition(seatIndex: number, totalChairs = 14, radius = 4.6): {
  x: number;
  z: number;
  yawToCenter: number;
} {
  const angle = (seatIndex / totalChairs) * Math.PI * 2 - Math.PI / 2;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const yawToCenter = Math.atan2(-x, -z);
  return { x, z, yawToCenter };
}

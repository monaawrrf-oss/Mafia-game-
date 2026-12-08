import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkWinCondition,
  getMafiaDutyHolders,
  resolveNightActions,
  tallyVotes,
} from './rules';
import { createDefault14Roster, createPreset7Roster, validateRoster } from './roles';
import type { NightActionsState, PlayerState, RoleId } from './types';

function makePlayer(
  id: string,
  role: RoleId,
  alive = true,
  mayorRevealed = false,
): PlayerState {
  return {
    id,
    name: id,
    seatIndex: 0,
    isHost: false,
    isBot: false,
    connected: true,
    alive,
    role,
    mayorRevealed,
    silenced: false,
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
    inHouse: false,
    micMuted: false,
  };
}

function emptyNightActions(overrides: Partial<NightActionsState> = {}): NightActionsState {
  return {
    mafiaKillTargetId: null,
    mafiaSilenceTargetId: null,
    doctorProtectTargetId: null,
    detectiveInspectTargetId: null,
    sniperShotTargetId: null,
    mafiaSubmitted: true,
    doctorSubmitted: true,
    detectiveSubmitted: true,
    sniperSubmitted: true,
    ...overrides,
  };
}

test('Roster validation enforces 14-player default, 7-player preset, and blocks 0 Mafia', () => {
  const v14 = validateRoster(14, createDefault14Roster());
  assert.equal(v14.valid, true);
  assert.equal(v14.mafiaCount, 3);
  assert.equal(v14.townCount, 11);

  const v7 = validateRoster(7, createPreset7Roster());
  assert.equal(v7.valid, true);
  assert.equal(v7.mafiaCount, 1);
  assert.equal(v7.townCount, 6);

  const zeroMafia = { ...createPreset7Roster(), mafia_regular: 0, citizen: 6 };
  const vZero = validateRoster(7, zeroMafia);
  assert.equal(vZero.valid, false);
});

test('Mafia succession transfers Kill & Silence from Boss -> Silencer -> Regular', () => {
  const allAlive = [
    makePlayer('boss', 'mafia_boss', true),
    makePlayer('silencer', 'mafia_silencer', true),
    makePlayer('reg', 'mafia_regular', true),
  ];
  assert.deepEqual(getMafiaDutyHolders(allAlive, true), {
    killerId: 'boss',
    silencerId: 'silencer',
  });

  // Boss eliminated -> Silencer takes both Kill & Silence
  const bossDead = [
    makePlayer('boss', 'mafia_boss', false),
    makePlayer('silencer', 'mafia_silencer', true),
    makePlayer('reg', 'mafia_regular', true),
  ];
  assert.deepEqual(getMafiaDutyHolders(bossDead, true), {
    killerId: 'silencer',
    silencerId: 'silencer',
  });

  // Boss & Silencer eliminated -> Regular takes both Kill & Silence
  const bothDead = [
    makePlayer('boss', 'mafia_boss', false),
    makePlayer('silencer', 'mafia_silencer', false),
    makePlayer('reg', 'mafia_regular', true),
  ];
  assert.deepEqual(getMafiaDutyHolders(bothDead, true), {
    killerId: 'reg',
    silencerId: 'reg',
  });

  // Custom game without Silencer -> Regular kills, no silence
  const customNoSilencer = [makePlayer('reg', 'mafia_regular', true)];
  assert.deepEqual(getMafiaDutyHolders(customNoSilencer, false), {
    killerId: 'reg',
    silencerId: null,
  });
});

test('Doctor saves Mafia target and can self-protect up to 2 consecutive nights', () => {
  const players = [
    makePlayer('boss', 'mafia_boss'),
    makePlayer('doc', 'doctor'),
    makePlayer('det', 'detective'),
  ];

  // Night 1: Doctor protects self, Mafia targets Doctor -> saved!
  const n1 = resolveNightActions({
    round: 1,
    players,
    actions: emptyNightActions({
      mafiaKillTargetId: 'doc',
      doctorProtectTargetId: 'doc',
    }),
    doctorSelfProtectStreak: 0,
    sniperAmmo: 1,
  });
  assert.equal(n1.savedByDoctor, true);
  assert.equal(n1.eliminated.length, 0);
  assert.equal(n1.nextDoctorSelfProtectStreak, 1);

  // Night 2: Doctor protects self second consecutive night -> allowed and saved!
  const n2 = resolveNightActions({
    round: 2,
    players,
    actions: emptyNightActions({
      mafiaKillTargetId: 'doc',
      doctorProtectTargetId: 'doc',
    }),
    doctorSelfProtectStreak: n1.nextDoctorSelfProtectStreak,
    sniperAmmo: 1,
  });
  assert.equal(n2.savedByDoctor, true);
  assert.equal(n2.eliminated.length, 0);
  assert.equal(n2.nextDoctorSelfProtectStreak, 2);

  // Night 3: 3rd consecutive self-protect is blocked -> Doctor dies if Mafia targets them
  const n3 = resolveNightActions({
    round: 3,
    players,
    actions: emptyNightActions({
      mafiaKillTargetId: 'doc',
      doctorProtectTargetId: 'doc',
    }),
    doctorSelfProtectStreak: n2.nextDoctorSelfProtectStreak,
    sniperAmmo: 1,
  });
  assert.equal(n3.savedByDoctor, false);
  assert.equal(n3.eliminated.length, 1);
  assert.equal(n3.eliminated[0].playerId, 'doc');
});

test('Detective receives secret alignment & Sniper kills Mafia alone or dies with Town target', () => {
  const players = [
    makePlayer('boss', 'mafia_boss'),
    makePlayer('det', 'detective'),
    makePlayer('sniper', 'sniper'),
    makePlayer('cit', 'citizen'),
  ];

  // Detective inspects boss + Sniper shoots boss
  const resMafia = resolveNightActions({
    round: 1,
    players,
    actions: emptyNightActions({
      detectiveInspectTargetId: 'boss',
      sniperShotTargetId: 'boss',
    }),
    doctorSelfProtectStreak: 0,
    sniperAmmo: 1,
  });
  assert.equal(resMafia.detectiveResult?.isMafia, true);
  assert.equal(resMafia.nextSniperAmmo, 0);
  assert.deepEqual(
    resMafia.eliminated.map((e) => e.playerId),
    ['boss'],
  );

  // Sniper shoots Town citizen -> BOTH die
  const resTown = resolveNightActions({
    round: 2,
    players,
    actions: emptyNightActions({
      sniperShotTargetId: 'cit',
    }),
    doctorSelfProtectStreak: 0,
    sniperAmmo: 1,
  });
  assert.deepEqual(
    resTown.eliminated.map((e) => e.playerId).sort(),
    ['cit', 'sniper'],
  );
});

test('Voting honors Mayor 3x weight, Skip majority/tie, and player-vs-player tie', () => {
  const players = [
    makePlayer('mayor', 'mayor', true, true),
    makePlayer('bilal', 'citizen', true),
    makePlayer('ahmed', 'citizen', true),
    makePlayer('salem', 'mafia_boss', true),
    makePlayer('omar', 'citizen', true),
  ];

  // Case 1: 1 vote on bilal, 4 skips -> bilal survives
  const skipWins = tallyVotes(players, {
    mayor: 'skip',
    bilal: 'skip',
    ahmed: 'bilal',
    salem: 'skip',
    omar: 'skip',
  });
  assert.equal(skipWins.eliminatedId, null);
  assert.equal(skipWins.beatBySkip, true);

  // Case 2: Tie between bilal (3 votes via Mayor) and ahmed (3 votes via 3 players) -> no one eliminated
  const tiePlayers = tallyVotes(
    [...players, makePlayer('extra', 'citizen', true)],
    {
      mayor: 'bilal', // 3 votes
      bilal: 'ahmed',
      ahmed: 'skip',
      salem: 'ahmed',
      omar: 'ahmed',
      extra: 'skip',
    },
  );
  assert.equal(tiePlayers.eliminatedId, null);
  assert.equal(tiePlayers.tie, true);

  // Case 3: Tie between bilal (3) and skip (3) -> no one eliminated
  const tieSkip = tallyVotes(players, {
    mayor: 'bilal', // 3 votes
    bilal: 'skip',
    ahmed: 'skip',
    salem: 'skip',
    omar: 'bilal', // wait: let's make skip = 3 and bilal = 3 -> omit omar or use 4 players
  });
  assert.equal(tieSkip.counts['bilal'], 4);
  assert.equal(tieSkip.eliminatedId, 'bilal');

  const exactTieSkip = tallyVotes(
    [
      makePlayer('mayor', 'mayor', true, true),
      makePlayer('a', 'citizen', true),
      makePlayer('b', 'citizen', true),
      makePlayer('c', 'mafia_boss', true),
    ],
    {
      mayor: 'c', // 3 votes
      a: 'skip',
      b: 'skip',
      c: 'skip', // 3 skips
    },
  );
  assert.equal(exactTieSkip.eliminatedId, null);
  assert.equal(exactTieSkip.beatBySkip, true);
});

test('Win conditions match exact Mafia (3 left with >=1 Mafia) and Town (0 Mafia) rules', () => {
  // 4 alive with 1 Mafia -> game continues
  const fourAlive = [
    makePlayer('m', 'mafia_boss', true),
    makePlayer('c1', 'citizen', true),
    makePlayer('c2', 'citizen', true),
    makePlayer('c3', 'citizen', true),
  ];
  assert.equal(checkWinCondition(fourAlive).winner, null);

  // 3 alive with 1 Mafia -> Mafia wins
  const threeAlive = [
    makePlayer('m', 'mafia_boss', true),
    makePlayer('c1', 'citizen', true),
    makePlayer('c2', 'citizen', true),
    makePlayer('c3', 'citizen', false),
  ];
  assert.equal(checkWinCondition(threeAlive).winner, 'mafia');

  // 0 Mafia alive -> Town wins
  const zeroMafia = [
    makePlayer('m', 'mafia_boss', false),
    makePlayer('c1', 'citizen', true),
    makePlayer('c2', 'citizen', true),
  ];
  assert.equal(checkWinCondition(zeroMafia).winner, 'town');
});

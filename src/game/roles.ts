import type { RoleId, RoleMeta, RoleRosterConfig, RoomSettings } from './types';

export const ROLES_META: Record<RoleId, RoleMeta> = {
  mafia_boss: {
    id: 'mafia_boss',
    nameAr: 'زعيم المافيا',
    team: 'mafia',
    shortDescAr: 'يقود المافيا ليلًا وينفذ عملية القتل.',
    nightOrder: 1,
    unique: true,
    accentHex: '#C83E3B',
  },
  mafia_silencer: {
    id: 'mafia_silencer',
    nameAr: 'مافيا التسكيت',
    team: 'mafia',
    shortDescAr: 'يمنع لاعبًا من الحديث نهارًا لجولة واحدة مع بقاء حقه في التصويت.',
    nightOrder: 1,
    unique: true,
    accentHex: '#9E3249',
  },
  mafia_regular: {
    id: 'mafia_regular',
    nameAr: 'مافيا عادي',
    team: 'mafia',
    shortDescAr: 'يرافق المافيا ليلًا، ويتولى المهام عند خروج الزعيم أو المسكّت.',
    nightOrder: 1,
    unique: false,
    accentHex: '#B3473D',
  },
  doctor: {
    id: 'doctor',
    nameAr: 'الطبيب',
    team: 'town',
    shortDescAr: 'يحمي لاعبًا واحدًا كل ليلة من القتل (يمكنه حماية نفسه ليلتين متتاليتين).',
    nightOrder: 2,
    unique: true,
    accentHex: '#3B9E7A',
  },
  detective: {
    id: 'detective',
    nameAr: 'المحقق',
    team: 'town',
    shortDescAr: 'يفحص لاعبًا كل ليلة لمعرفة إن كان من المافيا أم صالحًا.',
    nightOrder: 3,
    unique: true,
    accentHex: '#4A8FE7',
  },
  sniper: {
    id: 'sniper',
    nameAr: 'قناص الصالحين',
    team: 'town',
    shortDescAr: 'يملك طلقة واحدة طوال اللعبة؛ إن أصاب مافيا يخرج المافيا، وإن أصاب صالحًا يخرجان معًا.',
    nightOrder: 4,
    unique: true,
    accentHex: '#D4A359',
  },
  mayor: {
    id: 'mayor',
    nameAr: 'عمدة الصالحين',
    team: 'town',
    shortDescAr: 'عند كشف كرته نهارًا، يصبح صوته بثلاثة أصوات في التصويت.',
    nightOrder: null,
    unique: true,
    accentHex: '#E0B84C',
  },
  avenger: {
    id: 'avenger',
    nameAr: 'منتقم الصالح',
    team: 'town',
    shortDescAr: 'إذا مات أو خرج بالتصويت، يختار لاعبًا واحدًا ليخرج معه فورًا.',
    nightOrder: null,
    unique: true,
    accentHex: '#D97736',
  },
  citizen: {
    id: 'citizen',
    nameAr: 'مواطن صالح',
    team: 'town',
    shortDescAr: 'يشارك في النقاش وكشف المافيا والتصويت نهارًا.',
    nightOrder: null,
    unique: false,
    accentHex: '#8DA2B5',
  },
};

export const ALL_ROLE_IDS: RoleId[] = [
  'mafia_boss',
  'mafia_silencer',
  'mafia_regular',
  'doctor',
  'detective',
  'sniper',
  'mayor',
  'avenger',
  'citizen',
];

export function createDefault14Roster(): RoleRosterConfig {
  return {
    mafia_boss: 1,
    mafia_silencer: 1,
    mafia_regular: 1,
    doctor: 1,
    detective: 1,
    sniper: 1,
    mayor: 1,
    avenger: 1,
    citizen: 6,
  };
}

export function createPreset7Roster(): RoleRosterConfig {
  return {
    mafia_boss: 0,
    mafia_silencer: 0,
    mafia_regular: 1,
    doctor: 1,
    detective: 0,
    sniper: 0,
    mayor: 0,
    avenger: 0,
    citizen: 5,
  };
}

export function createRecommendedRoster(playerCount: number): RoleRosterConfig {
  const n = Math.max(5, Math.min(14, Math.round(playerCount)));
  if (n === 14) return createDefault14Roster();
  if (n === 7) return createPreset7Roster();

  const roster: RoleRosterConfig = {
    mafia_boss: 0,
    mafia_silencer: 0,
    mafia_regular: 0,
    doctor: 1,
    detective: 0,
    sniper: 0,
    mayor: 0,
    avenger: 0,
    citizen: 0,
  };

  if (n >= 11) {
    roster.mafia_boss = 1;
    roster.mafia_silencer = 1;
    roster.mafia_regular = 1;
  } else if (n >= 8) {
    roster.mafia_boss = 1;
    roster.mafia_silencer = 1;
  } else {
    roster.mafia_regular = 1;
  }

  if (n >= 6) roster.detective = 1;
  if (n >= 9) roster.sniper = 1;
  if (n >= 10) roster.mayor = 1;
  if (n >= 12) roster.avenger = 1;

  const assigned = Object.values(roster).reduce((a, b) => a + b, 0);
  roster.citizen = Math.max(0, n - assigned);
  return roster;
}

export function createDefaultSettings(): RoomSettings {
  return {
    maxPlayers: 14,
    roles: createDefault14Roster(),
    fillWithBots: true,
    nightDurationSec: 60,
    discussionDurationSec: 120,
    defenseDurationSec: 60,
    revoteDurationSec: 15,
  };
}

export interface RosterValidation {
  valid: boolean;
  errorAr: string | null;
  warningAr: string | null;
  totalAssigned: number;
  mafiaCount: number;
  townCount: number;
}

export function validateRoster(maxPlayers: number, roles: RoleRosterConfig): RosterValidation {
  const totalAssigned = ALL_ROLE_IDS.reduce((sum, id) => sum + (roles[id] || 0), 0);
  const mafiaCount =
    (roles.mafia_boss || 0) + (roles.mafia_silencer || 0) + (roles.mafia_regular || 0);
  const townCount = totalAssigned - mafiaCount;

  if (maxPlayers < 5 || maxPlayers > 14) {
    return {
      valid: false,
      errorAr: 'يجب أن يكون عدد اللاعبين بين 5 و 14 لاعبًا.',
      warningAr: null,
      totalAssigned,
      mafiaCount,
      townCount,
    };
  }

  if (totalAssigned !== maxPlayers) {
    return {
      valid: false,
      errorAr: `مجموع الأدوار (${totalAssigned}) يجب أن يساوي عدد اللاعبين (${maxPlayers}).`,
      warningAr: null,
      totalAssigned,
      mafiaCount,
      townCount,
    };
  }

  if (mafiaCount < 1) {
    return {
      valid: false,
      errorAr: 'لا يمكن بدء اللعبة بدون وجود فرد واحد على الأقل من المافيا.',
      warningAr: null,
      totalAssigned,
      mafiaCount,
      townCount,
    };
  }

  if (townCount <= mafiaCount) {
    return {
      valid: false,
      errorAr: 'عدد الصالحين يجب أن يكون أكبر من عدد المافيا.',
      warningAr: null,
      totalAssigned,
      mafiaCount,
      townCount,
    };
  }

  let warningAr: string | null = null;
  if (mafiaCount / maxPlayers > 0.34) {
    warningAr = 'تنبيه توازن: نسبة المافيا مرتفعة مقارنة بعدد اللاعبين.';
  } else if (maxPlayers >= 10 && mafiaCount === 1) {
    warningAr = 'تنبيه توازن: فرد مافيا واحد في مباراة كبيرة قد يجعل الفوز صعبًا عليه.';
  }

  return {
    valid: true,
    errorAr: null,
    warningAr,
    totalAssigned,
    mafiaCount,
    townCount,
  };
}

export function expandRosterToDeck(roles: RoleRosterConfig): RoleId[] {
  const deck: RoleId[] = [];
  for (const id of ALL_ROLE_IDS) {
    const count = roles[id] || 0;
    for (let i = 0; i < count; i++) {
      deck.push(id);
    }
  }
  return deck;
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

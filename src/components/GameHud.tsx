import React, { useState } from 'react';
import {
  Crosshair,
  Eye,
  HeartPulse,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Pause,
  Send,
  Shield,
  Skull,
  Sun,
  Volume2,
  VolumeX,
  Vote,
} from 'lucide-react';
import { ROLES_META } from '../game/roles';
import type { GamePhase, GameSnapshot } from '../game/types';
import type { JoystickInput } from '../three/VillageCanvas';
import { VirtualJoystick } from './VirtualJoystick';

interface GameHudProps {
  snapshot: GameSnapshot;
  paused: boolean;
  audioMuted: boolean;
  errorMsg: string | null;
  joystickRef: React.MutableRefObject<JoystickInput>;
  selectedHouseSeat: number | null;
  onClearHouseSelection: () => void;
  onToggleAudioMute: () => void;
  onTogglePause: () => void;
  onToggleMic: (muted: boolean) => void;
  onNightAction: (
    actionType:
      | 'mafia_kill'
      | 'mafia_silence'
      | 'doctor_protect'
      | 'detective_inspect'
      | 'sniper_shoot'
      | 'sniper_hold',
    targetId: string | null,
  ) => void;
  onRevealMayor: () => void;
  onVote: (targetId: string | 'skip') => void;
  onSkipDiscussion: () => void;
  onFinishDefense: () => void;
  onAvengerPick: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onPlayAgain: () => void;
  onExitToTitle: () => void;
}

function phaseLabelAr(phase: GamePhase, round: number): string {
  switch (phase) {
    case 'role_reveal':
      return 'توزيع الأدوار';
    case 'night':
      return `الليل ${round}`;
    case 'dawn':
      return `إشراقة الفجر ${round}`;
    case 'avenger_pick':
      return 'انتقام الصالح';
    case 'day_discussion':
      return `نقاش النهار ${round}`;
    case 'day_vote':
      return 'التصويت السري';
    case 'day_defense':
      return 'دقيقة التبرير';
    case 'day_revote':
      return 'مهلة تغيير الصوت';
    case 'day_verdict':
      return 'نتيجة التصويت';
    case 'ended':
      return 'نهاية المباراة';
    default:
      return 'القرية';
  }
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  snapshot,
  paused,
  audioMuted,
  errorMsg,
  joystickRef,
  selectedHouseSeat,
  onClearHouseSelection,
  onToggleAudioMute,
  onTogglePause,
  onToggleMic,
  onNightAction,
  onRevealMayor,
  onVote,
  onSkipDiscussion,
  onFinishDefense,
  onAvengerPick,
  onSendChat,
  onPlayAgain,
  onExitToTitle,
}) => {
  const [roleCardOpen, setRoleCardOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [actionPanelOpen, setActionPanelOpen] = useState(true);
  const [chatInput, setChatInput] = useState('');

  const self = snapshot.players.find((p) => p.id === snapshot.selfId);
  const selfRoleMeta = snapshot.selfRole ? ROLES_META[snapshot.selfRole] : null;
  const alivePlayers = snapshot.players.filter((p) => p.alive);
  const isNight = snapshot.phase === 'night';
  const isHost = Boolean(self?.isHost);

  const canSpeakPublic =
    Boolean(self?.alive) &&
    !self?.silenced &&
    snapshot.phase !== 'night' &&
    snapshot.phase !== 'role_reveal';
  const canSpeakMafiaNight =
    Boolean(self?.alive) &&
    snapshot.phase === 'night' &&
    snapshot.selfTeam === 'mafia';

  const canUseNightKill =
    snapshot.phase === 'night' &&
    Boolean(self?.alive) &&
    snapshot.mafiaCanKillId === snapshot.selfId;
  const canUseNightSilence =
    snapshot.phase === 'night' &&
    Boolean(self?.alive) &&
    snapshot.mafiaCanSilenceId === snapshot.selfId;
  const canUseDoctor =
    snapshot.phase === 'night' &&
    Boolean(self?.alive) &&
    snapshot.selfRole === 'doctor';
  const canUseDetective =
    snapshot.phase === 'night' &&
    Boolean(self?.alive) &&
    snapshot.selfRole === 'detective';
  const canUseSniper =
    snapshot.phase === 'night' &&
    Boolean(self?.alive) &&
    snapshot.selfRole === 'sniper' &&
    snapshot.sniperAmmo > 0;

  const hasNightAction =
    canUseNightKill ||
    canUseNightSilence ||
    canUseDoctor ||
    canUseDetective ||
    canUseSniper;

  // Handle tapping a house in 3D during Night or Voting
  const tappedResident =
    selectedHouseSeat !== null
      ? snapshot.players.find((p) => p.seatIndex === selectedHouseSeat) || null
      : null;

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* TOP PERIMETER STATUS BAR */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        {/* Phase, Timer & Alive Counter */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#0c0e18]/90 border border-[#d4a359]/35 shadow-lg min-w-0">
          {isNight ? (
            <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#8ea8ff] shrink-0" />
          ) : (
            <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#e0b84c] shrink-0" />
          )}
          <div className="flex items-center gap-1.5 sm:gap-2.5 text-xs sm:text-sm min-w-0">
            <span className="font-display font-bold text-[#f7f1e3] whitespace-nowrap truncate">
              {phaseLabelAr(snapshot.phase, snapshot.round)}
            </span>
            {snapshot.phaseEndsAt > 0 && (
              <>
                <span className="text-white/25" aria-hidden="true">·</span>
                <span className="font-mono-num font-bold text-[#d4a359] text-xs sm:text-base whitespace-nowrap">
                  {formatTimer(snapshot.phaseRemainingSec)}
                </span>
              </>
            )}
            <span className="text-white/25 hidden sm:inline" aria-hidden="true">·</span>
            <span className="text-xs text-[#bfb6a4] hidden sm:inline font-mono-num whitespace-nowrap">
              {alivePlayers.length}/{snapshot.players.length} أحياء
            </span>
          </div>
        </div>

        {/* Right Controls: Role Card Toggle, Mic, Mute, Pause */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          {selfRoleMeta && (
            <button
              type="button"
              onClick={() => setRoleCardOpen((v) => !v)}
              className="min-h-[36px] sm:min-h-[40px] px-2 sm:px-3 py-1 rounded-xl bg-[#0c0e18]/90 hover:bg-[#171b2e] border border-[#d4a359]/45 text-xs sm:text-sm font-display font-bold text-[#f7f1e3] flex items-center gap-1.5 cursor-pointer max-w-[116px] sm:max-w-none"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selfRoleMeta.accentHex }}
              />
              <span className="truncate">{selfRoleMeta.nameAr}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!canSpeakPublic && !canSpeakMafiaNight}
            aria-label={self?.micMuted ? 'تشغيل المايك' : 'كتم المايك'}
            onClick={() => onToggleMic(!self?.micMuted)}
            className={`min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border flex items-center justify-center cursor-pointer disabled:opacity-35 ${
              !self?.micMuted && (canSpeakPublic || canSpeakMafiaNight)
                ? 'bg-[#213a2f] border-[#4cc38a]/60 text-[#86efac]'
                : 'bg-[#0c0e18]/90 border-white/15 text-[#c5bca8]'
            }`}
          >
            {self?.micMuted || (!canSpeakPublic && !canSpeakMafiaNight) ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            aria-label={audioMuted ? 'تشغيل المؤثرات الصوتية' : 'كتم المؤثرات الصوتية'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAudioMute();
            }}
            className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-[#0c0e18]/90 hover:bg-[#171b2e] border border-white/15 text-[#c5bca8] flex items-center justify-center cursor-pointer"
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            aria-label="إيقاف مؤقت"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-[#0c0e18]/90 hover:bg-[#171b2e] border border-white/15 text-[#c5bca8] flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* SILENCED / DEAD / ERROR ALERTS */}
      <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
        {self && !self.alive && snapshot.phase !== 'ended' && (
          <div className="px-4 py-2 rounded-xl bg-[#241116]/90 border border-[#c83e3b]/50 text-[#ffb4b2] text-xs font-medium flex items-center gap-2">
            <Skull className="w-4 h-4" />
            <span>خرجت من اللعبة — يمكنك المشاهدة فقط (المايك مغلق)</span>
          </div>
        )}

        {self?.alive && self.silenced && snapshot.phase !== 'night' && (
          <div className="px-4 py-2 rounded-xl bg-[#2a1d10]/92 border border-[#d4a359]/60 text-[#ffd89b] text-xs font-medium">
            أنت مسكوت هذه الجولة — لا يمكنك الحديث، يمكنك التصويت فقط.
          </div>
        )}

        {errorMsg && (
          <div className="px-4 py-2 rounded-xl bg-[#2a1114]/95 border border-[#c83e3b]/60 text-[#ffb4b2] text-xs">
            {errorMsg}
          </div>
        )}

        {/* Tapped 3D House Quick Action Banner */}
        {tappedResident && (
          <div className="pointer-events-auto px-4 py-2.5 rounded-xl bg-[#0c0e18]/94 border border-[#d4a359]/50 shadow-xl flex items-center gap-3">
            <span className="text-sm font-bold text-[#f7f1e3]">
              بيت {tappedResident.name}
            </span>
            {tappedResident.alive && canUseNightKill && tappedResident.id !== self?.id && (
              <button
                type="button"
                onClick={() => {
                  onNightAction('mafia_kill', tappedResident.id);
                  onClearHouseSelection();
                }}
                className="px-3 py-1 rounded bg-[#c83e3b] text-white text-xs font-bold cursor-pointer"
              >
                قتل
              </button>
            )}
            {tappedResident.alive && canUseDoctor && (
              <button
                type="button"
                onClick={() => {
                  onNightAction('doctor_protect', tappedResident.id);
                  onClearHouseSelection();
                }}
                className="px-3 py-1 rounded bg-[#3b9e7a] text-white text-xs font-bold cursor-pointer"
              >
                حماية
              </button>
            )}
            {tappedResident.alive && canUseDetective && tappedResident.id !== self?.id && (
              <button
                type="button"
                onClick={() => {
                  onNightAction('detective_inspect', tappedResident.id);
                  onClearHouseSelection();
                }}
                className="px-3 py-1 rounded bg-[#4a8fe7] text-white text-xs font-bold cursor-pointer"
              >
                تحقيق
              </button>
            )}
            {tappedResident.alive &&
              (snapshot.phase === 'day_vote' || snapshot.phase === 'day_revote') && (
                <button
                  type="button"
                  onClick={() => {
                    onVote(tappedResident.id);
                    onClearHouseSelection();
                  }}
                  className="px-3 py-1 rounded bg-[#d4a359] text-[#11131e] text-xs font-bold cursor-pointer"
                >
                  تصويت عليه
                </button>
              )}
            <button
              type="button"
              onClick={onClearHouseSelection}
              className="text-xs text-[#aba292] hover:text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* ROLE REVEAL PHASE BANNER */}
        {snapshot.phase === 'role_reveal' && selfRoleMeta && (
          <div className="pointer-events-auto max-w-sm w-full p-5 rounded-2xl bg-[#0e111d]/95 border border-[#d4a359]/50 shadow-2xl text-center">
            <div className="text-xs text-[#aba292] mb-1">بطاقة دورك السرية</div>
            <h2
              className="font-display font-black text-2xl mb-2"
              style={{ color: selfRoleMeta.accentHex }}
            >
              {selfRoleMeta.nameAr}
            </h2>
            <p className="text-sm text-[#e5decb] leading-relaxed mb-3">
              {selfRoleMeta.shortDescAr}
            </p>
            {snapshot.mafiaTeammates.length > 0 && (
              <div className="pt-2 border-t border-white/10 text-xs text-[#f2a8a6]">
                فريق المافيا:{' '}
                {snapshot.mafiaTeammates
                  .map((m) => `${m.name} (${ROLES_META[m.role].nameAr})`)
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        {/* DAWN SUMMARY */}
        {snapshot.phase === 'dawn' && snapshot.lastDawnSummary && (
          <div className="pointer-events-auto max-w-md w-full p-4 rounded-2xl bg-[#0e111d]/95 border border-[#d4a359]/45 shadow-2xl text-center">
            <h3 className="font-display font-bold text-base text-[#d4a359] mb-2">
              تقرير الفجر
            </h3>
            {snapshot.lastDawnSummary.eliminated.length === 0 ? (
              <p className="text-sm text-[#e5decb]">
                {snapshot.lastDawnSummary.savedByDoctor
                  ? 'نجا المستهدف بفضل حماية الطبيب!'
                  : 'مرت الليلة بسلام دون سقوط ضحايا.'}
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {snapshot.lastDawnSummary.eliminated.map((e) => (
                  <div key={e.playerId} className="text-sm text-[#ffb4b2]">
                    خرج <span className="font-bold">{e.playerName}</span> — دوره:{' '}
                    <span className="font-bold">{ROLES_META[e.role].nameAr}</span>
                  </div>
                ))}
              </div>
            )}
            {snapshot.lastDawnSummary.silencedPlayerName && (
              <div className="mt-2 text-xs text-[#f2cf8c]">
                تم تسكيت {snapshot.lastDawnSummary.silencedPlayerName} لهذه الجولة.
              </div>
            )}
          </div>
        )}

        {/* AVENGER PICK MODAL */}
        {snapshot.phase === 'avenger_pick' && (
          <div className="pointer-events-auto max-w-md w-full p-5 rounded-2xl bg-[#0e111d]/96 border border-[#d97736]/60 shadow-2xl">
            <h3 className="font-display font-bold text-lg text-[#f59e0b] mb-2 text-center">
              انتقام الصالح
            </h3>
            {snapshot.pendingAvengerId === snapshot.selfId ? (
              <>
                <p className="text-xs text-[#d6cebd] text-center mb-3">
                  خرجت من اللعبة — اختر لاعبًا واحدًا ليخرج معك فورًا:
                </p>
                <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto custom-scroll">
                  {alivePlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onAvengerPick(p.id)}
                      className="min-h-[42px] px-3 py-2 rounded-lg bg-[#1d1714] hover:bg-[#33211a] border border-[#d97736]/40 text-sm text-[#f7f1e3] cursor-pointer"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-[#e5decb] text-center">
                منتقم الصالح يختار لاعبًا ليخرج معه...
              </p>
            )}
          </div>
        )}

        {/* VERDICT SUMMARY */}
        {snapshot.phase === 'day_verdict' && snapshot.lastTally && (
          <div className="pointer-events-auto max-w-md w-full p-4 rounded-2xl bg-[#0e111d]/95 border border-[#d4a359]/45 shadow-2xl text-center">
            <h3 className="font-display font-bold text-base text-[#d4a359] mb-2">
              نتيجة التصويت
            </h3>
            {snapshot.lastTally.eliminatedId ? (
              (() => {
                const target = snapshot.players.find(
                  (p) => p.id === snapshot.lastTally?.eliminatedId,
                );
                return (
                  <p className="text-sm text-[#ffb4b2]">
                    خرج <span className="font-bold">{target?.name}</span> — دوره:{' '}
                    <span className="font-bold">
                      {target?.revealedRole
                        ? ROLES_META[target.revealedRole].nameAr
                        : 'غير معروف'}
                    </span>
                  </p>
                );
              })()
            ) : (
              <p className="text-sm text-[#e5decb]">
                {snapshot.lastTally.tie
                  ? 'تعادلت الأصوات في القمة — لا يخرج أحد ويحل الليل.'
                  : 'تجاوز خيار «تخطي» أو تعادل مع أعلى مرشح — لا يخرج أحد.'}
              </p>
            )}
            <div className="mt-2 text-xs text-[#aba292] font-mono-num">
              أصوات التخطي: {snapshot.lastTally.skipVotes}
            </div>
          </div>
        )}
      </div>

      {/* SECRET ROLE / DETECTIVE CARD DRAWER */}
      {roleCardOpen && selfRoleMeta && (
        <div className="pointer-events-auto fixed top-14 left-2.5 sm:left-4 max-w-xs w-full max-h-[75vh] overflow-y-auto custom-scroll p-3.5 sm:p-4 rounded-2xl bg-[#0e111d]/95 border border-[#d4a359]/40 shadow-2xl z-30">
          <div className="flex items-center justify-between mb-2">
            <span
              className="font-display font-bold text-base"
              style={{ color: selfRoleMeta.accentHex }}
            >
              {selfRoleMeta.nameAr}
            </span>
            <button
              type="button"
              onClick={() => setRoleCardOpen(false)}
              className="text-xs text-[#aba292] hover:text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>
          <p className="text-xs text-[#d6cebd] leading-relaxed mb-2">
            {selfRoleMeta.shortDescAr}
          </p>

          {snapshot.selfRole === 'sniper' && (
            <div className="text-xs text-[#d4a359] font-mono-num mb-1">
              الرصاص المتبقي: {snapshot.sniperAmmo} / 1
            </div>
          )}
          {snapshot.selfRole === 'doctor' && (
            <div className="text-xs text-[#4cc38a] font-mono-num mb-1">
              حماية النفس المتتالية: {snapshot.doctorSelfProtectStreak} / 2
            </div>
          )}

          {snapshot.mafiaTeammates.length > 0 && (
            <div className="mt-2 pt-2 border-t border-white/10">
              <div className="text-[11px] text-[#aba292] mb-1">أعضاء المافيا:</div>
              {snapshot.mafiaTeammates.map((m) => (
                <div key={m.id} className="text-xs text-[#f2a8a6] flex justify-between">
                  <span>{m.name}</span>
                  <span>
                    {ROLES_META[m.role].nameAr} {!m.alive ? '(خارج)' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {snapshot.detectiveHistory.length > 0 && (
            <div className="mt-2 pt-2 border-t border-white/10">
              <div className="text-[11px] text-[#8ab4f8] mb-1">بطاقات التحقيق السرية:</div>
              <div className="flex flex-col gap-1">
                {snapshot.detectiveHistory.map((d) => (
                  <div
                    key={`${d.round}-${d.targetId}`}
                    className="px-2.5 py-1.5 rounded bg-[#141a2e] border border-white/10 text-xs flex justify-between"
                  >
                    <span className="text-[#f7f1e3]">{d.targetName}</span>
                    <span className={d.isMafia ? 'text-[#ff7b78] font-bold' : 'text-[#6ee7b7] font-bold'}>
                      {d.isMafia ? 'من المافيا' : 'صالح'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CHAT DRAWER */}
      {chatOpen && (
        <div className="pointer-events-auto fixed bottom-16 right-2.5 sm:bottom-20 sm:right-4 w-72 sm:w-80 max-w-[88vw] max-h-[68vh] flex flex-col bg-[#0e111d]/95 border border-white/15 rounded-2xl shadow-2xl overflow-hidden z-30">
          <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
            <span className="text-xs font-display font-bold text-[#d4a359]">
              {isNight && snapshot.selfTeam === 'mafia'
                ? 'محادثة المافيا السرية'
                : 'محادثة القرية'}
            </span>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="text-xs text-[#aba292] hover:text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>
          <div className="h-32 sm:h-44 overflow-y-auto custom-scroll p-2.5 sm:p-3 flex flex-col gap-1.5 text-xs">
            {snapshot.chat.slice(-30).map((m) => (
              <div key={m.id} className="leading-relaxed">
                {m.channel === 'system' ? (
                  <span className="text-[#d4a359]">{m.text}</span>
                ) : (
                  <>
                    <span
                      className={`font-bold ${
                        m.channel === 'mafia' ? 'text-[#ff7b78]' : 'text-[#9ec4f5]'
                      }`}
                    >
                      {m.senderName}:{' '}
                    </span>
                    <span className="text-[#f3efe6]">{m.text}</span>
                  </>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={handleChatSubmit} className="flex gap-1.5 p-2 border-t border-white/10">
            <input
              type="text"
              value={chatInput}
              disabled={!canSpeakPublic && !canSpeakMafiaNight}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                canSpeakPublic || canSpeakMafiaNight
                  ? 'اكتب رسالتك...'
                  : self?.silenced
                  ? 'أنت مسكوت هذه الجولة'
                  : 'المحادثة مغلقة الآن'
              }
              className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-[#161a2b] border border-white/10 text-xs text-white focus:outline-none focus:border-[#d4a359] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!canSpeakPublic && !canSpeakMafiaNight}
              aria-label="إرسال"
              className="min-h-[38px] px-3 rounded-lg bg-[#d4a359] text-[#11131e] disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* BOTTOM BAR: MOBILE JOYSTICK (LEFT) + CONTEXTUAL ACTION DOCK (CENTER/RIGHT) */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Right (in RTL: first child is right, last is left — keep Joystick visually bottom-left using dir or explicit placement) */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            aria-label="فتح المحادثة"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0c0e18]/90 hover:bg-[#171b2e] border border-white/15 text-xs font-medium text-[#f3efe6] flex items-center gap-1.5 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-[#d4a359]" />
            <span>المحادثة</span>
          </button>

          {snapshot.phase === 'day_discussion' && self?.alive && (
            <>
              {snapshot.selfRole === 'mayor' && !self.mayorRevealed && (
                <button
                  type="button"
                  onClick={onRevealMayor}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#d4a359] hover:bg-[#e0b26b] text-[#11131e] text-xs font-bold cursor-pointer"
                >
                  كشف العمدة (٣ أصوات)
                </button>
              )}
              <button
                type="button"
                onClick={onSkipDiscussion}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1a2033]/92 hover:bg-[#242b44] border border-[#d4a359]/35 text-xs font-medium text-[#f3efe6] cursor-pointer"
              >
                انتقال للتصويت
              </button>
            </>
          )}

          {snapshot.phase === 'day_defense' && snapshot.accusedId === snapshot.selfId && (
            <button
              type="button"
              onClick={onFinishDefense}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d4a359] text-[#11131e] text-xs font-bold cursor-pointer"
            >
              إنهاء التبرير
            </button>
          )}
        </div>

        {/* Center-ish Contextual Action Drawer (Night Actions / Voting) */}
        <div className="pointer-events-auto max-w-md w-full mx-auto">
          {hasNightAction && (
            <div className="bg-[#0c0e18]/92 border border-[#d4a359]/40 rounded-2xl p-2.5 sm:p-3 max-h-[38vh] overflow-y-auto custom-scroll shadow-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-display font-bold text-[#d4a359]">
                  {canUseNightKill || canUseNightSilence
                    ? '١. دور المافيا الليلي'
                    : canUseDoctor
                    ? '٢. دور الطبيب — اختر من تحميه'
                    : canUseDetective
                    ? '٣. دور المحقق — اختر من تفحصه'
                    : '٤. دور القناص — أطلق طلقتك أو أجّلها'}
                </span>
                <button
                  type="button"
                  onClick={() => setActionPanelOpen((v) => !v)}
                  className="text-[11px] text-[#aba292] hover:text-white cursor-pointer"
                >
                  {actionPanelOpen ? 'طي' : 'فتح'}
                </button>
              </div>

              {actionPanelOpen && (
                <div className="flex flex-col gap-2">
                  {canUseNightKill && (
                    <div>
                      <div className="text-[11px] text-[#f2a8a6] mb-1 flex items-center gap-1">
                        <Skull className="w-3.5 h-3.5" /> هدف القتل:
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scroll">
                        {alivePlayers
                          .filter((p) => p.id !== self?.id)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onNightAction('mafia_kill', p.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                                snapshot.nightDraft.mafiaKillTargetId === p.id
                                  ? 'bg-[#c83e3b] border-white/40 text-white font-bold'
                                  : 'bg-[#171b2c] border-white/10 text-[#e5decb]'
                              }`}
                            >
                              {p.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {canUseNightSilence && (
                    <div>
                      <div className="text-[11px] text-[#f2cf8c] mb-1">
                        هدف التسكيت (يمنعه من الحديث غدًا):
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scroll">
                        {alivePlayers
                          .filter((p) => p.id !== self?.id)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onNightAction('mafia_silence', p.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                                snapshot.nightDraft.mafiaSilenceTargetId === p.id
                                  ? 'bg-[#9e3249] border-white/40 text-white font-bold'
                                  : 'bg-[#171b2c] border-white/10 text-[#e5decb]'
                              }`}
                            >
                              {p.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {canUseDoctor && (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll">
                      {alivePlayers.map((p) => {
                        const disabledSelf =
                          p.id === self?.id && snapshot.doctorSelfProtectStreak >= 2;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={disabledSelf}
                            onClick={() => onNightAction('doctor_protect', p.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer disabled:opacity-35 flex items-center gap-1 ${
                              snapshot.nightDraft.doctorProtectTargetId === p.id
                                ? 'bg-[#3b9e7a] border-white/40 text-white font-bold'
                                : 'bg-[#171b2c] border-white/10 text-[#e5decb]'
                            }`}
                          >
                            <HeartPulse className="w-3 h-3" />
                            <span>{p.id === self?.id ? 'نفسي' : p.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {canUseDetective && (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll">
                      {alivePlayers
                        .filter((p) => p.id !== self?.id)
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onNightAction('detective_inspect', p.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer flex items-center gap-1 ${
                              snapshot.nightDraft.detectiveInspectTargetId === p.id
                                ? 'bg-[#4a8fe7] border-white/40 text-white font-bold'
                                : 'bg-[#171b2c] border-white/10 text-[#e5decb]'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            <span>{p.name}</span>
                          </button>
                        ))}
                    </div>
                  )}

                  {canUseSniper && (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scroll">
                        {alivePlayers
                          .filter((p) => p.id !== self?.id)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onNightAction('sniper_shoot', p.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer flex items-center gap-1 ${
                                snapshot.nightDraft.sniperShotTargetId === p.id
                                  ? 'bg-[#d4a359] border-white/40 text-[#11131e] font-bold'
                                  : 'bg-[#171b2c] border-white/10 text-[#e5decb]'
                              }`}
                            >
                              <Crosshair className="w-3 h-3" />
                              <span>{p.name}</span>
                            </button>
                          ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNightAction('sniper_hold', null)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#1d2236] border border-white/15 text-xs text-[#cfc6b4] cursor-pointer"
                      >
                        تأجيل الطلقة لليلة قادمة
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SECRET VOTING DOCK */}
          {(snapshot.phase === 'day_vote' || snapshot.phase === 'day_revote') &&
            self?.alive && (
              <div className="bg-[#0c0e18]/92 border border-[#d4a359]/45 rounded-2xl p-2.5 sm:p-3 max-h-[38vh] overflow-y-auto custom-scroll shadow-2xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-display font-bold text-[#d4a359] flex items-center gap-1.5">
                    <Vote className="w-3.5 h-3.5" />
                    {snapshot.phase === 'day_revote'
                      ? 'تغيير الصوت (١٥ ثانية)'
                      : 'التصويت السري'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onVote('skip')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                      snapshot.selfVote === 'skip'
                        ? 'bg-[#d4a359] text-[#11131e] border-white/30'
                        : 'bg-[#181c2e] text-[#cfc6b4] border-white/15'
                    }`}
                  >
                    تخطي (Skip)
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll">
                  {alivePlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onVote(p.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                        snapshot.selfVote === p.id
                          ? 'bg-[#c83e3b] border-white/40 text-white font-bold'
                          : 'bg-[#171b2c] border-white/10 text-[#f3efe6]'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
        </div>

        {/* Mobile Virtual Joystick */}
        <div className="shrink-0">
          <VirtualJoystick joystickRef={joystickRef} />
        </div>
      </div>

      {/* PAUSE MODAL */}
      {paused && snapshot.phase !== 'ended' && (
        <div className="pointer-events-auto fixed inset-0 z-40 bg-[#070810]/78 flex items-center justify-center p-4">
          <div className="max-w-sm w-full p-6 rounded-2xl bg-[#0e111d] border border-[#d4a359]/40 shadow-2xl text-center">
            <h2 className="font-display font-bold text-xl text-[#f7f1e3] mb-4">
              اللعبة متوقفة مؤقتًا
            </h2>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="min-h-[44px] w-full rounded-lg bg-[#d4a359] text-[#11131e] font-bold text-sm cursor-pointer"
              >
                متابعة اللعب
              </button>
              <button
                type="button"
                onClick={onExitToTitle}
                className="min-h-[44px] w-full rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[#f3efe6] text-sm cursor-pointer"
              >
                العودة للشاشة الرئيسية
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {snapshot.phase === 'ended' && (
        <div className="pointer-events-auto fixed inset-0 z-40 bg-[#070810]/82 flex items-center justify-center p-4">
          <div className="max-w-lg w-full max-h-[90vh] flex flex-col bg-[#0e111d] border border-[#d4a359]/45 rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-6 text-center border-b border-white/10">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#d4a359]/15 text-[#d4a359] mb-3">
                <Shield className="w-6 h-6" />
              </div>
              <h2
                className={`font-display font-black text-2xl mb-1 ${
                  snapshot.winner === 'town' ? 'text-[#4cc38a]' : 'text-[#e05753]'
                }`}
              >
                {snapshot.winner === 'town' ? 'فاز الصالحون!' : 'انتصرت المافيا!'}
              </h2>
              <p className="text-sm text-[#d6cebd]">{snapshot.winReasonAr}</p>
            </div>

            <div className="flex-1 overflow-y-auto custom-scroll p-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {snapshot.players.map((p) => {
                const rm = p.role ? ROLES_META[p.role] : null;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#151929] border border-white/10 text-xs"
                  >
                    <span className={p.alive ? 'text-[#f7f1e3] font-medium' : 'text-[#8f887a] line-through'}>
                      {p.name}
                    </span>
                    <span style={{ color: rm?.accentHex || '#aba292' }} className="font-bold">
                      {rm?.nameAr || '—'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="p-4 border-t border-white/10 flex gap-2.5">
              {isHost && (
                <button
                  type="button"
                  data-start="true"
                  onClick={onPlayAgain}
                  className="flex-1 min-h-[44px] rounded-lg bg-[#c83e3b] hover:bg-[#d94b48] text-white font-display font-bold text-sm cursor-pointer"
                >
                  العب مجددًا
                </button>
              )}
              <button
                type="button"
                onClick={onExitToTitle}
                className="flex-1 min-h-[44px] rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[#f3efe6] text-sm cursor-pointer"
              >
                الشاشة الرئيسية
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { DoorOpen, Play, Users } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleOverlayProps {
  connected: boolean;
  errorMsg: string | null;
  onQuickSolo: (name: string) => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (code: string, name: string) => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  connected,
  errorMsg,
  onQuickSolo,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [playerName, setPlayerName] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('mafia_player_name') || 'اللاعب ١';
    }
    return 'اللاعب ١';
  });
  const [joinCode, setJoinCode] = useState('');
  const [showJoinInput, setShowJoinInput] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && playerName.trim()) {
      localStorage.setItem('mafia_player_name', playerName.trim());
    }
  }, [playerName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onQuickSolo(playerName.trim() || 'اللاعب ١');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onQuickSolo, playerName]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-6 lg:p-8">
      {/* Top Left Utility: PWA Install & Landscape Fullscreen (unobtrusive corner) */}
      <div className="flex items-start justify-end pointer-events-auto">
        <PWAInstallButton />
      </div>

      {/* Main Lockup anchored cleanly on the right, sized to fit 390px landscape height with zero scroll */}
      <div className="my-auto max-w-sm lg:max-w-md w-full max-h-[88vh] overflow-y-auto custom-scroll pointer-events-auto bg-[#0b0d17]/90 border border-[#d4a359]/35 rounded-2xl p-3.5 sm:p-6 shadow-2xl">
        {/* Bespoke Inline SVG Crest + Crisp Arabic Lockup */}
        <div className="mb-2.5 sm:mb-4 flex items-center gap-2.5 sm:gap-3">
          <svg
            viewBox="0 0 88 88"
            className="w-10 h-10 sm:w-14 sm:h-14 shrink-0"
            aria-hidden="true"
          >
            <circle cx="44" cy="44" r="41" fill="#14182a" stroke="#D4A359" strokeWidth="1.5" strokeOpacity="0.55" />
            <path
              d="M59 19 C47 19, 40 31, 45 41 C50 49, 63 49, 70 42 C61 44, 53 37, 53 29 C53 24, 55 21, 59 19 Z"
              fill="#D4A359"
            />
            <path
              d="M22 65 V44 L36 33 L50 44 V65 Z"
              fill="#222840"
              stroke="#D4A359"
              strokeWidth="1.5"
            />
            <rect x="33" y="51" width="7" height="14" fill="#D4A359" />
            <path d="M14 65 H74" stroke="#D4A359" strokeWidth="1.5" strokeOpacity="0.5" />
          </svg>
          <div className="min-w-0">
            <h1 className="font-display font-black text-xl sm:text-3xl text-[#f7f1e3] leading-tight">
              قرية الظلال
            </h1>
            <p className="font-display font-bold text-[11px] sm:text-sm text-[#e05753]">
              مافيا القرية ثلاثية الأبعاد
            </p>
          </div>
        </div>

        {/* Player Name Input */}
        <div className="mb-2.5 sm:mb-3">
          <label htmlFor="title-player-name" className="block text-[11px] font-medium text-[#c5bca8] mb-1">
            اسمك في القرية
          </label>
          <input
            id="title-player-name"
            type="text"
            maxLength={18}
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="أدخل اسمك..."
            className="w-full min-h-[36px] sm:min-h-[42px] px-3 py-1 rounded-lg bg-[#151828] border border-white/15 text-[#f7f1e3] text-xs sm:text-sm focus:outline-none focus:border-[#d4a359]"
          />
        </div>

        {errorMsg && (
          <div role="alert" className="mb-2.5 px-3 py-1.5 rounded-lg bg-[#c83e3b]/20 border border-[#c83e3b]/50 text-[#ffb4b2] text-xs">
            {errorMsg}
          </div>
        )}

        {/* Primary Menu Actions */}
        <div className="flex flex-col gap-1.5 sm:gap-2">
          <button
            type="button"
            data-start="true"
            disabled={!connected}
            onClick={() => onQuickSolo(playerName.trim() || 'اللاعب ١')}
            className="w-full min-h-[38px] sm:min-h-[44px] px-4 py-1.5 rounded-lg bg-[#c83e3b] hover:bg-[#d94b48] disabled:opacity-50 text-white font-display font-bold text-xs sm:text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{connected ? 'ابدأ اللعب الفوري (١٤ لاعبًا)' : 'جارٍ الاتصال بالخادم...'}</span>
          </button>

          <button
            type="button"
            disabled={!connected}
            onClick={() => onCreateRoom(playerName.trim() || 'القائد')}
            className="w-full min-h-[36px] sm:min-h-[40px] px-4 py-1.5 rounded-lg bg-[#1c2033] hover:bg-[#252a42] disabled:opacity-50 border border-[#d4a359]/40 text-[#f3efe6] font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#d4a359]" />
            <span>إنشاء غرفة أونلاين (٥–١٤ لاعبًا)</span>
          </button>

          {!showJoinInput ? (
            <button
              type="button"
              disabled={!connected}
              onClick={() => setShowJoinInput(true)}
              className="w-full min-h-[36px] sm:min-h-[40px] px-4 py-1.5 rounded-lg bg-transparent hover:bg-white/5 border border-white/15 text-[#d7cfbe] font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 text-[#d4a359]" />
              <span>الانضمام برمز غرفة</span>
            </button>
          ) : (
            <div className="flex gap-2 pt-0.5">
              <input
                type="text"
                aria-label="رمز الغرفة"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="رمز الدعوة"
                className="flex-1 min-h-[36px] sm:min-h-[40px] px-3 rounded-lg bg-[#151828] border border-white/20 text-[#f7f1e3] font-mono-num text-xs sm:text-sm tracking-widest uppercase focus:outline-none focus:border-[#d4a359]"
              />
              <button
                type="button"
                onClick={() => onJoinRoom(joinCode, playerName.trim() || 'لاعب')}
                className="min-h-[36px] sm:min-h-[40px] px-4 rounded-lg bg-[#d4a359] hover:bg-[#e0b26b] text-[#11131e] font-bold text-xs sm:text-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                دخول
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Single flat control hint line in bottom safe margin (desktop only) */}
      <div className="text-center text-xs text-[#cfc6b4]/85 tracking-wide hidden lg:block">
        عصا التحكم أو WASD للحركة · اسحب الشاشة للالتفات · اضغط على أي بيت للاختيار · Enter للبدء
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Check, Copy, Play, ShieldAlert, Users, X } from 'lucide-react';
import {
  ALL_ROLE_IDS,
  ROLES_META,
  createDefault14Roster,
  createPreset7Roster,
  createRecommendedRoster,
  validateRoster,
} from '../game/roles';
import type { GameSnapshot, RoleId, RoomSettings } from '../game/types';

interface LobbyModalProps {
  snapshot: GameSnapshot;
  errorMsg: string | null;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

export const LobbyModal: React.FC<LobbyModalProps> = ({
  snapshot,
  errorMsg,
  onUpdateSettings,
  onStartMatch,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);
  const self = snapshot.players.find((p) => p.id === snapshot.selfId);
  const isHost = Boolean(self?.isHost);
  const { settings } = snapshot;

  const validation = validateRoster(settings.maxPlayers, settings.roles);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(snapshot.roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const adjustRoleCount = (roleId: RoleId, delta: number) => {
    if (!isHost) return;
    const meta = ROLES_META[roleId];
    const current = settings.roles[roleId] || 0;
    const maxAllowed = meta.unique ? 1 : settings.maxPlayers;
    const nextVal = Math.max(0, Math.min(maxAllowed, current + delta));
    onUpdateSettings({
      roles: {
        ...settings.roles,
        [roleId]: nextVal,
      },
    });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-5 bg-[#070810]/74">
      <div className="w-full max-w-4xl max-h-[94vh] flex flex-col bg-[#0e111d] border border-[#d4a359]/35 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5 sm:py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 sm:w-5 sm:h-5 text-[#d4a359]" />
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-[#f7f1e3]">
                غرفة القرية الخاصة
              </h2>
              <p className="text-[11px] sm:text-xs text-[#aba292]">
                {snapshot.players.length} / {settings.maxPlayers} مقعد
                {settings.fillWithBots ? ' · المقاعد الشاغرة تُملأ تلقائيًا عند البدء' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[36px] sm:min-h-[40px] px-3 py-1 rounded-lg bg-[#181c2e] hover:bg-[#22273f] border border-[#d4a359]/45 text-[#f7f1e3] text-xs sm:text-sm font-mono-num flex items-center gap-2 cursor-pointer"
              aria-label="نسخ رمز الغرفة"
            >
              <span data-testid="room-code">{snapshot.roomCode}</span>
              {copied ? (
                <Check className="w-4 h-4 text-[#4cc38a]" />
              ) : (
                <Copy className="w-4 h-4 text-[#d4a359]" />
              )}
            </button>
            <button
              type="button"
              onClick={onLeave}
              aria-label="مغادرة الغرفة"
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#c5bca8] cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Body (2 columns even on landscape mobile md:grid-cols-12) */}
        <div className="flex-1 overflow-y-auto custom-scroll p-3.5 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Players List */}
          <div className="md:col-span-4 flex flex-col gap-2.5">
            <h3 className="font-display font-bold text-xs sm:text-sm text-[#d4a359]">
              اللاعبون المتصلون ({snapshot.players.length})
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-1 gap-1.5">
              {snapshot.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#151929] border border-white/10"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono-num text-[#8f887a] w-5">
                      {p.seatIndex + 1}
                    </span>
                    <span className="text-sm font-medium text-[#f5efe2] truncate">
                      {p.name}
                    </span>
                  </div>
                  <span className="text-xs text-[#aba292] whitespace-nowrap shrink-0">
                    {p.id === snapshot.selfId ? 'أنت' : p.isHost ? 'المضيف' : 'جاهز'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Match Configuration & Role Picker */}
          <div className="md:col-span-8 flex flex-col gap-3">
            {/* Presets & Player Count */}
            <div className="p-4 rounded-xl bg-[#141827] border border-white/10 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#f7f1e3]">
                  عدد اللاعبين: <span className="font-mono-num text-[#d4a359]">{settings.maxPlayers}</span>
                </span>
                {isHost && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          maxPlayers: 14,
                          roles: createDefault14Roster(),
                        })
                      }
                      className="min-h-[36px] px-3 py-1 rounded-md bg-[#1f2438] hover:bg-[#2a314c] border border-white/10 text-xs text-[#f3efe6] cursor-pointer"
                    >
                      تشكيلة ١٤ الأساسية
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          maxPlayers: 7,
                          roles: createPreset7Roster(),
                        })
                      }
                      className="min-h-[36px] px-3 py-1 rounded-md bg-[#1f2438] hover:bg-[#2a314c] border border-white/10 text-xs text-[#f3efe6] cursor-pointer"
                    >
                      مثال ٧ (مافيا + طبيب)
                    </button>
                  </div>
                )}
              </div>

              {isHost && (
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={5}
                    max={14}
                    aria-label="عدد اللاعبين"
                    value={settings.maxPlayers}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      onUpdateSettings({
                        maxPlayers: next,
                        roles: createRecommendedRoster(next),
                      });
                    }}
                    className="flex-1 accent-[#d4a359] cursor-pointer"
                  />
                  <span className="text-xs font-mono-num text-[#aba292] w-12 text-left">
                    5–14
                  </span>
                </div>
              )}

              {isHost && (
                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                  <span className="text-xs text-[#d6cebd]">
                    تعبئة المقاعد الشاغرة بلاعبين افتراضيين عند البدء
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.fillWithBots}
                    onChange={(e) =>
                      onUpdateSettings({ fillWithBots: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#d4a359]"
                  />
                </label>
              )}
            </div>

            {/* Roles Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_ROLE_IDS.map((roleId) => {
                const meta = ROLES_META[roleId];
                const count = settings.roles[roleId] || 0;
                return (
                  <div
                    key={roleId}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#141827] border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.accentHex }}
                        />
                        <span className="text-sm font-medium text-[#f7f1e3] truncate">
                          {meta.nameAr}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#9b9384]">
                        {meta.team === 'mafia' ? 'المافيا' : 'الصالحون'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isHost && (
                        <button
                          type="button"
                          aria-label={`إنقاص ${meta.nameAr}`}
                          onClick={() => adjustRoleCount(roleId, -1)}
                          className="w-8 h-8 rounded bg-white/5 hover:bg-white/15 text-sm font-bold text-[#f3efe6] cursor-pointer"
                        >
                          -
                        </button>
                      )}
                      <span className="w-6 text-center font-mono-num text-sm font-bold text-[#d4a359]">
                        {count}
                      </span>
                      {isHost && (
                        <button
                          type="button"
                          aria-label={`زيادة ${meta.nameAr}`}
                          onClick={() => adjustRoleCount(roleId, 1)}
                          className="w-8 h-8 rounded bg-white/5 hover:bg-white/15 text-sm font-bold text-[#f3efe6] cursor-pointer"
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Validation / Balance Feedback */}
            {(!validation.valid || validation.warningAr || errorMsg) && (
              <div
                role="alert"
                className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                  !validation.valid || errorMsg
                    ? 'bg-[#c83e3b]/20 border-[#c83e3b]/50 text-[#ffb4b2]'
                    : 'bg-[#d4a359]/15 border-[#d4a359]/45 text-[#f2cf8c]'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{errorMsg || validation.errorAr || validation.warningAr}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-t border-white/10 bg-[#0b0d17]">
          <div className="text-xs text-[#aba292] font-mono-num">
            المافيا: {validation.mafiaCount} · الصالحون: {validation.townCount} · المجموع: {validation.totalAssigned}/{settings.maxPlayers}
          </div>
          {isHost ? (
            <button
              type="button"
              data-start="true"
              disabled={!validation.valid}
              onClick={onStartMatch}
              className="min-h-[44px] px-6 py-2.5 rounded-lg bg-[#c83e3b] hover:bg-[#d94b48] disabled:opacity-45 text-white font-display font-bold text-sm flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>بدء المباراة</span>
            </button>
          ) : (
            <span className="text-xs text-[#d4a359]">بانتظار بدء المضيف...</span>
          )}
        </div>
      </div>
    </div>
  );
};

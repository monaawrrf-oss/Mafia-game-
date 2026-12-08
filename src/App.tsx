import { useEffect, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { GameHud } from './components/GameHud';
import { LobbyModal } from './components/LobbyModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { TitleOverlay } from './components/TitleOverlay';
import { useMafiaSocket } from './hooks/useMafiaSocket';
import {
  initCapacitorLandscape,
  lockNativeOrWebLandscape,
} from './native/capacitorSetup';
import { type JoystickInput, VillageCanvas } from './three/VillageCanvas';

export default function App() {
  const {
    connected,
    snapshot,
    errorMsg,
    createRoom,
    quickSolo,
    joinRoom,
    updateSettings,
    startMatch,
    sendMove,
    submitNightAction,
    revealMayor,
    submitVote,
    skipDiscussion,
    finishDefense,
    submitAvengerPick,
    sendChat,
    setMicMuted,
    leaveToTitle,
  } = useMafiaSocket();

  const joystickRef = useRef<JoystickInput>({ x: 0, y: 0 });
  const [paused, setPaused] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [selectedHouseSeat, setSelectedHouseSeat] = useState<number | null>(null);
  const autostartDoneRef = useRef(false);
  const prevPhaseRef = useRef<string | null>(null);

  const appMode: 'title' | 'lobby' | 'playing' | 'paused' | 'ended' = !snapshot
    ? 'title'
    : snapshot.phase === 'lobby'
    ? 'lobby'
    : snapshot.phase === 'ended'
    ? 'ended'
    : paused
    ? 'paused'
    : 'playing';

  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  // Initialize Capacitor native landscape lock, immersive StatusBar & Android Back button
  useEffect(() => {
    let cleanup = () => {};
    void initCapacitorLandscape(() => {
      if (appModeRef.current === 'playing') {
        setPaused(true);
        return true;
      }
      if (appModeRef.current === 'paused') {
        setPaused(false);
        return true;
      }
      return false;
    }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup();
  }, []);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    const bodyState =
      appMode === 'ended' ? 'gameover' : appMode === 'lobby' ? 'title' : appMode;
    document.body.dataset.state = bodyState;
  }, [appMode]);

  // Support ?autostart=1 query parameter
  useEffect(() => {
    if (typeof window === 'undefined' || !connected || autostartDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartDoneRef.current = true;
      quickSolo('أنت', 14);
    }
  }, [connected, quickSolo]);

  // Phase sound cues
  useEffect(() => {
    if (!snapshot) {
      prevPhaseRef.current = null;
      return;
    }
    const prev = prevPhaseRef.current;
    if (prev !== snapshot.phase) {
      prevPhaseRef.current = snapshot.phase;
      setSelectedHouseSeat(null);

      if (snapshot.phase === 'night') {
        soundEngine.playNightFall();
      } else if (snapshot.phase === 'dawn') {
        soundEngine.playDawn(Boolean(snapshot.lastDawnSummary?.eliminated.length));
      } else if (snapshot.phase === 'ended') {
        const isSelfWin = snapshot.selfTeam && snapshot.winner === snapshot.selfTeam;
        soundEngine.playVictory(Boolean(isSelfWin));
      }
    }
  }, [snapshot]);

  // Keyboard shortcuts: Escape / P (Pause), M (Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (snapshot && snapshot.phase !== 'lobby' && snapshot.phase !== 'ended') {
          setPaused((v) => !v);
        }
      } else if (e.code === 'KeyM') {
        setAudioMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot]);

  const handleToggleAudioMute = () => {
    setAudioMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0d17]">
      <VillageCanvas
        snapshot={snapshot}
        appMode={appMode}
        joystickRef={joystickRef}
        onPlayerMove={sendMove}
        onHouseTap={(seatIdx) => {
          soundEngine.playClick();
          setSelectedHouseSeat(seatIdx);
        }}
      />

      <OfflineIndicator />

      {/* Mobile portrait helper banner (landscape-first APK & mobile layout) */}
      <div className="hidden max-md:portrait:flex fixed bottom-3 left-1/2 -translate-x-1/2 z-50 pointer-events-auto items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0c0e18]/95 border border-[#d4a359]/50 text-[#f7f1e3] text-xs shadow-xl whitespace-nowrap">
        <Smartphone className="w-4 h-4 text-[#d4a359] rotate-90 shrink-0" />
        <span>يُفضَّل الوضع العرضي للعب</span>
        <button
          type="button"
          onClick={() => void lockNativeOrWebLandscape()}
          className="px-2.5 py-1 rounded bg-[#d4a359] text-[#11131e] font-bold text-[11px] cursor-pointer"
        >
          تدوير
        </button>
      </div>

      {appMode === 'title' && (
        <TitleOverlay
          connected={connected}
          errorMsg={errorMsg}
          onQuickSolo={(name) => {
            soundEngine.playClick();
            setPaused(false);
            quickSolo(name, 14);
          }}
          onCreateRoom={(name) => {
            soundEngine.playClick();
            setPaused(false);
            createRoom(name);
          }}
          onJoinRoom={(code, name) => {
            soundEngine.playClick();
            setPaused(false);
            joinRoom(code, name);
          }}
        />
      )}

      {appMode === 'lobby' && snapshot && (
        <LobbyModal
          snapshot={snapshot}
          errorMsg={errorMsg}
          onUpdateSettings={updateSettings}
          onStartMatch={() => {
            soundEngine.playClick();
            startMatch();
          }}
          onLeave={() => {
            soundEngine.playClick();
            leaveToTitle();
          }}
        />
      )}

      {(appMode === 'playing' || appMode === 'paused' || appMode === 'ended') &&
        snapshot && (
          <GameHud
            snapshot={snapshot}
            paused={paused}
            audioMuted={audioMuted}
            errorMsg={errorMsg}
            joystickRef={joystickRef}
            selectedHouseSeat={selectedHouseSeat}
            onClearHouseSelection={() => setSelectedHouseSeat(null)}
            onToggleAudioMute={handleToggleAudioMute}
            onTogglePause={() => setPaused((v) => !v)}
            onToggleMic={(muted) => {
              soundEngine.playClick();
              setMicMuted(muted);
            }}
            onNightAction={(type, targetId) => {
              soundEngine.playClick();
              submitNightAction(type, targetId);
            }}
            onRevealMayor={() => {
              soundEngine.playClick();
              revealMayor();
            }}
            onVote={(targetId) => {
              soundEngine.playClick();
              submitVote(targetId);
            }}
            onSkipDiscussion={() => {
              soundEngine.playClick();
              skipDiscussion();
            }}
            onFinishDefense={() => {
              soundEngine.playClick();
              finishDefense();
            }}
            onAvengerPick={(targetId) => {
              soundEngine.playClick();
              submitAvengerPick(targetId);
            }}
            onSendChat={sendChat}
            onPlayAgain={() => {
              soundEngine.playClick();
              setPaused(false);
              startMatch();
            }}
            onExitToTitle={() => {
              soundEngine.playClick();
              setPaused(false);
              leaveToTitle();
            }}
          />
        )}
    </main>
  );
}

import React, { useEffect, useState } from 'react';
import { Download, Maximize2, Smartphone, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install, lockLandscapeFullscreen } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={lockLandscapeFullscreen}
        title="تثبيت العرض الأفقي بملء الشاشة"
        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#161a2b] hover:bg-[#1f243b] border border-white/15 text-xs text-[#cfc6b4] flex items-center gap-1.5 cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5 text-[#d4a359]" />
        <span>ملء الشاشة (عرضي)</span>
      </button>

      {isInstallable && (
        <button
          type="button"
          onClick={() => void install()}
          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#d4a359] hover:bg-[#e2b46b] text-[#11131e] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تثبيت كتطبيق هاتف</span>
        </button>
      )}

      {!isInstallable && isIOS && (
        <>
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1c2136] border border-[#d4a359]/40 text-xs text-[#f3efe6] flex items-center gap-1.5 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#d4a359]" />
            <span>تثبيت على iPhone</span>
          </button>

          {showIOSGuide && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
              <div className="w-full max-w-sm rounded-2xl bg-[#0e111d] border border-[#d4a359]/45 p-5 shadow-2xl text-center">
                <h3 className="font-display font-bold text-base text-[#f7f1e3] mb-2">
                  تثبيت اللعبة على الشاشة الرئيسية
                </h3>
                <p className="text-xs text-[#d6cebd] leading-relaxed mb-4">
                  ١. اضغط على زر المشاركة في Safari بالأسفل.
                  <br />
                  ٢. اختر «إضافة إلى الشاشة الرئيسية» لتعمل اللعبة بملء الشاشة.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full min-h-[40px] rounded-lg bg-[#d4a359] text-[#11131e] font-bold text-xs cursor-pointer"
                >
                  حسناً
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-3 z-50 flex items-center gap-1.5 rounded-lg bg-[#7c2d12]/95 border border-[#f59e0b]/60 px-3 py-1.5 text-xs font-medium text-[#fef3c7] shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>انقطع الاتصال بالشبكة — بانتظار عودة الإنترنت</span>
    </div>
  );
};

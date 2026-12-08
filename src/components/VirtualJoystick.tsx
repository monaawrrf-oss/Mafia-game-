import React, { useRef, useState } from 'react';
import type { JoystickInput } from '../three/VillageCanvas';

interface VirtualJoystickProps {
  joystickRef: React.MutableRefObject<JoystickInput>;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ joystickRef }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const maxRadius = 38;

  const updateStick = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    joystickRef.current.x = dx / maxRadius;
    joystickRef.current.y = -dy / maxRadius; // screen up = forward (+1)
    setKnob({ x: dx, y: dy, active: true });
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    joystickRef.current.x = 0;
    joystickRef.current.y = 0;
    setKnob({ x: 0, y: 0, active: false });
  };

  return (
    <div
      ref={baseRef}
      aria-label="عصا التحكم بالحركة"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        pointerIdRef.current = e.pointerId;
        updateStick(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateStick(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={resetStick}
      className="pointer-events-auto relative w-24 h-24 sm:w-28 sm:h-28 rounded-full border border-[#d4a359]/45 bg-[#0c0e18]/78 flex items-center justify-center touch-none select-none shadow-lg"
    >
      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border border-white/10 pointer-events-none" />
      <div
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
        className={`absolute w-10 h-10 sm:w-12 sm:h-12 rounded-full border transition-colors ${
          knob.active
            ? 'bg-[#d4a359] border-[#fff3d6]'
            : 'bg-[#d4a359]/80 border-[#f4d89e]'
        } shadow-md pointer-events-none`}
      />
    </div>
  );
};

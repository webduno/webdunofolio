"use client";

import { useRef, useState, type PointerEvent } from "react";

type TouchJoystickProps = {
  onMove: (x: number, y: number) => void;
  label?: string;
};

const REACH = 44;

export function TouchJoystick({ onMove, label = "Move" }: TouchJoystickProps) {
  const center = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const update = (clientX: number, clientY: number) => {
    let dx = clientX - center.current.x;
    let dy = clientY - center.current.y;
    const length = Math.hypot(dx, dy);
    if (length > REACH) {
      dx *= REACH / length;
      dy *= REACH / length;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / REACH, -dy / REACH);
  };

  const release = () => {
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    center.current = { x: box.left + box.width * 0.5, y: box.top + box.height * 0.5 };
    event.currentTarget.setPointerCapture(event.pointerId);
    update(event.clientX, event.clientY);
  };

  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    update(event.clientX, event.clientY);
  };

  return (
    <div
      className="touch-joystick"
      role="application"
      aria-label={label}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        className="touch-joystick-knob"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}

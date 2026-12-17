import { useEffect, useRef } from "react";
export function ResizeHandle({
  label,
  value,
  min,
  max,
  onChange,
  reverse = false,
  className = "",
  onReset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  reverse?: boolean;
  className?: string;
  onReset?: () => void;
}) {
  const drag = useRef<{ x: number; value: number } | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  function end() {
    drag.current = null;
    document.body.classList.remove("layout-resizing");
  }
  useEffect(() => () => document.body.classList.remove("layout-resizing"), []);
  return (
    <div
      className={`resize-handle ${className}`}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title="Drag to resize"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag.current = { x: e.clientX, value };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add("layout-resizing");
      }}
      onPointerMove={(e) => {
        if (drag.current)
          onChange(
            clamp(
              drag.current.value +
                (e.clientX - drag.current.x) * (reverse ? -1 : 1),
            ),
          );
      }}
      onPointerUp={(e) => {
        end();
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          onChange(e.key === "Home" ? min : max);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          onChange(
            clamp(
              value +
                (e.key === "ArrowRight" ? 1 : -1) *
                  (reverse ? -1 : 1) *
                  (e.shiftKey ? 30 : 10),
            ),
          );
        }
      }}
    />
  );
}

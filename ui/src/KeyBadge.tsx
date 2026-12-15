import type { CSSProperties } from "react";
import { keyDisplay } from "./keys";
import type { KeyNotation } from "./keys";
export function KeyBadge({
  value,
  notation = "standard",
  onToggle,
  className = "",
  shift = 0,
}: {
  value: string | null | undefined;
  notation?: KeyNotation;
  onToggle?: () => void;
  className?: string;
  shift?: number;
}) {
  const display = keyDisplay(value, notation, shift);
  return (
    <button
      type="button"
      className={`key-badge ${display.known ? "known" : "unknown"} ${className}`}
      style={
        {
          "--key-color": display.color,
          color: display.color,
          borderColor: `${display.color}66`,
        } as CSSProperties
      }
      title={`${value || "Unknown key"} · Switch to ${notation === "standard" ? "Camelot" : "standard"} notation`}
      aria-label={`Key ${display.label}. Switch key notation`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle?.();
      }}
    >
      {display.label}
    </button>
  );
}

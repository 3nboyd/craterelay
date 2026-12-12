import type { CSSProperties } from "react";

type Option<T extends string> = { value: T; label: string; title?: string };
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  const active = options.findIndex((option) => option.value === value);
  return (
    <div
      role="group"
      aria-label={label}
      className={`segmented-control ${compact ? "compact" : ""}`}
      style={
        {
          "--segments": options.length,
          "--active": Math.max(0, active),
        } as CSSProperties
      }
    >
      <span
        className="segment-highlight"
        aria-hidden="true"
        style={{ opacity: active < 0 ? 0 : 1 }}
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
export type SelectionAction = {
  id?: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  keepOpen?: boolean;
  expanded?: boolean;
  secondary?: { label: string; onSelect: () => void };
};
export function SelectionMenu({
  title,
  x,
  y,
  actions,
  onClose,
}: {
  title: string;
  x: number;
  y: number;
  actions: SelectionAction[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  }, [x, y, actions.length, expandedRow]);
  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !ref.current?.contains(e.target))
        close.current();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
    };
    const resized = () => close.current();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", resized);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", resized);
    };
  }, []);
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={title}
      className="selection-menu"
      style={{ left: x, top: y }}
      onKeyDown={(e) => {
        const buttons = [
          ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          ),
        ];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          buttons[
            (i + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) %
              buttons.length
          ]?.focus();
        } else if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          buttons[e.key === "Home" ? 0 : buttons.length - 1]?.focus();
        } else if (e.key === "Tab") onClose();
      }}
    >
      <div className="track-menu-title">{title}</div>
      {actions.map((action) => {
        const { secondary } = action;
        const id = action.id || action.label;
        const button = (
          <button
            role="menuitem"
            key={id}
            disabled={action.disabled}
            aria-expanded={action.expanded}
            className={action.danger ? "menu-remove" : ""}
            onClick={() => {
              action.onSelect();
              if (!action.keepOpen) onClose();
            }}
          >
            {action.label}
          </button>
        );
        if (!secondary) return button;
        const expanded = expandedRow === id;
        return (
          <div className="database-menu-profile" key={id}>
            <div className="database-menu-row">
              {button}
              <button
                role="menuitem"
                aria-label={`Options for ${action.label}`}
                aria-expanded={expanded}
                onClick={() => setExpandedRow(expanded ? null : id)}
              >
                <MoreHorizontal size={14} />
              </button>
            </div>
            {expanded && (
              <button
                className="database-menu-hide"
                role="menuitem"
                onClick={() => {
                  secondary.onSelect();
                  onClose();
                }}
              >
                {secondary.label}
              </button>
            )}
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import "./IconMenu.css";

type Option<T extends string> = { value: T; label: string };
export function IconMenu<T extends string>({
  label,
  icon,
  value,
  options,
  onChange,
  active = false,
}: {
  label: string;
  icon: ReactNode;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<"first" | "last" | "selected">("selected");
  const id = useId();
  const current = options.find((option) => option.value === value);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !popup.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const bounds = popup.current.getBoundingClientRect();
    popup.current.style.left = `${Math.max(8, Math.min(anchor.right - bounds.width, innerWidth - bounds.width - 8))}px`;
    const below = anchor.bottom + 5;
    popup.current.style.top = `${Math.max(8, Math.min(below + bounds.height <= innerHeight - 8 ? below : anchor.top - bounds.height - 5, innerHeight - bounds.height - 8))}px`;
    const buttons = [
      ...popup.current.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const selected = popup.current.querySelector<HTMLButtonElement>(
      '[aria-checked="true"]',
    );
    (initialFocus.current === "last"
      ? buttons.at(-1)
      : initialFocus.current === "first"
        ? buttons[0]
        : selected || buttons[0]
    )?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !popup.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const resize = () => setOpen(false);
    const scroll = (event: Event) => {
      if (
        !(event.target instanceof Node) ||
        !popup.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        className={`icon-menu-trigger ${active ? "is-active" : ""}`}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={`${label}${current ? `: ${current.label}` : ""}`}
        onClick={() => {
          initialFocus.current = "selected";
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            initialFocus.current = event.key === "ArrowUp" ? "last" : "first";
            setOpen(true);
          }
        }}
      >
        {icon}
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={popup}
            className="icon-menu-popup"
            role="menu"
            aria-label={`${label} options`}
            onKeyDown={(event) => {
              const buttons = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button",
                ),
              ];
              const currentIndex = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              let index: number;
              if (event.key === "ArrowDown")
                index = (currentIndex + 1) % buttons.length;
              else if (event.key === "ArrowUp")
                index = (currentIndex - 1 + buttons.length) % buttons.length;
              else if (event.key === "Home") index = 0;
              else if (event.key === "End") index = buttons.length - 1;
              else if (event.key === "Tab") {
                trigger.current?.focus();
                setOpen(false);
                return;
              } else return;
              event.preventDefault();
              buttons[index]?.focus();
            }}
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                <span>{option.label}</span>
                <span className="icon-menu-check" aria-hidden="true">
                  {option.value === value && <Check size={14} />}
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

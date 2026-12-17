import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import "./Tutorial.css";
const steps = [
  {
    target: ".sources",
    title: "Choose a list",
    text: "Open a list on the left.",
  },
  {
    target: ".library-panes > .library-pane:first-child",
    title: "Pick your songs",
    text: "Select songs. Drag them into the set.",
  },
  {
    target: ".set-panel",
    title: "Shape the set",
    text: "Drag to reorder. Use ⋯ for anchors, locks and act breaks.",
  },
  {
    target: '.library-panes > [aria-label="Sideview"]',
    title: "Keep another list nearby",
    text: "Your running order and saved list tabs live here.",
  },
  {
    target: ".set-generate-bar",
    title: "Find the flow",
    text: "Generate, undo, then export.",
  },
];
export function Tutorial({
  onClose,
  onDemo,
}: {
  onClose: () => void;
  onDemo?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const advancing = useRef(false);
  const queuedAdvance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const step = steps[index];
  function cancelQueued() {
    if (queuedAdvance.current !== null) clearTimeout(queuedAdvance.current);
    queuedAdvance.current = null;
    advancing.current = false;
  }
  function next() {
    cancelQueued();
    if (indexRef.current === steps.length - 1) closeRef.current();
    else setIndex(indexRef.current + 1);
  }
  function previous() {
    cancelQueued();
    setIndex(Math.max(0, indexRef.current - 1));
  }
  const previousRef = useRef(previous);
  previousRef.current = previous;
  const nextRef = useRef(next);
  nextRef.current = next;
  useLayoutEffect(() => {
    advancing.current = false;
    const target = document.querySelector(step.target);
    const update = () => {
      const r = target?.getBoundingClientRect();
      if (r)
        setBox({
          left: Math.max(4, r.left - 5),
          top: Math.max(4, r.top - 5),
          width: Math.min(r.width + 10, innerWidth - r.left - 4),
          height: Math.min(r.height + 10, innerHeight - r.top - 4),
        });
    };
    update();
    const observer = new ResizeObserver(update);
    if (target) observer.observe(target);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step]);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (
        (event.target instanceof Element &&
          event.target.closest("[data-tutorial-control]")) ||
        advancing.current
      )
        return;
      advancing.current = true;
      const scheduledIndex = indexRef.current;
      // Let the real control receive its click before advancing the overlay.
      queuedAdvance.current = setTimeout(() => {
        queuedAdvance.current = null;
        if (indexRef.current === scheduledIndex) nextRef.current();
      }, 0);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelQueued();
        closeRef.current();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        nextRef.current();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        previousRef.current();
      }
    };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", keys, true);
    return () => {
      cancelQueued();
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", keys, true);
    };
  }, []);
  const cardWidth = Math.min(300, innerWidth - 24);
  const left = Math.max(
    12,
    Math.min(
      box.left + box.width / 2 - cardWidth / 2,
      innerWidth - cardWidth - 12,
    ),
  );
  const below = box.top + box.height + 22;
  const top = below + 164 < innerHeight ? below : Math.max(12, box.top - 175);
  const arrowX = left + cardWidth / 2,
    arrowY = top > box.top ? top : top + 155;
  const targetX = Math.max(
    box.left + 12,
    Math.min(arrowX, box.left + box.width - 12),
  );
  const targetY = top > box.top ? box.top + box.height + 3 : box.top - 3;
  return (
    <div className="tutorial-layer">
      <div className="tutorial-highlight" style={box} />
      <svg
        className="tutorial-arrow"
        width="100%"
        height="100%"
        aria-hidden="true"
      >
        <defs>
          <marker
            id="tour-arrow"
            markerWidth="7"
            markerHeight="7"
            refX="5"
            refY="3.5"
            orient="auto"
          >
            <path
              d="M0,0 L7,3.5 L0,7"
              fill="none"
              stroke="#d0f090"
              strokeWidth="1.5"
            />
          </marker>
        </defs>
        <path
          d={`M${arrowX},${arrowY} Q${targetX + 24},${(arrowY + targetY) / 2} ${targetX},${targetY}`}
          markerEnd="url(#tour-arrow)"
        />
      </svg>
      <div
        data-tutorial-card
        role="dialog"
        aria-label="Quick tutorial"
        className="tutorial-card"
        style={{ left, top, width: cardWidth }}
      >
        <header>
          <span>
            {index + 1} / {steps.length}
          </span>
          <button
            className="icon"
            aria-label="Close tutorial"
            data-tutorial-control
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <footer>
          {onDemo && (
            <button data-tutorial-control onClick={onDemo}>
              Try demo
            </button>
          )}
          {index > 0 && (
            <button data-tutorial-control onClick={previous}>
              Back
            </button>
          )}
          <button
            className="tutorial-next"
            data-tutorial-control
            onClick={next}
          >
            {index === steps.length - 1 ? "Done" : "Next"}
            <ArrowRight size={14} />
          </button>
        </footer>
      </div>
    </div>
  );
}

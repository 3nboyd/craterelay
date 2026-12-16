import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import "./Tutorial.css";
const steps = [
  {
    target: ".sources",
    title: "Choose a list",
    text: "Click a list on the left to open it in the main browser.",
  },
  {
    target: ".library-panes > .library-pane:first-child",
    title: "Pick your songs",
    text: "Select songs here. Drag them into the set, or right-click for options.",
  },
  {
    target: ".set-panel",
    title: "Shape the set",
    text: "Drag songs to reorder. Use ⋯ for anchors, locks and act breaks.",
  },
  {
    target: ".library-panes > .library-pane:last-child",
    title: "Keep another list nearby",
    text: "Your running order starts here. The bottom dots open other lists as tabs.",
  },
  {
    target: ".set-generate-bar",
    title: "Find the flow",
    text: "Generate arranges your songs. Undo takes you back. Export when you are ready.",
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
  const step = steps[index];
  function next() {
    if (index === steps.length - 1) onClose();
    else setIndex(index + 1);
  }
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
    const click = (e: MouseEvent) => {
      if (
        (e.target as Element)?.closest("[data-tutorial-card]") ||
        advancing.current
      )
        return;
      const r = document.querySelector(step.target)?.getBoundingClientRect();
      if (
        r &&
        e.clientX >= r.left - 12 &&
        e.clientX <= r.right + 12 &&
        e.clientY >= r.top - 12 &&
        e.clientY <= r.bottom + 12
      ) {
        advancing.current = true;
        setTimeout(() => nextRef.current(), 0);
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", escape);
    };
  }, [step, onClose]);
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
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <small>Click in the highlighted area to try it and continue.</small>
        <footer>
          {onDemo && <button onClick={onDemo}>Try demo</button>}
          {index > 0 && (
            <button onClick={() => setIndex(index - 1)}>Back</button>
          )}
          <button className="tutorial-next" onClick={next}>
            {index === steps.length - 1 ? "Done" : "Next"}
            <ArrowRight size={14} />
          </button>
        </footer>
      </div>
    </div>
  );
}

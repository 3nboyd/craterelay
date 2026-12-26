import { useId } from "react";
import { CircleHelp } from "lucide-react";
import type { CutSuggestion, Track } from "./types";

export function HarmonySuggestions({
  suggestions,
  byId,
  onKeep,
  onRemove,
}: {
  suggestions: CutSuggestion[];
  byId: Map<string, Track>;
  onKeep: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const helpId = useId();
  return (
    <aside className="harmony-suggestions" aria-label="Suggested cuts">
      <header>
        <h2>Suggested cuts</h2>
        <span className="harmony-help">
          <button
            className="icon"
            type="button"
            aria-label="Why these tracks are suggested"
            aria-describedby={helpId}
          >
            <CircleHelp size={15} />
          </button>
          <span id={helpId} role="tooltip">
            Removing one of these tracks could improve how its neighbors mix by
            key. Harmony Fit scores how well each track matches its neighbors
            using the generated keys. A score of 100 is a perfect match.
          </span>
        </span>
      </header>
      <ul>
        {suggestions.map(({ trackId }) => {
          const track = byId.get(trackId);
          if (!track) return null;
          return (
            <li key={trackId}>
              <div className="suggested-track">
                <strong title={track.title}>{track.title}</strong>
                <span title={track.artist}>{track.artist}</span>
              </div>
              <div className="harmony-actions">
                <button className="button" type="button" onClick={() => onKeep(trackId)}
                  aria-label={`Keep ${track.title} as a priority track`}>
                  Keep
                </button>
                <button className="button" type="button" onClick={() => onRemove(trackId)}
                  aria-label={`Remove ${track.title} from the set`}>
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

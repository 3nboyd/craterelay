import type { Entry } from "./types";

/** Move an existing selection as one group, retaining its current set order. */
export function reorderEntries(
  entries: Entry[],
  ids: string[],
  beforeId: string | null,
): Entry[] {
  const selected = new Set(ids);
  if (!ids.length || (beforeId !== null && selected.has(beforeId)))
    return entries;
  const moving = entries.filter((entry) => selected.has(entry.trackId));
  if (!moving.length || moving.length !== selected.size) return entries;
  const remaining = entries.filter((entry) => !selected.has(entry.trackId));
  const index =
    beforeId === null
      ? remaining.length
      : remaining.findIndex((entry) => entry.trackId === beforeId);
  if (index < 0) return entries;
  return [...remaining.slice(0, index), ...moving, ...remaining.slice(index)];
}

/** Manual moves can cross acts. Pins and adjacent locked pairs still apply. */
export function reorderError(before: Entry[], after: Entry[]): string | null {
  if (
    before.length !== after.length ||
    new Set(after.map((entry) => entry.trackId)).size !== before.length
  ) {
    return "Reordering must keep every song exactly once.";
  }
  const positions = new Map(
    after.map((entry, index) => [entry.trackId, index]),
  );
  if (before.some((entry) => !positions.has(entry.trackId)))
    return "Reordering must keep every song exactly once.";
  for (let index = 0; index < before.length; index++) {
    const entry = before[index];
    if (
      (entry.locked || entry.anchor?.kind === "position") &&
      positions.get(entry.trackId) !== index
    ) {
      return "Unpin or unlock that position before moving songs across it.";
    }
    if (entry.anchor?.kind === "progress") {
      const progress = Number(entry.anchor.value);
      if (
        Number.isFinite(progress) &&
        positions.get(entry.trackId) !==
          Math.round(((before.length - 1) * progress) / 100)
      ) {
        return "Keep exact progress anchors in place, or clear the anchor before reordering.";
      }
    }
    if (entry.transitionLocked) {
      const next = before[index + 1];
      if (
        !next ||
        positions.get(next.trackId) !== positions.get(entry.trackId)! + 1
      ) {
        return "Unlock the next pair before separating these songs.";
      }
      if (entry.breakAfter)
        return "Remove the act break before locking a pair across it.";
    }
  }
  return null;
}
export function canReorderEntries(before: Entry[], after: Entry[]): boolean {
  return reorderError(before, after) === null;
}

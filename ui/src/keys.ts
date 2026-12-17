export type KeyNotation = "standard" | "camelot";
export type MusicalKey = { pitch: number; mode: "major" | "minor" };
const minorPitches = [8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6, 1];
const majorPitches = [11, 6, 1, 8, 3, 10, 5, 0, 7, 2, 9, 4];
const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const colors = [
  "#b1a3ed",
  "#d3a3ed",
  "#eaa3da",
  "#eda3aa",
  "#edb7a3",
  "#e6d494",
  "#c7dc91",
  "#9bdbad",
  "#8dd8ce",
  "#8dc9e4",
  "#97b1ee",
  "#a59bef",
];

export function parseKey(value: string | null | undefined): MusicalKey | null {
  const text = value?.trim().replaceAll("♯", "#").replaceAll("♭", "b");
  if (!text) return null;
  const camelot = /^([1-9]|1[0-2])([ABab])$/.exec(text);
  if (camelot) {
    const minor = camelot[2].toUpperCase() === "A";
    return {
      pitch: (minor ? minorPitches : majorPitches)[Number(camelot[1]) - 1],
      mode: minor ? "minor" : "major",
    };
  }
  const open = /^([1-9]|1[0-2])([dmDM])$/.exec(text);
  if (open) {
    const minor = open[2].toLowerCase() === "m";
    const index = (Number(open[1]) + 6) % 12;
    return {
      pitch: (minor ? minorPitches : majorPitches)[index],
      mode: minor ? "minor" : "major",
    };
  }
  const named = /^([A-Ga-g])([#b]?)\s*(m|min|minor|maj|major)?$/.exec(text);
  if (!named) return null;
  const pitches: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const accidental = named[2] === "#" ? 1 : named[2] === "b" ? -1 : 0;
  return {
    pitch: (pitches[named[1].toUpperCase()] + accidental + 12) % 12,
    mode:
      named[3]?.startsWith("m") && !named[3].startsWith("maj")
        ? "minor"
        : "major",
  };
}

export function keyDisplay(
  value: string | null | undefined,
  notation: KeyNotation,
  shift = 0,
) {
  const parsed = parseKey(value);
  if (!parsed)
    return { label: value?.trim() || "—", color: "#a8b2ad", known: false };
  const pitch = (((parsed.pitch + shift) % 12) + 12) % 12;
  const wheel = parsed.mode === "minor" ? minorPitches : majorPitches;
  const index = wheel.indexOf(pitch);
  return {
    label:
      notation === "camelot"
        ? `${index + 1}${parsed.mode === "minor" ? "A" : "B"}`
        : `${names[pitch]}${parsed.mode === "minor" ? "m" : ""}`,
    color: colors[index],
    known: true,
  };
}

const intervalLabels = [
  "P1",
  "m2",
  "M2",
  "m3",
  "M3",
  "P4",
  "TT",
  "P5",
  "m6",
  "M6",
  "m7",
  "M7",
];
const intervalNames = [
  "perfect unison",
  "minor second",
  "major second",
  "minor third",
  "major third",
  "perfect fourth",
  "tritone",
  "perfect fifth",
  "minor sixth",
  "major sixth",
  "minor seventh",
  "major seventh",
];

/** Directed ascending pitch-class distance; key mode does not change the tonic. */
export function keyInterval(
  from: string | null | undefined,
  to: string | null | undefined,
): { label: string; description: string; semitones: number | null } {
  const left = parseKey(from),
    right = parseKey(to);
  if (!left || !right)
    return {
      label: "—",
      description: `Interval unavailable: ${from || "Unknown key"} → ${to || "Unknown key"}`,
      semitones: null,
    };
  const semitones = (right.pitch - left.pitch + 12) % 12;
  return {
    label: intervalLabels[semitones],
    semitones,
    description: `${names[left.pitch]} ${left.mode} → ${names[right.pitch]} ${right.mode} · ${intervalNames[semitones]} · ${semitones} semitones ascending`,
  };
}

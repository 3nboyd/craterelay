import type { Track, Collection } from "./types";
const names = [
  ["Afterglow", "Mira Sol", 118, "Am"],
  ["Soft Focus", "Parallel People", 120, "C"],
  ["Night Window", "Juniper Club", 122, "Gm"],
  ["Open Water", "Isla Blue", 123, "Dm"],
  ["The Long Way", "Mira Sol", 124, "F"],
  ["Green Room", "Northside", 125, "Am"],
  ["Everybody In", "Parallel People", 126, "C"],
  ["City Lights", "Juniper Club", 128, "G"],
  ["Hold The Floor", "Northside", 129, "Em"],
  ["Daybreak", "Isla Blue", 124, "Dm"],
];
export const demoTracks: Track[] = names.map(
  ([title, artist, bpm, key], i) => ({
    id: `demo-${i}`,
    title: String(title),
    artist: String(artist),
    bpm: Number(bpm),
    key: String(key),
    album: "Studio demo",
    genre: i < 4 ? "Afro House" : "House",
    duration: 180 + i * 13,
    rating: null,
    playCount: null,
    explicitness: "unknown",
    cues: [{ type: "cue", position: 16, number: "1", name: "Intro", raw: {} }],
    path: `/Demo music/${title}.mp3`,
    originalPath: `/Demo music/${title}.mp3`,
    folder: "/Demo music",
    source: "Fictional demo",
    warnings: ["Fictional demo. No audio file is included."],
    raw: {},
  }),
);
export const demoLists: Collection[] = [
  {
    id: "demo-house",
    name: "Night drive",
    group: "Demo",
    kind: "playlist",
    trackIds: demoTracks.map((t) => t.id),
  },
  {
    id: "demo-warm",
    name: "Warm up",
    group: "Demo",
    kind: "playlist",
    trackIds: demoTracks.slice(0, 4).map((t) => t.id),
  },
];

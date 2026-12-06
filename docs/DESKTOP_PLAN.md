# Desktop interaction model

The library is on the left, the manual set graph on the right, and the brief is inline above both. The sidebar changes the source being browsed. Search keeps current-source matches first and appends a separate Other folders group of additional library matches in the same scroll box.

A graph card contains track title/artist, source BPM/key, preview, pin, lock, must-play and manual movement controls. Embedded artwork is optional. Left-to-right order is the actual manual set; card height reflects BPM. Connecting lines show sequence only, without scoring.

Pinning a track from the library adds it to the end as an anchored slot in one click. Pinning an existing card anchors its current slot. Its anchor badge opens an inline editor for the current slot, elapsed minutes:seconds, clock time or percentage progress. Time anchors record intent; they do not silently retime the manual set.

Set length, clock start, transition style and ±1-semitone permission are directly editable. Additional rules use an inline disclosure. The settings gear opens a full page for application preferences; the set brief never requires a modal.

Exports create new files. Numbered text is a simple artist/title list and requires no media access. M3U8 and VirtualDJ lists contain ordered audio references. Project JSON reopens against the same imported catalog and preserves editing intent. Vendor databases and music tags remain untouched.

Generation is connected to the standalone Python greedy core. The graph remains a view of the resulting order and shows suggested controller key shifts when used. Why this order exposes heuristic transition costs and assumptions. Failed generation preserves the previous set; successful generation can be undone. See ENGINE_CONTRACT.md and ALGORITHM_GUIDE.md.

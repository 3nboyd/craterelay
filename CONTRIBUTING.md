# Contributing

Crate Relay is a local DJ set planner built with Electron, React/TypeScript and Python. The `full-software` branch is the development branch; `final-project` preserves the coursework version.

Follow the setup in the README, then run:

```sh
npm test
npm run test:audio
npm run build
npm run test:release
```

The release walkthrough launches Electron using a fictional library in an isolated `work/` directory. It checks planning, editing, persistence and export, and writes screenshots there. It requires a graphical desktop. Python tests and the UI build can run without one.

Keep changes focused and explain the behavior they change. Add meaningful tests for planner rules, adapters and project compatibility. For UI changes, include a screenshot using fictional tracks. Describe the operating system and commands you tested; do not claim platform coverage from a build alone.

## Project layout

- `backend/craterelay/planner.py`: pure sequencing and bounded improvement.
- `scoring.py` and `parsing.py`: transition preferences and key normalization.
- `planning_service.py`: application boundary and independent output validation.
- `catalog.py`, `csv_import.py`, `projects.py`: read-only imports, local persistence and project compatibility.
- `ui/src/`: set builder, direct graph controls, previews and settings.
- `desktop/`: native dialogs, IPC, Python lifecycle and local media streaming.
- `scripts/`: packaging and reproducible desktop checks.

Preserve unknown metadata and original fields. Do not infer energy from tempo, explicitness from song titles, or identity from a title match. Keep source libraries and audio read-only, exports as new files, and planning usable offline. Any new hard rule must be validated after optimization too.

Use tiny synthetic files to reproduce adapter bugs. Never submit copyrighted audio, private catalogs, personal paths, database backups or credentials. A minimal redacted schema/sample and the exact error are usually enough.

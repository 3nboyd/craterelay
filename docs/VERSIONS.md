# Project versions

Both versions live in https://github.com/3nboyd/craterelay.

| Branch | Purpose |
| --- | --- |
| `main` | Earlier prototype, left unchanged by the December 6 version split. |
| `full-software` | Active open source desktop app with adjustable scoring, constraints, CSV import and bounded local improvement. Continue software development here. |
| `final-project` | Simpler greedy planner for the Data Structures video, using lists, dictionaries and sets. |

To work on the open source version:

```sh
git switch full-software
npm run build
npm run bundle:python
npx electron-builder --mac --dir --publish never
```

To return to the class version, use `git switch final-project` and rebuild with the same commands. Commit any edits before switching. Generated build folders are shared between branches, so switching source alone does not change an already-packaged app.

A fresh clone can select either branch with `git clone --branch final-project https://github.com/3nboyd/craterelay.git` (replace the branch with `full-software` for the fuller version). Install dependencies using that branch's README.

The full software version is a development preview, not a claim that all planned production features are finished. Windows execution and signing/notarization are still unverified. Private music, metadata snapshots and personal application catalogs are never part of these source branches.

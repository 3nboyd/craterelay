# Security

Crate Relay reads local library exports and audio files. Imports use a hardened XML parser, the renderer is sandboxed, IPC is scoped to the main frame, and exports create new files rather than overwriting existing files.

Report a vulnerability privately through [GitHub security advisories](https://github.com/3nboyd/craterelay/security/advisories/new) when available. If private reporting is unavailable, open an issue asking for a private contact without posting exploit details or personal files.

Include the affected commit, operating system, a minimal synthetic reproduction, and the expected impact. Do not attach real music libraries, secrets or private metadata.

Desktop previews are unsigned unless their release notes explicitly say otherwise. Support and verification are described in the README; no independent security audit is claimed.

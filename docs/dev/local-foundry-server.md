# Local Foundry VTT Dev Server (WSL)

## Layout

Foundry VTT runs from its **Node.js** build inside WSL, next to the source code, and is opened
from the Windows browser at `http://localhost:30000` (WSL 2 forwards `localhost`).

```text
~/Work/foundry/foundry-dev/
├── app/        # Foundry VTT Node.js build (unzipped FoundryVTT-Node-<build>.zip)
├── node/       # Node.js version required by Foundry (see app/package.json "engines")
├── data/       # Foundry user data: Config/, Data/{modules,systems,worlds}, Logs/
└── start.sh    # starts the server
```

Foundry v14 requires a newer Node.js than this project's toolchain. Keep a dedicated Node.js in
`node/` (official tarball, checksum verified) so the system Node.js stays untouched.

`start.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
exec "$ROOT/node/bin/node" "$ROOT/app/main.js" --dataPath="$ROOT/data" --port=30000 "$@"
```

`data/Config/options.json` must have `dataPath` set to the WSL `data/` folder. Disable `upnp`
for a local-only server.

## Live Synchronization

`vite.config.ts` reads the gitignored `foundryconfig.json` (copy `foundryconfig.json.example`):

```json
{ "dataPath": "/home/<user>/Work/foundry/foundry-dev/data/Data" }
```

Every build copies `dist/` into `<dataPath>/modules/pp-dice`. In watch mode:

```bash
npm run dev
```

## Reloading in Foundry

Press `F5` in the browser to reload the world with the newly compiled module code.

# Fitboii frontend

React 19 + TypeScript + Vite. The app has two explicit runtimes:

| Command | Runtime | Backend required? |
| --- | --- | --- |
| `npm run dev` | Hybrid development mode with login/register and API calls | Yes, FastAPI on `:8000` |
| `npm run build` then `npm run preview` | Fully static, local-only production build | **No** |

Production static mode opens directly in guest mode, ignores stale JWTs, and has no login, registration, account, password, invite, or admin UI. The backend remains in the repository for hybrid development, but is not needed by the deployed static artifact.

## Run and verify

Use the Ubuntu system Node 22 (`/usr/bin/node`, currently v22.24.0). If another Node version is first on PATH:

```bash
export PATH=/usr/bin:/bin
cd /home/tjard/code/fitness-app/frontend
npm run dev
```

Hybrid development uses http://localhost:5173 and proxies `/api` to FastAPI on http://localhost:8000.

Create and serve the fully static production build:

```bash
cd /home/tjard/code/fitness-app/frontend
export PATH=/usr/bin:/bin
npm run build
npm run preview -- --host 127.0.0.1
```

The preview is http://127.0.0.1:4173. Root deployments use `dist/` at the domain root. For repository-subpath hosting, see GitHub Pages below.

Checks:

```bash
cd /home/tjard/code/fitness-app/frontend
export PATH=/usr/bin:/bin
npm test
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

## Local data and manual transfer

Production data lives in IndexedDB in the current browser/profile on the current device. It is not encrypted by the app and is not automatically synchronized. Clearing site data, using a different browser/profile, or losing the device can lose access to it.

Use **Me → Backup & restore** to move data manually. Backup files contain personal fitness data; share them carefully.

### JSON: full-fidelity backup

**Download JSON backup** includes schema version and timestamp plus:

- workouts and sets, including session notes, start timestamp, and duration;
- daily check-ins;
- settings;
- ordered preferred-exercise names, including an intentionally empty list.

**Merge JSON** keeps existing workout IDs, check-in dates, settings, and preferences. It imports missing records and reports duplicates skipped. **Replace from JSON** requires confirmation and atomically replaces all local data; records absent from the file are removed. Download a current backup before replacing.

JSON is the recommended format for phone ↔ PC transfer and for preserving distinct sessions with the same date and workout name.

### CSV: workouts and daily check-ins only

**Export CSV** retains the combined format and range/all scopes. The current identity-aware format includes workout IDs, exercise-block instance IDs, session notes/start/duration, quoted CR/CRLF handling, and reversible spreadsheet-formula escaping. **Import CSV** matches exercise names against the bundled catalog and merges without overwriting existing data.

CSV limitations and duplicate rules:

- Settings and preferred exercises are not included; use JSON for those.
- Empty workouts and exercise blocks use explicit empty-set marker rows and round-trip; contradictory empty-marker/set rows are rejected.
- Duplicate workout IDs and check-in dates are reported and skipped. Distinct same-name sessions and repeated exercise blocks keep their separate instance IDs and are preserved. Exercise-instance IDs must be unique within a workout.
- Legacy 15-column workout files require explicit confirmation because they lack instance IDs. After confirmation, same date + workout name sessions are grouped, identical rows collapsed, and existing date/name duplicates skipped. Legacy daily-only files need no confirmation. Use the current CSV or JSON when stable identities matter.
- Reimporting the same current file is idempotent. Identical duplicate rows are deduplicated; conflicting duplicate sets/check-ins are rejected.
- Formula-leading text, including values led by whitespace or control characters, is prefixed with `~fitboii:` for spreadsheet safety. The current importer reverses that encoding; the prefix can be visible when opening the CSV in a spreadsheet.
- Unknown exercise names and malformed rows are rejected before writing.

## Offline / installable static build

`npm run build` runs `scripts/generate-sw.mjs` after Vite. It:

- hashes the emitted files into a versioned cache name;
- generates `dist/sw.js` with every emitted asset precached, including the lazy **2,876-exercise** catalog chunk;
- verifies every precache URL and manifest icon exists;
- copies `index.html` to `404.html` for static-host SPA fallback.

`public/_redirects` provides the Cloudflare Pages SPA fallback, and `public/_headers` prevents stale service-worker caching while allowing immutable hashed assets. The manifest and generated PNG icons support Add to Home Screen/install prompts.

The first online visit must install the service worker. After installation, the app shell, catalog, and IndexedDB data are available offline. Offline installation and iOS/Android prompts still need a real-device browser check; unit tests and artifact inspection do not replace that check.

The complete exercise catalog is intentionally **public** in the static JavaScript bundle. It cannot be made secret while also being available offline.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds, and deploys `main` and `feat/static-public` with GitHub Actions. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. The project site is:

https://tjarddewolf.github.io/fitness-app/

Pages builds set `VITE_BASE_PATH=/fitness-app/`. Vite asset URLs, the React Router basename, the web manifest, service-worker registration/precache, and the offline fallback all use that base. The generated `404.html` provides the SPA deep-link fallback. Root deployments remain the default when `VITE_BASE_PATH` is unset.

To reproduce the Pages build locally:

```bash
cd /home/tjard/code/fitness-app/frontend
export PATH=/usr/bin:/bin
export VITE_BASE_PATH=/fitness-app/
npm run build
npm run preview
```

Open `http://localhost:4173/fitness-app/`. Run `unset VITE_BASE_PATH` before a root build.

Pages availability for private repositories depends on the GitHub plan. This deployment assumes a public repository; the bundled exercise catalog is public, while workout data remains in each browser's local storage.

## Cloudflare Pages phone preview

No custom domain is required; Cloudflare supplies a `pages.dev` URL. Wrangler and Cloudflare authentication are not bundled with the app.

```bash
cd /home/tjard/code/fitness-app/frontend
export PATH=/usr/bin:/bin
npm run build
npx wrangler login
npx wrangler pages deploy dist --project-name fitboii --branch feat/static-public
```

Follow the interactive prompt to create the `fitboii` project on the first deployment. The feature-branch deployment provides a preview URL for a phone. After merging to `main`, deploy the production branch with:

```bash
npx wrangler pages deploy dist --project-name fitboii --branch main
```

For Git-based Pages builds instead, set the project root to `frontend`, the build command to `npm run build`, and the output directory to `dist`.

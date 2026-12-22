# SongCollector

SongCollector turns a youth team's walk-up song requests into a game-day setup sheet. Players use one team link to submit a song and an optional start time. Coaches review the lineup and download it as CSV or plain text.

**Status:** MVP deployed on Azure. Team boards are public, and coach tools use a shared admin token.

[Open SongCollector](https://calm-flower-078db380f.7.azurestaticapps.net/) · [Run locally](#run-locally) · [BallparkDJ setup](docs/ballparkdj.md) · [HTTP API](docs/api.md) · [Architecture and operations](docs/architecture.md)

![River City Comets team board showing three players' jersey numbers, song choices, artists, and start times](docs/team-board.png)

*Local demo with a fictional team and players. Riley (#07) chose “We Will Rock You” starting at 0:05.*

## From team link to game day

1. **Share the team link.** Create a team in **Coach admin** and select **Copy team link**. Anyone with the link can see the lineup and submit a choice.
2. **Pick a song.** Players can paste a YouTube link or browse the catalog by genre, era, or vibe. SongCollector warns about repeat songs and asks for confirmation if a jersey number is already taken.
3. **Review the lineup.** Coaches can preview a BallparkDJ CSV before importing it, correct or remove entries, and copy individual links. The [setup exports](docs/ballparkdj.md) are reference sheets, not verified BallparkDJ import files.

## Run locally

Use Node.js 22, npm 10 or newer, and [Azure Functions Core Tools v4](https://learn.microsoft.com/azure/azure-functions/functions-run-local). From the root of a fresh checkout, run these commands in PowerShell:

```powershell
npm ci
Copy-Item .\api\local.settings.example.json .\api\local.settings.json
```

Replace `ADMIN_TOKEN` in `api/local.settings.json` with a long random value. The seed command reads the shell environment, not the Functions settings file. Match the example's local storage settings before starting the app:

```powershell
$env:STORAGE_BACKEND = 'local'
$env:SONGCOLLECTOR_DATA_DIR = Join-Path $PWD '.local-data'
npm run seed
npm run dev
```

Open `http://localhost:5173/teams/arlington-sage-12u-purple` and select **Find a song** to try the sample team. To review your submission, open **Coach admin** and enter the token you set above.

Vite proxies `/api` to Functions on `http://localhost:7071`. Local storage writes `.local-data/songcollector.json` atomically. Git ignores the data directory and `api/local.settings.json`.

## Development

This TypeScript monorepo uses npm workspaces. The [React 19 and Vite frontend](app) calls an [Azure Functions v4 API](api). The [shared package](shared) contains Zod contracts, YouTube and timestamp helpers, duplicate matching, and exporters.

Run these commands from the repository root:

```text
npm ci            Install locked workspace dependencies
npm run dev       Start Vite and Azure Functions together
npm run seed      Load songs and create the sample team if missing
npm run lint      Run ESLint
npm run typecheck Type-check every workspace
npm run test      Run unit, API integration, repository, and React tests
npm run build     Build the frontend, Functions bundle, and shared package
```

Local storage initializes the catalog from [data/songs.json](data/songs.json). `npm run seed` validates and upserts the catalog into the selected backend (local or Cosmos) and creates `Arlington Sage 12U Purple` only if absent.

## Configuration

Use [.env.example](.env.example) as a reference. Azure Functions reads values from `api/local.settings.json` locally and application settings in Azure.

| Setting | Required | Purpose |
| --- | --- | --- |
| `ADMIN_TOKEN` | For admin APIs | Shared MVP coach token. Missing means admin endpoints return a configuration error. |
| `STORAGE_BACKEND` | No | `local` (default) or `cosmos`. |
| `SONGCOLLECTOR_DATA_DIR` | Local only | Directory containing `songcollector.json`; defaults to `.local-data` relative to the process. |
| `YOUTUBE_API_KEY` | No | Enables coach YouTube searches during import. Catalog matches and manual links work without it. |
| `COSMOS_ENDPOINT` | Cosmos | Cosmos account endpoint. |
| `COSMOS_KEY` | Cosmos | Cosmos account key. |
| `COSMOS_DATABASE` | Cosmos | Database name. |
| `COSMOS_CONTAINER` | Cosmos | Shared container name. |

Selecting `cosmos` with any missing Cosmos setting fails explicitly. The application never silently falls back to local disk.

## Deployment

**Pushes to `main` deploy to production**, including documentation-only changes. See [Azure deployment](docs/architecture.md#azure-deployment-status) for the build, hosting, and Cosmos DB configuration and [monitoring and alerts](docs/architecture.md#monitoring-and-alerts) for thresholds and costs.

## Product and security notes

- The admin token is sent only in `X-Admin-Token`. The UI holds it in React memory: never source code, URLs, local storage, cookies, or application records.
- The shared token is an MVP control. Replace it with Microsoft Entra ID or Static Web Apps authentication before wider multi-coach use.
- Local JSON is for one local API process. Use Cosmos for concurrent production writes.
- YouTube previews create a `youtube-nocookie.com` iframe only after Play is pressed, do not autoplay, and retain an external YouTube link.
- Song examples are starting points, not rankings, release claims, or content-safety certifications. Review every full track and timing before use.
- SongCollector never downloads, proxies, caches, modifies, or redistributes audio.

## Troubleshooting

- **`func` is not recognized:** install Azure Functions Core Tools v4, then restart the terminal.
- **Admin returns 503:** set `ADMIN_TOKEN`; for Cosmos also confirm every `COSMOS_*` value.
- **Admin returns 401:** enter the exact runtime token. Refreshing the page intentionally clears the UI token.
- **Team or catalog is empty:** run `npm run seed` with the same storage environment used by the API.
- **Cosmos partition errors:** recreate or migrate the container with partition key path `/partitionKey`; the path cannot be changed in place.
- **A preview will not play:** embedding can be disabled by the uploader. Use the always-visible external YouTube link.

## License

[Apache License 2.0](LICENSE) covers the SongCollector code, not the music or videos linked from the catalog.

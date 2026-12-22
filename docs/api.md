# HTTP API

The base path is `/api`. JSON success responses are `{ "data": value }`; JSON errors are `{ "error": { "code", "message", "fieldErrors?", "details?" } }`.

## Public routes

| Method | Route | Result |
| --- | --- | --- |
| `GET` | `/teams/slug/:slug` | Team by public slug |
| `GET` | `/teams/:teamId` | Team by ID |
| `GET` | `/teams/:teamId/selections` | That team's selections only |
| `POST` | `/teams/:teamId/selections` | Created selection and warnings |
| `GET` | `/songs` | Curated catalog |
| `GET` | `/songs/:songId` | Catalog song |

BallparkDJ import and YouTube lookup are admin-protected:

| Method | Route | Result |
| --- | --- | --- |
| `POST` | `/teams/:teamId/import/ballparkdj/preview` | Parse CSV, match catalog titles, identify conflicts, and return row-level actions |
| `POST` | `/teams/:teamId/import/ballparkdj/confirm` | Apply explicitly selected create/update/skip actions |
| `GET` | `/youtube/search?title=…&artist=…` | Return up to five coach-selectable YouTube candidates |

### BallparkDJ review and confirmation

Preview accepts `{ "csv": "..." }` (up to 2,000,000 UTF-8 bytes and 250 nonempty data rows). Supported columns are `Number, FirstName, LastName, SongName, SongStart, SongLength, SongOverlap`. Keep `Number` as a string. `SongStart` accepts whole seconds or `m:ss`; a malformed value is returned as `invalidStartTime` for correction. Preview never writes selections.

The response includes `rows`, the team's `selections` for comparison, and `matched`, `unmatched`, `conflicts` counts. Each row identifies the source by `rowId` and `lineNumber`. `matchingSelectionIds` is the union of normalized name and jersey matches; a sole candidate may be suggested as `existingSelectionId`. Neither names nor jerseys identify an update. Only complete, unambiguous new catalog matches default to `create`. All other actions default to `skip`, including repeated names or jerseys within a file. These preview counts are not write counts.

Confirm accepts 1–250 rows with distinct `rowId` values:

```json
{
  "rows": [
    { "rowId": "ballpark-row-1", "action": "skip" },
    {
      "rowId": "ballpark-row-2", "action": "update",
      "existingSelectionId": "cf926987-8192-469d-9812-9d71e44ea70e",
      "playerName": "Taylor", "jerseyNumber": "07", "songTitle": "Happy",
      "artist": "Pharrell Williams", "youtubeUrl": "https://youtu.be/ZbZSe6N_BXs",
      "songId": "happy", "startTime": "0:32", "allowDuplicateJersey": false
    }
  ]
}
```

`skip` needs no player data. Both `create` and `update` require valid full selection fields. `update` requires a selection UUID on this team. Missing, vanished or foreign targets fail, as do **all** updates targeting the same selection in a batch; none become creates. A jersey used by another selection needs separate `allowDuplicateJersey: true` authorization. An edited artist or a different video ID is stored as custom metadata, not overwritten by the catalog. Equivalent YouTube links for an untouched match retain its catalog identity. Search is optional: `YOUTUBE_API_KEY` enables official Data API suggestions; manual links work without it.

Confirmation is not atomic. HTTP 200 returns `{ "data": { "created": 1, "updated": 0, "skipped": 2, "failed": [{ "rowId": "ballpark-row-4", "message": "..." }] } }`. Refresh the lineup after writes and retry only identified failures. If the response is lost, incomplete, or a server error leaves the outcome uncertain, read the lineup and reconcile rather than resending. A failed lineup refresh does not undo confirmed writes.

Create-selection body:

```json
{
  "playerName": "Taylor",
  "jerseyNumber": "07",
  "songTitle": "Happy",
  "artist": "Pharrell Williams",
  "youtubeUrl": "https://youtu.be/ZbZSe6N_BXs",
  "startTime": "0:08",
  "songId": "happy",
  "allowDuplicateJersey": false
}
```

`startTime` and `songId` are optional. On public creation, a supplied `songId` resolves canonical catalog metadata rather than trusting duplicated fields. A blank catalog cue uses the recommendation; a blank custom cue is unspecified. Explicit `0:00` means zero. Saved cues are integer `startTimeSeconds` values. A successful duplicate song looks like:

```json
{
  "data": {
    "selection": { "id": "..." },
    "warnings": [{ "code": "DUPLICATE_SONG", "message": "Jordan already selected this song.", "selectionId": "...", "playerName": "Jordan" }]
  }
}
```

A jersey collision returns `409` with code `DUPLICATE_JERSEY` and `details.existingSelection`. Retry the same request with `allowDuplicateJersey: true` only after an explicit user choice.

## Admin routes

Send `X-Admin-Token: value` on every request. Wrong or absent credentials return `401 UNAUTHORIZED`. When the server has no `ADMIN_TOKEN`, admin routes return `503 STORAGE_CONFIGURATION_ERROR`.

| Method | Route | Result |
| --- | --- | --- |
| `GET` | `/teams` | All teams |
| `POST` | `/teams` | Create a team |
| `PATCH` | `/teams/:teamId` | Update name, slug, or division |
| `PATCH` | `/selections/:selectionId` | Correct selection fields |
| `DELETE` | `/selections/:selectionId` | Delete; returns `204` |
| `GET` | `/teams/:teamId/export.csv` | UTF-8 CSV attachment |
| `GET` | `/teams/:teamId/export.txt` | Plain-text setup attachment |

Create team accepts `name`, `slug`, and optional `ageDivision`. Update bodies are partial but must contain at least one editable field. Selection update accepts partial create fields. Changing an existing song's artist or recording detaches the catalog ID. Without a new catalog choice, omit `startTime` to keep the cue or send `""` to clear it. Both exports include the saved time and a YouTube link at that cue, and are setup aids only.

## Error codes

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `INVALID_JSON` | Body was not valid JSON |
| 400 | `VALIDATION_ERROR` | Schema, YouTube URL, or timestamp failed validation |
| 401 | `UNAUTHORIZED` | Admin token missing or incorrect |
| 404 | `NOT_FOUND` | Team, song, or selection does not exist |
| 409 | `SLUG_CONFLICT` | Team slug is already used |
| 409 | `DUPLICATE_JERSEY` | Explicit override is required |
| 503 | `STORAGE_CONFIGURATION_ERROR` | Admin token/storage configuration is incomplete |
| 500 | `INTERNAL_ERROR` | Safe unexpected-error response |

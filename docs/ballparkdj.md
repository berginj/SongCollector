# BallparkDJ coach workflow

## Review an incoming CSV

1. Open the team in Coach admin and choose **Import BallparkDJ CSV**. Select a file or paste its contents (2 MB, up to 250 players). Keep jerseys such as `07` as text. **Preview import** does not change the lineup.
2. Compare each incoming player, jersey, recording and start with the saved choices. **Skip** keeps existing selections. Only ready new catalog matches start on **Create**. Shared names, shared numbers, mismatches and incomplete rows start on **Skip**.
3. Choose **Update** only to replace a specific saved selection. If several choices match, select the correct one. **Create** adds a separate entry; it does not replace anyone. Reusing another player's number requires a separate checkbox. Changing a name or number resets the decision to Skip.
4. Use **Edit details** to correct a row. For an unmatched recording, enter an artist and paste the YouTube link or use **Find link** if configured. Changing the artist or recording makes the choice custom. Listen to the version you intend to use. Enter a cue as `m:ss`; `0:00` means the beginning. Blank uses a new catalog choice's recommendation if available, otherwise no cue.
5. Check the Create, Update and Skip totals before **Confirm and apply**. The result counts saved and skipped rows separately from failures. Correct the indicated CSV rows and **Retry failed rows**. Successful entries are not sent again.

If the result is **unknown**, do not repeat the import. Compare the attempted rows with the current lineup. Use **Refresh lineup** to read it again without saving; start a new review only for changes still needed. If a refresh fails after a confirmed save, the save still stands. Refresh again before making further changes. Keep this dialog open to retain unsaved corrections.

## Prepare for game day

SongCollector provides two coach-oriented exports:

- CSV: UTF-8 with a byte-order mark, CRLF rows, RFC-style quoting, and columns `Player Name`, `Jersey Number`, `Song Title`, `Artist`, `Start Time`, and `YouTube URL`.
- Plain text: one readable player block at a time, followed by an explicit review notice.

Both use the saved cue shown in the lineup. The recording link opens at that time, as do **Open on YouTube** and the coach's **Copy link**. A blank CSV start or “not specified” in the text means no cue was chosen.

These outputs are setup aids. Although BallparkDJ publicly lists CSV-related columns in its [release information](https://www.ballparkdj.com/new), its public documentation does not define enough field semantics or an import contract to claim that SongCollector's file is directly importable. Do not represent it as a verified import file.

Recommended coach workflow:

1. Download the setup text or CSV from the team admin page.
2. Review the full version of every song and confirm the intended clean edit.
3. Verify the timestamp against the exact version available to the coach.
4. Enter or import data using the current BallparkDJ workflow, checking every row.
5. Test playback, device volume, offline availability, and lineup order before game day.

Embedding availability cannot be detected reliably across origins. A failed embedded preview does not establish that a video is unavailable; use the external YouTube link.

SongCollector stores links and metadata only. It does not download, proxy, cache, edit, or redistribute audio. Product names belong to their respective owners, and this project is not affiliated with or endorsed by BallparkDJ or YouTube.

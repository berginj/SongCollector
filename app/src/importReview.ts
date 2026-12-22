import {
  canonical, createSelectionSchema, findDuplicateJersey, formatTimestamp, importMatches, matchesCatalog,
  type BallparkImportAction, type BallparkImportCommitRow, type BallparkImportPreviewRow, type PlayerSelection,
} from '@songcollector/shared';
import { readCue } from './cue';

export function editableRow(source: BallparkImportPreviewRow) {
  return {
    source, action: source.action, existingSelectionId: source.existingSelectionId, targetChosen: false, allowDuplicateJersey: false,
    sourceVideoId: readCue(source.youtubeUrl ?? '', '').video?.videoId,
    playerName: source.playerName, jerseyNumber: source.jerseyNumber, songTitle: source.songTitle,
    artist: source.artist ?? '', youtubeUrl: source.youtubeUrl ?? '',
    startTime: source.invalidStartTime ?? formatTimestamp(source.startTimeSeconds),
  };
}
export type EditableRow = ReturnType<typeof editableRow>;

export function reconcileTarget(row: EditableRow, selections: PlayerSelection[]): EditableRow {
  if (!row.existingSelectionId) return row;
  const matches = importMatches(selections, row.playerName, row.jerseyNumber);
  const stillPresent = matches.some((item) => item.id === row.existingSelectionId);
  if (stillPresent && (row.targetChosen || matches.length === 1)) return row;
  return { ...row, existingSelectionId: undefined, targetChosen: false, allowDuplicateJersey: false };
}

export function reviewRows(rows: EditableRow[], selections: PlayerSelection[]) {
  const counts: Record<BallparkImportAction, number> = { create: 0, update: 0, skip: 0 };
  const targets = new Set<string>();
  const repeated = new Set<string>();
  const jerseys = new Set<string>();
  for (const row of rows) {
    counts[row.action]++;
    if (row.action === 'update' && row.existingSelectionId) {
      if (targets.has(row.existingSelectionId)) repeated.add(row.existingSelectionId);
      targets.add(row.existingSelectionId);
    }
  }
  const reviewed = rows.map((row) => {
    const { source, action, playerName, jerseyNumber, songTitle, artist, youtubeUrl, startTime } = row;
    const matches = importMatches(selections, playerName, jerseyNumber);
    const target = matches.find((item) => item.id === row.existingSelectionId);
    const targetId = action === 'update' ? target?.id : undefined;
    const jersey = canonical(jerseyNumber);
    const reuse = !!jersey && (!!findDuplicateJersey(selections, jersey, targetId) || jerseys.has(jersey));
    if (action !== 'skip') jerseys.add(jersey);
    const cue = readCue(youtubeUrl, startTime);
    const catalog = source.songId && row.sourceVideoId && source.artist && cue.video && matchesCatalog({
      title: source.songTitle, artist: source.artist, youtubeVideoId: row.sourceVideoId,
    }, songTitle, artist, cue.video.videoId);
    const recommendation = catalog ? source.recommendedStartSeconds : undefined;
    const payload: BallparkImportCommitRow = action === 'skip' ? { rowId: source.rowId, action } : {
      rowId: source.rowId, action, playerName, jerseyNumber, songTitle, artist, youtubeUrl, startTime,
      existingSelectionId: targetId, songId: catalog ? source.songId : undefined, allowDuplicateJersey: reuse && row.allowDuplicateJersey,
    };
    let problem: string | undefined;
    if (action !== 'skip') {
      const fields = createSelectionSchema.safeParse(payload);
      if (action === 'update' && !targetId) problem = 'Choose the saved selection to update.';
      else if (targetId && repeated.has(targetId)) problem = 'Only one row can update this selection.';
      else if (cue.startError || cue.urlError) problem = cue.startError || cue.urlError;
      else if (!fields.success) {
        const labels: Record<string, string> = { playerName: 'player name', jerseyNumber: 'jersey number', songTitle: 'song title', youtubeUrl: 'YouTube URL' };
        problem = `Check these details: ${fields.error.issues.map((issue) => labels[String(issue.path[0])] ?? issue.path[0]).join(', ')}.`;
      }
      else if (reuse && !row.allowDuplicateJersey) problem = `Confirm reuse of jersey #${jerseyNumber} or change the number.`;
    }
    return { row, matches, target, reuse, payload, problem, recommendation, cue };
  });
  return { reviewed, counts };
}
export type Review = ReturnType<typeof reviewRows>['reviewed'][number];

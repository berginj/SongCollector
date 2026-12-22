import { useState } from 'react';
import { ballparkImportActionSchema, formatTimestamp, youtubeAt } from '@songcollector/shared';
import { api, errorMessage, type YouTubeCandidate } from '../api';
import type { EditableRow, Review } from '../importReview';
import { YouTubePreview } from './YouTubePreview';

interface RowProps {
  review: Review;
  failure?: string;
  uncertain: boolean;
  stale: boolean;
  token: string;
  update: (change: Partial<EditableRow>) => void;
}

export function ImportRow({ review, failure, uncertain, stale, token, update }: RowProps) {
  const { row, matches, target, reuse, recommendation, cue, problem } = review;
  const { source, playerName, jerseyNumber, songTitle, artist, startTime, youtubeUrl } = row;
  const [expanded, setExpanded] = useState(source.status === 'unmatched' || source.status === 'invalid');
  const label = `CSV row ${source.lineNumber}`;
  const effective = cue.startSeconds ?? recommendation;
  const editing = !uncertain && (expanded || !!failure);

  return <tr aria-label={label}>
    <td>
      <span className="tag">{label}</span>
      <h3>#{jerseyNumber || '?'} {playerName || 'Missing player name'}</h3>
      <div>{songTitle || 'Missing song title'}{artist && ` by ${artist}`}</div>
      <small>{cue.startError ? `Invalid start: ${startTime}` : effective === undefined ? 'Start not specified' :
        `Starts ${formatTimestamp(effective)}${!startTime.trim() ? ' (recommended)' : ''}`}</small>
      {failure && !uncertain && <div className="alert error" role="alert">{label} · {playerName}: {failure}</div>}
      {cue.video && !cue.startError && <YouTubePreview title={songTitle} videoId={cue.video.videoId}
        url={cue.video.url} startSeconds={effective} />}
      {!uncertain && !failure && <button type="button" className="text-button" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide details' : 'Edit details'}</button>}
      {editing && <div className="form compact">
        <label>Player name<input value={playerName} onChange={(event) => update({ playerName: event.target.value })} /></label>
        <label>Jersey number<input value={jerseyNumber} onChange={(event) => update({ jerseyNumber: event.target.value })} /></label>
        <label>Song title<input value={songTitle} onChange={(event) => update({ songTitle: event.target.value })} /></label>
        <label>Artist<input value={artist} onChange={(event) => update({ artist: event.target.value })} /></label>
        <label>YouTube URL<input type="url" value={youtubeUrl} aria-invalid={!!cue.urlError}
          onChange={(event) => update({ youtubeUrl: event.target.value })} placeholder="https://youtu.be/..." /></label>
        {cue.urlError && <span className="field-error">{cue.urlError}</span>}
        <FindLink key={`${songTitle}:${artist}`} token={token} row={row} update={update} />
        <label>Start time (m:ss)<input value={startTime} placeholder={formatTimestamp(recommendation) || '0:00'}
          aria-invalid={!!cue.startError} onChange={(event) => update({ startTime: event.target.value })} /></label>
        {cue.startError ? <span className="field-error">{cue.startError}</span> :
          <span className="hint">{recommendation === undefined ? 'Blank leaves the start unspecified.' :
            `Blank uses the recommendation: ${formatTimestamp(recommendation)}.`}</span>}
      </div>}
    </td>
    <td>
      <strong className="mobile-label">Saved choices</strong>
      {stale ? <small>Waiting for a current lineup.</small> : matches.length === 0 ? <small>No matching player or jersey.</small> :
        matches.map((saved, index) => <div key={saved.id} className="saved-choice">
          <strong>#{saved.jerseyNumber} {saved.playerName}</strong>
          <div>{saved.songTitle} by {saved.artist}</div>
          <small>{saved.startTimeSeconds === undefined ? 'Start not specified' : `Starts ${formatTimestamp(saved.startTimeSeconds)}`}</small>
          <a href={youtubeAt(saved.youtubeUrl, saved.startTimeSeconds)} target="_blank" rel="noreferrer">Open saved recording</a>
          {!uncertain && row.action === 'update' && (matches.length > 1 || !target || row.targetChosen) &&
            <label className="choice"><input type="radio" name={source.rowId} value={saved.id}
              checked={target?.id === saved.id} onChange={() => update({ existingSelectionId: saved.id, targetChosen: true })} />
              Update #{saved.jerseyNumber} {saved.playerName} (choice {index + 1})</label>}
        </div>)}
    </td>
    <td>
      {uncertain ? <strong>{row.action === 'update' ? `Update ${target?.playerName ?? 'saved choice'}` : 'Create'}</strong> : <>
        <label className="field">Import action
          <select aria-label={`${label} import action`} value={row.action}
            onChange={(event) => update({ action: ballparkImportActionSchema.parse(event.target.value) })}>
            <option value="skip">Skip</option><option value="create">Create</option>
            <option value="update" disabled={!matches.length}>Update</option>
          </select>
        </label>
        {row.action === 'update' && target && <small>Replace #{target.jerseyNumber} {target.playerName}'s selection.</small>}
        {row.action === 'skip' && source.issues.map((issue) => <small key={issue}>{issue}</small>)}
        {(row.action === 'create' || (row.action === 'update' && target)) && reuse && <label className="choice">
          <input type="checkbox" checked={row.allowDuplicateJersey} onChange={(event) => update({ allowDuplicateJersey: event.target.checked })} />
          Allow reuse of jersey #{jerseyNumber}
        </label>}
        {problem && <div className="field-error" role="alert">{problem}</div>}
      </>}
    </td>
  </tr>;
}

function FindLink({ token, row, update }: Pick<RowProps, 'token' | 'update'> & { row: EditableRow }) {
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<YouTubeCandidate[]>([]);
  const [error, setError] = useState('');
  async function search() {
    setSearching(true); setError(''); setCandidates([]);
    try {
      const result = await api.youtubeSearch(row.songTitle, row.artist, token);
      if (!result.configured) setError('Search is not configured. Paste a YouTube URL instead.');
      else if (!result.candidates.length) setError('No suggestions found. Paste a YouTube URL instead.');
      else setCandidates(result.candidates);
    } catch (reason) {
      setError(errorMessage(reason, 'Search failed. Paste a YouTube URL instead.'));
    } finally { setSearching(false); }
  }
  return <div>
    <button type="button" className="text-button" disabled={searching || !row.artist.trim() || !row.songTitle.trim()}
      onClick={() => void search()}>{searching ? 'Searching...' : 'Find link'}</button>
    {error && <div role="alert" className="field-error">{error}</div>}
    {candidates.length > 0 && <label>Suggestions
      <select value={candidates.some((item) => item.url === row.youtubeUrl) ? row.youtubeUrl : ''}
        onChange={(event) => update({ youtubeUrl: event.target.value })}>
        <option value="" disabled>Choose a suggestion</option>
        {candidates.map((item) => <option key={item.videoId} value={item.url}>{item.title} — {item.channelTitle}</option>)}
      </select>
    </label>}
  </div>;
}

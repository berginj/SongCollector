import { useRef, useState } from 'react';
import {
  ballparkImportPreviewRequestSchema, importMatches, maxImportBytes, maxImportRows,
  type BallparkImportCommitResult, type PlayerSelection,
} from '@songcollector/shared';
import { api, ApiError, errorMessage } from '../api';
import { editableRow, reconcileTarget, reviewRows, type EditableRow } from '../importReview';
import { ImportRow } from './ImportRow';
import { Modal } from './Modal';
import { ErrorMessage } from './Status';

interface ImportProps {
  teamId: string;
  token: string;
  onClose: () => void;
  onRefresh: () => Promise<PlayerSelection[]>;
}

export function BallparkImportDialog({ teamId, token, onClose, onRefresh }: ImportProps) {
  const [csv, setCsv] = useState('');
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [selections, setSelections] = useState<PlayerSelection[]>([]);
  const [result, setResult] = useState<BallparkImportCommitResult>();
  const [uncertain, setUncertain] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const summary = useRef<HTMLDivElement>(null);
  const { counts, reviewed } = reviewRows(rows, selections);
  const picking = !rows.length && !result && !uncertain;
  const blocked = reviewed.some((item) => item.problem);

  function reset() {
    setCsv(''); setRows([]); setSelections([]); setResult(undefined);
    setError(''); setRefreshError(''); setUncertain(false);
  }

  async function readFile(file: File) {
    reset();
    setBusy('Reading file...');
    try {
      if (file.size > maxImportBytes) throw new Error('CSV exceeds 2 MB.');
      const text = await file.text();
      if (!text.trim()) throw new Error('This file is empty. Choose another CSV.');
      setCsv(text);
    } catch (reason) {
      setError(`Could not read the file. ${errorMessage(reason, 'Paste the CSV instead.')}`);
    } finally { setBusy(''); }
  }

  async function previewImport() {
    const parsed = ballparkImportPreviewRequestSchema.safeParse({ csv });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check the CSV.'); return; }
    setBusy('Reading rows...'); setError('');
    try {
      const preview = await api.previewBallparkImport(teamId, csv, token);
      setRows(preview.rows.map(editableRow));
      setSelections(preview.selections);
      summary.current?.focus();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not read the BallparkDJ file.'));
    } finally { setBusy(''); }
  }

  function update(row: EditableRow, change: Partial<EditableRow>) {
    const next = { ...row, ...change };
    if (change.playerName !== undefined || change.jerseyNumber !== undefined) {
      const matches = importMatches(selections, next.playerName, next.jerseyNumber);
      next.existingSelectionId = matches.length === 1 ? matches[0]?.id : undefined;
      next.targetChosen = false;
      next.action = 'skip';
    }
    if (change.action && change.action !== 'update' && row.targetChosen) {
      next.existingSelectionId = undefined;
      next.targetChosen = false;
    }
    if (next.action !== row.action || next.existingSelectionId !== row.existingSelectionId || change.jerseyNumber !== undefined) {
      next.allowDuplicateJersey = false;
    }
    setRows((current) => current.map((item) => item === row ? next : item));
  }

  async function refresh() {
    setBusy('Refreshing lineup...');
    try {
      const refreshed = await onRefresh();
      setSelections(refreshed);
      setRows((current) => current.map((row) => reconcileTarget(row, refreshed)));
      setRefreshError('');
    } catch (reason) {
      setRefreshError(errorMessage(reason, 'Could not load the lineup.'));
    } finally {
      setBusy('');
      summary.current?.focus();
    }
  }

  async function commit() {
    if (busy || uncertain || blocked || refreshError || !rows.length) return;
    setBusy('Applying changes...'); setError('');
    try {
      const value = await api.confirmBallparkImport(teamId, reviewed.map((item) => item.payload), token);
      const failed = rows.filter((row) => value.failed.some((item) => item.rowId === row.source.rowId));
      if (failed.length !== value.failed.length || value.created + value.updated + value.skipped + failed.length !== rows.length) {
        throw new Error('Incomplete import response.');
      }
      setResult({
        created: (result?.created ?? 0) + value.created,
        updated: (result?.updated ?? 0) + value.updated,
        skipped: (result?.skipped ?? 0) + value.skipped,
        failed: value.failed,
      });
      setRows(failed);
      if (value.created || value.updated || failed.length) await refresh();
    } catch (reason) {
      if (reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && reason.status !== 408) {
        setError(errorMessage(reason, 'The import was rejected.'));
      } else {
        setUncertain(true);
        setRows(rows.filter((row) => row.action !== 'skip'));
        await refresh();
      }
    } finally {
      setBusy('');
      summary.current?.focus();
    }
  }
  return <Modal title="Import BallparkDJ setup" wide={!picking} busy={!!busy} onClose={onClose}>
    <div ref={summary} tabIndex={-1}>
      {picking && <p>Choose or paste a BallparkDJ CSV. Preview up to {maxImportRows} players (2 MB) without saving.</p>}
      {!picking && !result && !uncertain && <p>Skip keeps the saved choice. Create adds a player. Update replaces only the selection you choose.</p>}
      {error && <ErrorMessage message={error} focus />}
      {result && !uncertain && <div className={`alert ${result.failed.length ? 'warning' : 'success'}`} role="status">
        Created {result.created}, updated {result.updated}, skipped {result.skipped}, failed {result.failed.length}.
        {result.failed.length > 0 && ' Only failed rows are shown below.'}
      </div>}
      {uncertain && <div className="alert warning" role="alert">
        <strong>Import result unknown.</strong> The response was lost or incomplete. Changes may have been saved.
        Compare the attempted changes with the refreshed lineup before starting another import. Nothing will be resent.
      </div>}
      {refreshError && <ErrorMessage message={`${!uncertain && (result?.created || result?.updated) ? 'Changes saved. ' : ''}Lineup refresh failed. ${refreshError}`} />}
      {(refreshError || uncertain) && <button className="button secondary" disabled={!!busy} onClick={() => void refresh()}>Refresh lineup</button>}
      {busy && <p role="status">{busy}</p>}
    </div>
    {picking ? <fieldset className="form compact" disabled={!!busy}>
      <label>CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void readFile(file);
        event.target.value = '';
      }} /></label>
      <label>Paste CSV<textarea value={csv} onChange={(event) => { setCsv(event.target.value); setError(''); }}
        rows={7} placeholder="Number,FirstName,LastName,SongName,SongStart" /></label>
      <button className="button primary" disabled={!csv.trim()} onClick={() => void previewImport()}>Preview import</button>
    </fieldset> : <>
      {rows.length > 0 && <>
        <fieldset className="review-table" disabled={!!busy}>
          <table className="player-table import-table">
            <thead><tr><th>Incoming choice</th><th>Saved choices</th><th>{uncertain ? 'Attempted action' : 'Your decision'}</th></tr></thead>
            <tbody>{reviewed.map((item) => <ImportRow key={item.row.source.rowId} review={item} token={token}
              failure={result?.failed.find((failed) => failed.rowId === item.row.source.rowId)?.message}
              uncertain={uncertain} stale={!!refreshError || busy === 'Refreshing lineup...'}
              update={(change) => update(item.row, change)} />)}</tbody>
          </table>
        </fieldset>
      </>}
      <div className="import-actions">
        {!!rows.length && !uncertain && <div role="status">
          <strong>Create {counts.create} · Update {counts.update} · Skip {counts.skip}</strong>
          {blocked && <div className="field-error">Resolve the marked rows or choose Skip.</div>}
        </div>}
        <div className="hero-actions">
          {!refreshError && <button className="button ghost" disabled={!!busy} onClick={reset}>Choose another file</button>}
          {rows.length && !uncertain
            ? <button className="button primary" disabled={!!busy || blocked || !!refreshError} onClick={() => void commit()}>
              {result ? 'Retry failed rows' : 'Confirm and apply'}
            </button>
            : <button className="button primary" disabled={!!busy} onClick={onClose}>Done</button>}
        </div>
      </div>
    </>}
  </Modal>;
}

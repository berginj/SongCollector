import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatTimestamp, youtubeAt, type PlayerSelection, type Team } from '@songcollector/shared';
import { api, ApiError, errorMessage } from '../api';
import { useAdmin } from '../AdminContext';
import { ErrorMessage, Loading } from '../components/Status';
import { BallparkImportDialog } from '../components/BallparkImportDialog';
import { Modal } from '../components/Modal';
import { YouTubePreview } from '../components/YouTubePreview';
import { readCue } from '../cue';
import { useLoad } from '../hooks';

export function AdminTeamPage() {
  const { teamId = '' } = useParams();
  const admin = useAdmin();
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [stale, setStale] = useState(false);
  const [editing, setEditing] = useState<PlayerSelection>();
  const [editingTeam, setEditingTeam] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const state = useLoad(async () => { if (!admin.token) throw new Error('Enter the admin token again.'); return { team: await api.team(teamId), selections: await api.selections(teamId) }; }, [teamId, admin.token]);
  if (!admin.token) return <div className="page narrow"><ErrorMessage message="Admin access is locked because the token is held in memory only." /><Link className="button primary" to="/admin">Unlock admin</Link></div>;
  if (state.loading) return <div className="page"><Loading label="Opening lineup…" /></div>;
  if (state.error || !state.data) return <div className="page"><ErrorMessage message={state.error || 'Could not open team.'} /></div>;
  const { team, selections } = state.data;
  function clearStatus() { setMessage(''); setActionError(''); }
  async function run(action: () => Promise<unknown>, failure: string) {
    clearStatus();
    try { await action(); }
    catch (reason) { setActionError(`${failure} ${errorMessage(reason, 'Try again.')}`); }
  }
  function copy(text: string, label: string) {
    return run(async () => {
      if (!navigator.clipboard) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(text);
      setMessage(`${label} copied.`);
    }, 'Could not copy the link.');
  }
  async function refresh() {
    setStale(true);
    const refreshed = await api.selections(team.id);
    state.setData({ team, selections: refreshed });
    setStale(false);
    return refreshed;
  }
  function remove(selection: PlayerSelection) {
    if (!window.confirm(`Delete ${selection.playerName}'s selection?`)) return;
    void run(async () => {
      await api.deleteSelection(selection.id, admin.token);
      state.setData((current) => current && { ...current, selections: current.selections.filter((item) => item.id !== selection.id) });
      setMessage('Selection deleted.');
    }, 'Delete failed.');
  }
  async function save(selection: PlayerSelection, values: Record<string, unknown>) {
    const result = await api.updateSelection(selection.id, values, admin.token);
    state.setData({ team, selections: selections.map((item) => item.id === selection.id ? result.selection : item) });
    setEditing(undefined);
    setMessage(result.warnings[0]?.message ?? 'Selection updated.');
  }
  async function saveTeam(values: Partial<Pick<Team, 'name' | 'slug' | 'ageDivision'>>) {
    const updated = await api.updateTeam(team.id, values, admin.token);
    state.setData({ team: updated, selections });
    setEditingTeam(false);
    setMessage('Team details updated.');
  }
  return <div className="page coach-page">
    <Link className="back-link" to="/admin">← All teams</Link>
    <section className="section-heading">
      <div><div className="eyebrow">Coach admin</div><h1>{team.name}</h1>
        <p>Public link: <Link to={`/teams/${team.slug}`}>/teams/{team.slug}</Link></p>
      </div>
      <div className="hero-actions coach-tools">
        <button className="button secondary" disabled={stale} onClick={() => { clearStatus(); setImportOpen(true); }}>Import BallparkDJ CSV</button>
        <button className="button ghost" onClick={() => { clearStatus(); setEditingTeam(true); }}>Edit team</button>
        <button className="button ghost" onClick={() => void copy(`${window.location.origin}/teams/${team.slug}`, 'Team link')}>Copy team link</button>
      </div>
    </section>
    <section>
      <div className="section-heading">
        <div><h2>BallparkDJ setup</h2><p>Review each recording and start time before game day.</p></div>
        <div className="hero-actions exports">
          <button className="button secondary" onClick={() => void run(() => api.download(team.id, 'csv', admin.token), 'CSV download failed.')}>Download CSV</button>
          <button className="button secondary" onClick={() => void run(() => api.download(team.id, 'txt', admin.token), 'Text download failed.')}>Download setup text</button>
        </div>
      </div>
      {message && <div className="alert success" role="status">{message}</div>}
      {actionError && <ErrorMessage message={actionError} focus />}
      {stale && !importOpen && <div className="alert warning" role="alert">The lineup may be out of date.{' '}
        <button className="text-button" onClick={() => void run(refresh, 'Refresh failed.')}>Refresh lineup</button>
      </div>}
      <div className="table-wrap">
        <table className="player-table lineup">
          <thead><tr><th>Player</th><th>Song</th><th>Start</th><th>YouTube</th><th>Actions</th></tr></thead>
          <tbody>{selections.map((item) => <tr key={item.id} aria-label={`#${item.jerseyNumber} ${item.playerName}`}>
            <td><strong>#{item.jerseyNumber}</strong> {item.playerName}</td>
            <td>{item.songTitle}<small>{item.artist}</small></td>
            <td><span className="mobile-label">Start: </span>{formatTimestamp(item.startTimeSeconds) || 'Not specified'}</td>
            <td><YouTubePreview title={item.songTitle} videoId={item.youtubeVideoId} url={item.youtubeUrl} startSeconds={item.startTimeSeconds} /></td>
            <td><div className="row-actions">
              <button className="text-button" onClick={() => void copy(youtubeAt(item.youtubeUrl, item.startTimeSeconds), `${item.playerName}'s link`)}>Copy link</button>
              <button className="text-button" disabled={stale} onClick={() => { clearStatus(); setEditing(item); }}>Edit</button>
              <button className="text-button danger" disabled={stale} onClick={() => remove(item)}>Delete</button>
            </div></td>
          </tr>)}</tbody>
        </table>
        {!selections.length && <div className="empty">No selections have been submitted.</div>}
      </div>
      <p className="disclaimer">CSV and text downloads are setup aids, not verified direct-import files for BallparkDJ.</p>
    </section>
    {editing && <EditSelection selection={editing} onCancel={() => setEditing(undefined)} onSave={save} />}
    {editingTeam && <EditTeam team={team} onCancel={() => setEditingTeam(false)} onSave={saveTeam} />}
    {importOpen && <BallparkImportDialog teamId={team.id} token={admin.token} onClose={() => setImportOpen(false)} onRefresh={refresh} />}
  </div>;
}

function EditSelection({ selection, onCancel, onSave }: { selection: PlayerSelection; onCancel: () => void; onSave: (selection: PlayerSelection, values: Record<string, unknown>) => Promise<void> }) {
  const [values, setValues] = useState({ playerName: selection.playerName, jerseyNumber: selection.jerseyNumber, songTitle: selection.songTitle, artist: selection.artist, youtubeUrl: selection.youtubeUrl, startTime: formatTimestamp(selection.startTimeSeconds) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [reuse, setReuse] = useState(false);
  const cue = readCue(values.youtubeUrl, values.startTime);
  const fields = { playerName: 'Player name', jerseyNumber: 'Jersey number', songTitle: 'Song title', artist: 'Artist', youtubeUrl: 'YouTube URL', startTime: 'Start time (m:ss)' };
  async function save() {
    if (saving) return;
    setSaving(true); setError('');
    try { await onSave(selection, { ...values, allowDuplicateJersey: reuse }); }
    catch (reason) {
      setError(errorMessage(reason, 'Could not save this selection.'));
      setConflict(reason instanceof ApiError && reason.code === 'DUPLICATE_JERSEY');
    } finally { setSaving(false); }
  }
  return <Modal title="Edit selection" onClose={onCancel} busy={saving}>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <fieldset className="form compact" disabled={saving}>
        {(Object.keys(fields) as Array<keyof typeof fields>).map((name) => {
          const problem = name === 'youtubeUrl' ? cue.urlError : name === 'startTime' ? cue.startError : undefined;
          return <label key={name}>{fields[name]}
            <input value={values[name]} required={name !== 'startTime'} aria-invalid={!!problem}
              onChange={(event) => {
                setValues({ ...values, [name]: event.target.value });
                setError('');
                if (name === 'jerseyNumber') { setConflict(false); setReuse(false); }
              }} />
            {problem && <span className="field-error">{problem}</span>}
          </label>;
        })}
        {cue.video && !cue.startError && <YouTubePreview videoId={cue.video.videoId} url={cue.video.url}
          title={values.songTitle} startSeconds={cue.startSeconds} />}
        {error && <ErrorMessage message={error} focus />}
        {conflict && <label className="choice"><input type="checkbox" checked={reuse} onChange={(event) => setReuse(event.target.checked)} />
          Allow reuse of jersey #{values.jerseyNumber}</label>}
        <button className="button primary" disabled={!!cue.urlError || !!cue.startError || (conflict && !reuse)}>
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </fieldset>
    </form>
  </Modal>;
}

function EditTeam({ team, onCancel, onSave }: { team: Team; onCancel: () => void; onSave: (values: Partial<Pick<Team, 'name' | 'slug' | 'ageDivision'>>) => Promise<void> }) {
  const [values, setValues] = useState({ name: team.name, slug: team.slug, ageDivision: team.ageDivision ?? '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    if (saving) return;
    setSaving(true); setError('');
    try { await onSave(values); }
    catch (reason) { setError(errorMessage(reason, 'Team update failed.')); }
    finally { setSaving(false); }
  }
  return <Modal title="Edit team" onClose={onCancel} busy={saving}>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <fieldset className="form compact" disabled={saving}>
        <label>Team name<input value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} required /></label>
        <label>Link short name<input value={values.slug} onChange={(event) => setValues({ ...values, slug: event.target.value })} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required /></label>
        <label>Age / division<input value={values.ageDivision} onChange={(event) => setValues({ ...values, ageDivision: event.target.value })} /></label>
        {error && <ErrorMessage message={error} focus />}
        <button className="button primary">{saving ? 'Saving...' : 'Save team'}</button>
      </fieldset>
    </form>
  </Modal>;
}

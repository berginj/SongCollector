import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BallparkImportPreviewRow, PlayerSelection } from '@songcollector/shared';
import { api } from '../api';
import { BallparkImportDialog } from './BallparkImportDialog';

const incoming: BallparkImportPreviewRow = {
  rowId: 'first', lineNumber: 2, playerName: 'Avery', jerseyNumber: '07', songTitle: 'Happy',
  artist: 'Pharrell Williams', songId: 'happy', youtubeUrl: 'https://www.youtube.com/watch?v=ZbZSe6N_BXs',
  status: 'matched', recommendedStartSeconds: 8, action: 'create', matchingSelectionIds: [], issues: [],
};
const saved: PlayerSelection = {
  id: crypto.randomUUID(), teamId: crypto.randomUUID(), playerName: 'Avery', jerseyNumber: '11',
  songTitle: 'Thunder', artist: 'Imagine Dragons', youtubeVideoId: 'fKopy74weus', startTimeSeconds: 10,
  youtubeUrl: 'https://www.youtube.com/watch?v=fKopy74weus', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};
const success = { created: 1, updated: 0, skipped: 0, failed: [] };

// jsdom doesn't implement the native dialog methods. Browser checks cover focus containment.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open(rows: BallparkImportPreviewRow[], selections: PlayerSelection[] = []) {
  const preview = vi.spyOn(api, 'previewBallparkImport').mockResolvedValue({ rows, selections, matched: 0, conflicts: 0, unmatched: 0 });
  const confirm = vi.spyOn(api, 'confirmBallparkImport').mockResolvedValue(success);
  const refresh = vi.fn<() => Promise<PlayerSelection[]>>().mockResolvedValue(selections);
  render(<BallparkImportDialog teamId={saved.teamId} token="local" onClose={vi.fn()} onRefresh={refresh} />);
  fireEvent.change(screen.getByLabelText('Paste CSV'), { target: { value: 'synthetic CSV' } });
  fireEvent.click(screen.getByText('Preview import'));
  const apply = await screen.findByRole('button', { name: 'Confirm and apply' });
  return { preview, confirm, refresh, apply };
}

describe('BallparkDJ import decisions', () => {
  it('compares saved choices, requires a target and separately confirms reuse', async () => {
    const other = { ...saved, id: crypto.randomUUID(), playerName: 'Cameron', jerseyNumber: '07' };
    const { confirm, apply } = await open([{ ...incoming, action: 'skip', status: 'conflict',
      matchingSelectionIds: [saved.id, other.id], startTimeSeconds: 32 }], [saved, other]);
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText('Create 0 · Update 0 · Skip 1')).toBeVisible();
    expect(screen.getByText('Starts 0:32')).toBeVisible();
    expect(screen.getAllByText('Starts 0:10')).toHaveLength(2);
    expect(document.querySelector('iframe')).toBeNull();
    fireEvent.change(screen.getByLabelText('CSV row 2 import action'), { target: { value: 'update' } });
    expect(screen.getAllByRole('radio').every((input) => !input.hasAttribute('checked'))).toBe(true);
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Update #11 Avery/));
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Allow reuse of jersey #07'));
    expect(screen.getByText('Create 0 · Update 1 · Skip 0')).toBeVisible();
    confirm.mockResolvedValue({ ...success, created: 0, updated: 1 });
    fireEvent.click(apply);
    expect(await screen.findByText(/Created 0, updated 1/)).toBeVisible();
    expect(confirm.mock.calls[0]?.[1]).toMatchObject([{ action: 'update', existingSelectionId: saved.id,
      allowDuplicateJersey: true, songId: 'happy', jerseyNumber: '07', startTime: '0:32' }]);
  });

  it('drops an inferred target when a failed create gains a second match on refresh', async () => {
    const other = { ...saved, id: crypto.randomUUID(), playerName: 'Cameron', jerseyNumber: '07' };
    const { confirm, refresh, apply } = await open([{ ...incoming, action: 'skip', status: 'conflict',
      matchingSelectionIds: [saved.id], existingSelectionId: saved.id }], [saved]);
    confirm.mockResolvedValueOnce({ ...success, created: 0, failed: [{ rowId: 'first', message: 'Jersey taken.' }] });
    refresh.mockResolvedValue([saved, other]);
    const action = screen.getByLabelText('CSV row 2 import action');
    fireEvent.change(action, { target: { value: 'create' } });
    fireEvent.click(apply);
    await screen.findByText('#07 Cameron');
    fireEvent.change(action, { target: { value: 'update' } });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
    expect(screen.getByText('Retry failed rows')).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Update #07 Cameron/));
    confirm.mockResolvedValueOnce({ ...success, created: 0, failed: [{ rowId: 'first', message: 'Correct the cue.' }] });
    fireEvent.click(screen.getByText('Retry failed rows'));
    await screen.findByText(/Correct the cue/);
    expect(screen.getByLabelText(/Update #07 Cameron/)).toBeChecked();
    fireEvent.change(screen.getByLabelText(/Start time/), { target: { value: '0:32' } });
    confirm.mockResolvedValueOnce({ ...success, created: 0, updated: 1 });
    fireEvent.click(screen.getByText('Retry failed rows'));
    await screen.findByText('Done');
    expect(confirm.mock.calls[2]?.[1]).toMatchObject([{ action: 'update', existingSelectionId: other.id, startTime: '0:32' }]);
  });

  it('retains edits and the CSV reason, refreshes partial writes, then retries only failed rows', async () => {
    const second = { ...incoming, rowId: 'second', lineNumber: 5, playerName: 'Kai', jerseyNumber: '12' };
    const { confirm, refresh, apply } = await open([incoming, second, {
      ...incoming, rowId: 'empty', lineNumber: 6, playerName: '', jerseyNumber: '', status: 'invalid', action: 'skip',
    }]);
    confirm.mockResolvedValueOnce({ ...success, skipped: 1, failed: [{ rowId: 'second', message: 'Check this recording.' }] });
    refresh.mockRejectedValueOnce(new Error('Temporarily offline'));
    const row = within(screen.getByRole('row', { name: 'CSV row 5' }));
    fireEvent.click(row.getByText('Edit details'));
    fireEvent.change(row.getByLabelText('Artist'), { target: { value: 'New artist' } });
    fireEvent.change(row.getByLabelText(/Start time/), { target: { value: '0:32' } });
    fireEvent.click(apply);
    expect(await screen.findByText(/Changes saved. Lineup refresh failed/)).toBeVisible();
    expect(screen.getByText(/Created 1, updated 0, skipped 1, failed 1/)).toBeVisible();
    expect(screen.getByText(/CSV row 5 · Kai: Check this recording/)).toBeVisible();
    expect(screen.queryByText('CSV row 2')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('New artist')).toBeVisible();
    expect(screen.getByDisplayValue('0:32')).toBeVisible();
    expect(screen.getByText('Retry failed rows')).toBeDisabled();
    fireEvent.click(screen.getByText('Refresh lineup'));
    await waitFor(() => expect(screen.getByText('Retry failed rows')).toBeEnabled());
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('YouTube URL'), { target: { value: saved.youtubeUrl } });
    fireEvent.click(screen.getByText('Retry failed rows'));
    expect(await screen.findByText(/Created 2, updated 0, skipped 1, failed 0/)).toBeVisible();
    expect(confirm.mock.calls[1]?.[1]).toMatchObject([{ rowId: 'second', artist: 'New artist', startTime: '0:32',
      youtubeUrl: saved.youtubeUrl, songId: undefined }]);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('Retry failed rows')).toBeNull();
  });

  it('locks uncertain writes, compares with the refreshed lineup and never resends on refresh', async () => {
    const { confirm, refresh, apply } = await open([incoming]);
    confirm.mockRejectedValue(new TypeError('Response lost'));
    refresh.mockResolvedValue([saved]);
    fireEvent.click(apply);
    expect(apply).toBeDisabled();
    expect(await screen.findByText('Import result unknown.')).toBeVisible();
    expect(await screen.findByText('Thunder by Imagine Dragons')).toBeVisible();
    expect(screen.queryByText('Confirm and apply')).toBeNull();
    expect(screen.queryByText('Retry failed rows')).toBeNull();
    fireEvent.click(screen.getByText('Refresh lineup'));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Choose another file'));
    expect(screen.getByLabelText('Paste CSV')).toHaveValue('');
    expect(screen.queryByText('Import result unknown.')).toBeNull();
  });

  it('treats a selected alternative recording as custom, without the catalog fallback', async () => {
    const { confirm, apply } = await open([incoming]);
    vi.spyOn(api, 'youtubeSearch').mockResolvedValue({ configured: true, query: 'Happy', candidates: [
      { videoId: saved.youtubeVideoId, title: 'Practice recording', channelTitle: 'Sample', url: saved.youtubeUrl },
    ] });
    fireEvent.click(screen.getByText('Edit details'));
    fireEvent.click(screen.getByText('Find link'));
    fireEvent.change(await screen.findByLabelText('Suggestions'), { target: { value: saved.youtubeUrl } });
    expect(screen.getByText('Start not specified')).toBeVisible();
    fireEvent.click(apply);
    await screen.findByText('Done');
    expect(confirm.mock.calls[0]?.[1]).toMatchObject([{ songId: undefined, youtubeUrl: saved.youtubeUrl, startTime: '' }]);
  });
});

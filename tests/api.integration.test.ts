import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerSelection, Team } from '@songcollector/shared';
import { createApiHandlers } from '../api/src/http';
import { createLocalRepositories } from '../api/src/localRepositories';
import { SongCollectorService } from '../api/src/service';

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });
const context = { error: vi.fn() } as unknown as InvocationContext;

function request(method: string, params: Record<string, string> = {}, value?: unknown, token?: string) {
  return new HttpRequest({ method, url: 'http://localhost/api/test', params, headers: token ? { 'x-admin-token': token } : {}, ...(value !== undefined && { body: { string: JSON.stringify(value) } }) });
}
const data = <T>(response: HttpResponseInit) => (response.jsonBody as { data: T }).data;
const error = (response: HttpResponseInit) => (response.jsonBody as { error: { code: string; message: string } }).error;
const happy = {
  playerName: 'Taylor', jerseyNumber: '07', songTitle: 'Happy', artist: 'Pharrell Williams',
  youtubeUrl: 'https://youtu.be/ZbZSe6N_BXs', songId: 'happy',
};
const header = 'Number,FirstName,LastName,SongName,SongStart\n';
async function importTeam() {
  const directory = await mkdtemp(path.join(tmpdir(), 'songcollector-import-'));
  directories.push(directory);
  const service = new SongCollectorService(createLocalRepositories(directory));
  const team = await service.createTeam({ name: 'Practice Team', slug: 'practice' });
  return { service, teamId: team.id, directory };
}

describe('API integration with local persistence', () => {
  it('creates, persists, reads, exports, corrects, validates, authenticates, and deletes a selection', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'songcollector-api-')); directories.push(directory);
    const repositories = createLocalRepositories(directory);
    const handlers = createApiHandlers(new SongCollectorService(repositories), 'test-admin-token');

    const unauthorized = await handlers.getTeams(request('GET'), context);
    expect(unauthorized.status).toBe(401); expect(error(unauthorized).code).toBe('UNAUTHORIZED');

    const createdTeam = await handlers.createTeam(request('POST', {}, { name: 'Arlington Sage 12U Purple', slug: 'arlington-sage-12u-purple', ageDivision: '12U' }, 'test-admin-token'), context);
    expect(createdTeam.status).toBe(201);
    const team = data<Team>(createdTeam);

    const invalid = await handlers.createSelection(request('POST', { teamId: team.id }, { playerName: '', jerseyNumber: '7' }), context);
    expect(invalid.status).toBe(400); expect(error(invalid).code).toBe('VALIDATION_ERROR');

    const missing = await handlers.getTeam(request('GET', { teamId: crypto.randomUUID() }), context);
    expect(missing.status).toBe(404); expect(error(missing).code).toBe('NOT_FOUND');

    const submitted = await handlers.createSelection(request('POST', { teamId: team.id }, {
      playerName: 'Taylor', jerseyNumber: '07', songTitle: 'Happy', artist: 'Pharrell Williams',
      youtubeUrl: 'https://youtu.be/ZbZSe6N_BXs', startTime: '0:08',
    }), context);
    expect(submitted.status).toBe(201);
    const selection = data<{ selection: PlayerSelection; warnings: unknown[] }>(submitted).selection;
    expect(selection.youtubeUrl).toBe('https://www.youtube.com/watch?v=ZbZSe6N_BXs');

    const duplicateJersey = await handlers.createSelection(request('POST', { teamId: team.id }, {
      playerName: 'Jordan', jerseyNumber: '07', songTitle: 'Thunder', artist: 'Imagine Dragons', youtubeUrl: 'https://youtu.be/fKopy74weus',
    }), context);
    expect(duplicateJersey.status).toBe(409); expect(error(duplicateJersey).code).toBe('DUPLICATE_JERSEY');

    const duplicateSong = await handlers.createSelection(request('POST', { teamId: team.id }, {
      playerName: 'Morgan', jerseyNumber: '8', songTitle: ' happy ', artist: 'PHARRELL WILLIAMS', youtubeUrl: 'https://youtu.be/ZbZSe6N_BXs', allowDuplicateJersey: false,
    }), context);
    expect(data<{ warnings: Array<{ code: string }> }>(duplicateSong).warnings[0]?.code).toBe('DUPLICATE_SONG');

    const reopened = createLocalRepositories(directory);
    expect(await reopened.selections.listByTeam(team.id)).toHaveLength(2);
    expect((await reopened.teams.getBySlug(team.slug))?.name).toBe(team.name);

    const list = await handlers.getTeams(request('GET', {}, undefined, 'test-admin-token'), context);
    expect(data<Team[]>(list)).toHaveLength(1);
    const selections = await handlers.getSelections(request('GET', { teamId: team.id }), context);
    expect(data<PlayerSelection[]>(selections).map((item) => item.playerName)).toEqual(['Taylor', 'Morgan']);

    const csv = await handlers.exportCsv(request('GET', { teamId: team.id }, undefined, 'test-admin-token'), context);
    expect(csv.headers?.['content-type']).toContain('text/csv'); expect(csv.body).toContain('Taylor'); expect(csv.body).toContain('0:08');
    const plain = await handlers.exportText(request('GET', { teamId: team.id }, undefined, 'test-admin-token'), context);
    expect(plain.body).toContain('Taylor (#07)'); expect(plain.body).toContain('setup aid');

    const corrected = await handlers.updateSelection(request('PATCH', { selectionId: selection.id }, { playerName: 'Taylor B', jerseyNumber: '9' }, 'test-admin-token'), context);
    expect(data<{ selection: PlayerSelection }>(corrected).selection.playerName).toBe('Taylor B');
    const deleted = await handlers.deleteSelection(request('DELETE', { selectionId: selection.id }, undefined, 'test-admin-token'), context);
    expect(deleted.status).toBe(204);
    const deletedAgain = await handlers.deleteSelection(request('DELETE', { selectionId: selection.id }, undefined, 'test-admin-token'), context);
    expect(deletedAgain.status).toBe(404);
  });

  it('disables admin endpoints when ADMIN_TOKEN is absent', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'songcollector-api-')); directories.push(directory);
    const handlers = createApiHandlers(new SongCollectorService(createLocalRepositories(directory)), undefined);
    const response = await handlers.getTeams(request('GET'), context);
    expect(response.status).toBe(503); expect(error(response).code).toBe('STORAGE_CONFIGURATION_ERROR');
  });

  it('previews and commits a BallparkDJ import with catalog matching', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'songcollector-api-')); directories.push(directory);
    const repositories = createLocalRepositories(directory); const service = new SongCollectorService(repositories); const handlers = createApiHandlers(service, 'test-admin-token');
    const team = data<Team>(await handlers.createTeam(request('POST', {}, { name: 'Import Team', slug: 'import-team' }, 'test-admin-token'), context));
    await service.seed([{ id: 'catalog-song', title: 'Catalog Import Song', artist: 'Import Artist', youtubeUrl: 'https://www.youtube.com/watch?v=ZbZSe6N_BXs', youtubeVideoId: 'ZbZSe6N_BXs', recommendedStartSeconds: 8, genres: [], eras: [], vibes: [], requiresReview: true }], false);
    const preview = await handlers.previewBallparkImport(request('POST', { teamId: team.id }, { csv: 'Number,FirstName,LastName,SongName,SongStart\n07,Taylor,,Catalog Import Song,0:08' }, 'test-admin-token'), context);
    expect(preview.status).toBe(200); const value = data<{ rows: Array<{ action: string; songId?: string }>; matched: number }>(preview); expect(value.matched).toBe(1); expect(value.rows[0]?.action).toBe('create'); expect(value.rows[0]?.songId).toBe('catalog-song');
    const committed = await handlers.confirmBallparkImport(request('POST', { teamId: team.id }, { rows: [{ rowId: 'ballpark-row-1', action: 'create', playerName: 'Taylor', jerseyNumber: '07', songTitle: 'Catalog Import Song', artist: 'Import Artist', youtubeUrl: 'https://youtu.be/ZbZSe6N_BXs', startTime: '0:08', songId: 'catalog-song' }] }, 'test-admin-token'), context);
    expect(committed.status).toBe(200); expect(data<{ created: number }>(committed).created).toBe(1); expect(await repositories.selections.listByTeam(team.id)).toHaveLength(1);
  });

  it('suggests every name or jersey match without picking among them or writing on preview', async () => {
    const { service, teamId } = await importTeam();
    const { selection: first } = await service.createSelection(teamId, happy);
    const { selection: second } = await service.createSelection(teamId, { ...happy, jerseyNumber: '11' });
    const { selection: third } = await service.createSelection(teamId, { ...happy, playerName: 'Sam', allowDuplicateJersey: true });
    const before = await service.listSelections(teamId);
    const preview = await service.previewBallparkDjImport(teamId, { csv: header + [
      '07,Taylor,,Happy,0:32', '18,Sam,,Happy,', '19,Milo,,Happy,', '20,MILO,,Happy,',
      '21,Em,,Happy,', '21,Jay,,Happy,', '22,Ren,,Not in catalog,', '23,Kai,,Happy,1:65',
      ',,,Happy,', '24,Terry,,Happy,0:00',
    ].join('\n') });
    expect(preview.rows.map((row) => row.action)).toEqual([...Array(9).fill('skip'), 'create']);
    expect(preview.rows[0]?.matchingSelectionIds).toEqual([first.id, second.id, third.id]);
    expect(preview.rows[0]?.existingSelectionId).toBeUndefined();
    expect(preview.rows[1]?.existingSelectionId).toBe(third.id);
    expect(preview.rows[7]?.invalidStartTime).toBe('1:65');
    expect(preview.selections).toEqual(before);
    expect(await service.listSelections(teamId)).toEqual(before);
    const update = { ...happy, rowId: 'a', action: 'update', existingSelectionId: first.id, startTime: '0:32' };
    const blocked = await service.commitBallparkDjImport(teamId, { rows: [update] });
    expect(blocked.failed[0]?.message).toContain('Jersey #07');
    const allowed = await service.commitBallparkDjImport(teamId, { rows: [{ ...update, allowDuplicateJersey: true }] });
    expect(allowed.updated).toBe(1);
    expect(await service.listSelections(teamId)).toMatchObject([{ id: first.id, startTimeSeconds: 32 }, second, third]);
  });

  it('rejects both repeated updates, missing or foreign targets, and invalid writes without creating substitutes', async () => {
    const { service, teamId } = await importTeam();
    const other = await service.createTeam({ name: 'Other', slug: 'other' });
    const { selection } = await service.createSelection(teamId, happy);
    const { selection: foreign } = await service.createSelection(other.id, happy);
    const update = { ...happy, action: 'update', startTime: '0:32', existingSelectionId: selection.id };
    const result = await service.commitBallparkDjImport(teamId, { rows: [
      { ...update, rowId: 'a' }, { ...update, rowId: 'b', playerName: 'Different' },
      { ...update, rowId: 'c', existingSelectionId: undefined }, { ...update, rowId: 'd', existingSelectionId: foreign.id },
      { ...update, rowId: 'e', existingSelectionId: crypto.randomUUID() },
      { ...happy, rowId: 'f', action: 'create', playerName: '', jerseyNumber: '20' },
      { rowId: 'g', action: 'skip', playerName: '', jerseyNumber: '', songTitle: '' },
      { ...happy, rowId: 'h', action: 'create', playerName: 'Alex', jerseyNumber: '09', startTime: '0:00' },
    ] });
    expect(result).toMatchObject({ created: 1, updated: 0, skipped: 1 });
    expect(result.failed.map((item) => item.rowId)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(await service.listSelections(teamId)).toMatchObject([selection, { jerseyNumber: '09', startTimeSeconds: 0 }]);
    expect(await service.listSelections(other.id)).toEqual([foreign]);
  });

  it('enforces file and row limits at preview, and the same row limit on confirm', async () => {
    const { service, teamId } = await importTeam();
    const csv = header + '07,Taylor,,Happy,0:32\n'.repeat(250);
    expect((await service.previewBallparkDjImport(teamId, { csv })).rows).toHaveLength(250);
    await expect(service.previewBallparkDjImport(teamId, { csv: csv + '01,Sam,,Happy,0:00' })).rejects.toThrow('250');
    await expect(service.previewBallparkDjImport(teamId, { csv: csv + 'é'.repeat(1_000_000) })).rejects.toThrow('2 MB');
    const rows = Array.from({ length: 251 }, (_, i) => ({ rowId: `row-${i}`, action: 'skip' }));
    await expect(service.commitBallparkDjImport(teamId, { rows })).rejects.toThrow('250');
    expect(await service.listSelections(teamId)).toHaveLength(0);
  });

  it('preserves custom recordings, edits and catalog cues across reload and both setup aids', async () => {
    const { service, teamId, directory } = await importTeam();
    const alternate = 'https://youtu.be/fKopy74weus';
    const { selection } = await service.createSelection(teamId, { ...happy, youtubeUrl: alternate, artist: 'Ignored', startTime: '0:32' });
    expect(selection).toMatchObject({ songId: 'happy', artist: happy.artist, youtubeVideoId: 'ZbZSe6N_BXs', startTimeSeconds: 32 });
    const result = await service.commitBallparkDjImport(teamId, { rows: [
      { ...happy, rowId: 'a', action: 'create', playerName: 'A', jerseyNumber: '08', youtubeUrl: alternate },
      { ...happy, rowId: 'b', action: 'create', playerName: 'B', jerseyNumber: '09', artist: 'Band edition' },
      { ...happy, rowId: 'c', action: 'create', playerName: 'C', jerseyNumber: '10', songTitle: 'HAPPY' },
      { ...happy, rowId: 'd', action: 'create', playerName: 'D', jerseyNumber: '11', youtubeUrl: 'https://example.com/invalid' },
    ] });
    expect(result).toMatchObject({ created: 3, failed: [{ rowId: 'd' }] });
    const reopened = new SongCollectorService(createLocalRepositories(directory));
    const saved = await reopened.listSelections(teamId);
    expect(saved).toMatchObject([selection, { youtubeVideoId: 'fKopy74weus' }, { artist: 'Band edition' }, { songTitle: 'Happy', songId: 'happy', startTimeSeconds: 8 }]);
    expect(saved[1]?.songId).toBeUndefined();
    expect(saved[1]?.startTimeSeconds).toBeUndefined();
    expect(saved[2]?.songId).toBeUndefined();
    for (const format of ['csv', 'txt'] as const) {
      const { content } = await reopened.exportTeam(teamId, format);
      expect(content).toContain('0:32');
      expect(content).toContain('ZbZSe6N_BXs&t=32s');
      expect(content).toContain('fKopy74weus');
      expect(content).toContain('Band edition');
    }
    await reopened.commitBallparkDjImport(teamId, { rows: [
      { ...happy, rowId: 'edit', action: 'update', existingSelectionId: selection.id, youtubeUrl: alternate, startTime: '' },
    ] });
    await reopened.updateSelection(saved[3]!.id, { artist: 'Local group' });
    const after = await createLocalRepositories(directory).selections.listByTeam(teamId);
    expect(after[0]?.youtubeVideoId).toBe('fKopy74weus');
    expect(after[0]?.startTimeSeconds).toBeUndefined();
    expect(after[0]?.songId).toBeUndefined();
    expect(after[3]?.songId).toBeUndefined();
  });
});

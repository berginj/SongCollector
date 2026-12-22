import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import catalog from '../../../data/songs.json';
import { api } from '../api';
import { DiscoverPage } from './DiscoverPage';
import { HomePage } from './HomePage';
import { SubmitPage } from './SubmitPage';
import { TeamPage } from './TeamPage';

const team = { id: crypto.randomUUID(), slug: 'blue-jays', name: 'Blue Jays', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const happy = catalog.find((song) => song.id === 'happy')!;
const songs = [
  happy, ...catalog.filter((song) => song.id === 'doomsday-holiday'),
  { ...happy, id: 'first-pitch', title: 'First Pitch', artist: 'Test Band', genres: ['Rock'], vibes: ['Bold'], recommendedStartSeconds: 0 },
];

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function open(path: string, error?: Error) {
  const load = vi.spyOn(api, 'songs');
  if (error) load.mockRejectedValue(error);
  else load.mockResolvedValue(songs);
  vi.spyOn(api, 'teamBySlug').mockResolvedValue(team);
  vi.spyOn(api, 'selections').mockResolvedValue([]);
  vi.spyOn(api, 'song').mockImplementation(async (id) => songs.find((song) => song.id === id)!);
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/discover" element={<DiscoverPage />} />
    <Route path="/teams/:slug/discover" element={<DiscoverPage />} />
    <Route path="/teams/:slug/submit" element={<SubmitPage />} />
    <Route path="/teams/:slug" element={<TeamPage />} />
  </Routes></MemoryRouter>);
  return userEvent.setup();
}

describe('player discovery', () => {
  it('keeps team entry usable when Home cannot load song ideas', async () => {
    const user = open('/', new Error('Catalog unavailable'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
    await user.type(screen.getByLabelText('Team short name'), 'Blue Jays');
    await user.click(screen.getByRole('button', { name: 'Find my team' }));
    expect(await screen.findByRole('heading', { name: 'Blue Jays' })).toBeVisible();
    expect(api.teamBySlug).toHaveBeenCalledWith('blue-jays');
  });

  it('carries the typed team into a Home song choice without submitting on the player’s behalf', async () => {
    const user = open('/');
    await user.type(screen.getByLabelText('Team short name'), 'blue-jays');
    await user.click(await screen.findByRole('button', { name: /^Choose Happy/ }));
    const prompt = within(screen.getByRole('dialog'));
    expect(prompt.getByLabelText('Team short name')).toHaveValue('blue-jays');
    expect(api.teamBySlug).not.toHaveBeenCalled();
    await user.click(prompt.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('Suggested start time')).toHaveValue('0:08');
    expect(api.song).toHaveBeenCalledWith('happy');
  });

  it('previews one recording on demand and distinguishes a zero cue from no cue', async () => {
    const user = open('/discover');
    const list = await screen.findByRole('list');
    expect(screen.getAllByText(/Review the full track/)).toHaveLength(1);
    expect(list.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link', { name: /Open Happy on YouTube/ })).toHaveAttribute('href', `${happy.youtubeUrl}&t=8s`);
    await user.click(screen.getByRole('button', { name: 'Play preview of Happy from 0:08' }));
    expect(screen.getByTitle('YouTube preview: Happy')).toHaveAttribute('src', `https://www.youtube-nocookie.com/embed/${happy.youtubeVideoId}?start=8`);
    await user.click(screen.getByRole('button', { name: 'Play preview of First Pitch from 0:00' }));
    expect(list.querySelectorAll('iframe')).toHaveLength(1);
    expect(screen.getByTitle('YouTube preview: First Pitch')).toHaveAttribute('src', expect.stringContaining('?start=0'));
    expect(screen.getByRole('link', { name: /Open DOOMSDAY HOLIDAY/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=t6KYG4b78No');
    await user.selectOptions(screen.getByLabelText('Genre'), 'Pop');
    await user.selectOptions(screen.getByLabelText('Era'), '2010s');
    await user.selectOptions(screen.getByLabelText('Vibe'), 'Fun');
    expect(screen.getByRole('status')).toHaveTextContent('1 song');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('status')).toHaveTextContent('3 songs');
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(list.querySelector('iframe')).toBeNull();
  });

  it('finds the new recording by title and artist and opens its team form with no invented cue', async () => {
    const user = open('/teams/blue-jays/discover');
    await screen.findByRole('list');
    for (const query of ['doomsday holiday', 'not a toy']) {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } });
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
      expect(screen.getByRole('listitem')).toHaveTextContent('Not set');
    }
    await user.click(screen.getByRole('button', { name: 'Choose DOOMSDAY HOLIDAY by NOT A TOY' }));
    expect(await screen.findByLabelText('YouTube URL')).toHaveValue('https://www.youtube.com/watch?v=t6KYG4b78No');
    expect(screen.getByLabelText('Suggested start time')).toHaveValue('');
    expect(api.song).toHaveBeenCalledWith('doomsday-holiday');
    expect(api.teamBySlug).toHaveBeenCalledWith('blue-jays');
  });

  it.each(['/discover', '/teams/blue-jays/discover'])('opens an editable custom submission after no match at %s', async (path) => {
    const user = open(path);
    await screen.findByRole('list');
    await user.type(screen.getByRole('searchbox'), 'unlisted');
    const custom = screen.getByRole('button', { name: 'Use a YouTube link' });
    await user.click(custom);
    if (path === '/discover') {
      const dialog = screen.getByRole('dialog', { name: 'Which team are you on?' });
      expect(within(dialog).getByLabelText('Team short name')).toHaveFocus();
      fireEvent(dialog, new Event('cancel', { cancelable: true }));
      expect(custom).toHaveFocus();
      await user.click(custom);
      const teamInput = screen.getByLabelText('Team short name');
      await user.type(teamInput, '---');
      expect(screen.getByRole('alert')).toHaveTextContent(/letters or numbers/);
      await user.clear(teamInput);
      await user.type(teamInput, 'Blue Jays{Enter}');
    }
    expect(await screen.findByLabelText('YouTube URL')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('Song title')).toHaveValue('');
    expect(api.song).not.toHaveBeenCalled();
    expect(api.teamBySlug).toHaveBeenCalledWith('blue-jays');
  });
});

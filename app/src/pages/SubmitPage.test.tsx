import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubmitPage } from './SubmitPage';
import { TeamPage } from './TeamPage';

const team = { id: '977a5108-1976-4261-b47a-1bd25920e7d7', name: 'Arlington Sage', slug: 'sage', ageDivision: '12U', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const song = { id: 'happy', title: 'Happy', artist: 'Pharrell Williams', youtubeUrl: 'https://www.youtube.com/watch?v=ZbZSe6N_BXs', youtubeVideoId: 'ZbZSe6N_BXs', recommendedStartSeconds: 8, genres: ['Pop'], eras: ['2010s'], vibes: ['Fun'], requiresReview: true };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function response(value: unknown, status = 200) { return Promise.resolve(new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })); }
function renderForm(path = '/teams/sage/submit?songId=happy') { return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/teams/:slug/submit" element={<SubmitPage />} /><Route path="/teams/:slug" element={<TeamPage />} /><Route path="/teams/:slug/discover" element={<div>Discovery</div>} /></Routes></MemoryRouter>); }

describe('submission form', () => {
  it('pre-populates catalog data and renders an accessible confirmation with a duplicate-song warning', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => response({ data: team }))
      .mockImplementationOnce(() => response({ data: song }))
      .mockImplementationOnce(() => response({ data: { selection: { ...song, id: crypto.randomUUID(), playerName: 'Taylor' }, warnings: [{ code: 'DUPLICATE_SONG', message: 'Jordan already selected this song.' }] } }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); renderForm();
    expect(await screen.findByDisplayValue('Happy')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Pharrell Williams')).toBeInTheDocument();
    expect(screen.getByDisplayValue('0:08')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Player name'), 'Taylor'); await user.type(screen.getByLabelText('Jersey number'), '7');
    await user.click(screen.getByRole('button', { name: 'Submit selection' }));
    const confirmation = await screen.findByRole('status');
    expect(confirmation).toHaveTextContent("You're in the lineup, Taylor.");
    expect(confirmation).toHaveTextContent('Jordan already selected this song.');
    expect(screen.getByRole('link', { name: 'Back to Team' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose Another Song' })).toBeInTheDocument();
  });

  it('shows API field errors and supports the explicit duplicate-jersey override', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => response({ data: team }))
      .mockImplementationOnce(() => response({ error: { code: 'VALIDATION_ERROR', message: 'Check the submitted fields.', fieldErrors: { artist: ['Check the artist.'] } } }, 400))
      .mockImplementationOnce(() => response({ error: { code: 'DUPLICATE_JERSEY', message: 'Jersey #7 already has a selection.' } }, 409))
      .mockImplementationOnce(() => response({ data: { selection: { id: crypto.randomUUID(), playerName: 'Taylor' }, warnings: [] } }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); renderForm('/teams/sage/submit');
    await screen.findByText('Submit your walk-up song');
    for (const [label, value] of Object.entries({
      'Player name': 'Taylor', 'Jersey number': '7', 'Song title': 'A Song', Artist: 'An Artist', 'YouTube URL': 'https://example.com/video',
    })) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await user.click(screen.getByRole('button', { name: 'Submit selection' }));
    expect(await screen.findByText('Only genuine YouTube URLs are supported.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('YouTube URL'), { target: { value: song.youtubeUrl } });
    await user.click(screen.getByRole('button', { name: 'Submit selection' }));
    expect(await screen.findByText('Check the artist.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Taylor')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Updated artist' } });
    await user.click(screen.getByRole('button', { name: 'Submit selection' }));
    expect(await screen.findByText('That jersey already has a song.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submit duplicate jersey' }));
    await waitFor(() => expect(screen.getByText(/You're in the lineup/)).toBeInTheDocument());
    const submittedBody = JSON.parse(fetchMock.mock.calls[3]?.[1]?.body as string) as { allowDuplicateJersey: boolean };
    expect(submittedBody.allowDuplicateJersey).toBe(true);
  });

  it('uses the current catalog cue for both preview paths, confirmation and the public lineup', async () => {
    const saved = { ...song, id: crypto.randomUUID(), playerName: 'Taylor', songTitle: 'Happy', jerseyNumber: '07', startTimeSeconds: 32 };
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => response({ data: team }))
      .mockImplementationOnce(() => response({ data: song }))
      .mockImplementationOnce(() => response({ data: { selection: saved, warnings: [] } }, 201))
      .mockImplementationOnce(() => response({ data: team }))
      .mockImplementationOnce(() => response({ data: [saved] }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderForm();
    const time = await screen.findByLabelText('Suggested start time');
    expect(time).not.toHaveAttribute('inputmode', 'numeric');
    expect(document.querySelector('iframe')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Play preview from 0:08' }));
    expect(screen.getByTitle(/YouTube preview/)).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/ZbZSe6N_BXs?start=8');
    fireEvent.change(time, { target: { value: '' } });
    expect(screen.getByText(/Blank uses the catalog recommendation/)).toBeVisible();
    expect(screen.getByRole('link', { name: /Open on YouTube/ })).toHaveAttribute('href', `${song.youtubeUrl}&t=8s`);
    fireEvent.change(time, { target: { value: '0:32' } });
    expect(document.querySelector('iframe')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Play preview from 0:32' }));
    expect(screen.getByTitle(/YouTube preview/)).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/ZbZSe6N_BXs?start=32');
    expect(screen.getByRole('link', { name: /Open on YouTube/ })).toHaveAttribute('href', `${song.youtubeUrl}&t=32s`);
    fireEvent.change(screen.getByLabelText('Player name'), { target: { value: 'Taylor' } });
    fireEvent.change(screen.getByLabelText('Jersey number'), { target: { value: '07' } });
    await user.click(screen.getByRole('button', { name: 'Submit selection' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Happy by Pharrell WilliamsStarts 0:32');
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body)).toMatchObject({ startTime: '0:32', songId: 'happy', jerseyNumber: '07' });
    await user.click(screen.getByRole('link', { name: 'Back to Team' }));
    expect(await screen.findByText('Starts 0:32')).toBeVisible();
    expect(screen.getByText('#07')).toBeVisible();
  });

  it('keeps custom blank, zero and invalid times distinct and resets the player on link edits', async () => {
    vi.stubGlobal('fetch', vi.fn(() => response({ data: team })));
    renderForm('/teams/sage/submit');
    const link = await screen.findByLabelText('YouTube URL');
    const time = screen.getByLabelText('Suggested start time');
    fireEvent.change(link, { target: { value: 'https://youtu.be/ZbZSe6N_BXs?t=51' } });
    expect(screen.getByRole('link', { name: /Open on YouTube/ })).toHaveAttribute('href', song.youtubeUrl);
    fireEvent.change(time, { target: { value: '0:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play preview from 0:00' }));
    expect(screen.getByTitle(/YouTube preview/)).toHaveAttribute('src', expect.stringContaining('?start=0'));
    fireEvent.change(link, { target: { value: 'https://youtu.be/fKopy74weus' } });
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link', { name: /Open on YouTube/ })).toHaveAttribute('href', expect.stringContaining('fKopy74weus&t=0s'));
    fireEvent.change(time, { target: { value: '0:67' } });
    expect(time).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('link', { name: /Open on YouTube/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Play preview/ })).toBeNull();
  });

  it('shows loading failures as an alert', async () => {
    vi.stubGlobal('fetch', vi.fn(() => response({ error: { code: 'NOT_FOUND', message: 'Team was not found.' } }, 404)));
    renderForm('/teams/missing/submit');
    expect(await screen.findByRole('alert')).toHaveTextContent('Team was not found.');
  });
});

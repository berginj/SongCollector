import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatTimestamp, type Song } from '@songcollector/shared';
import { Modal } from './Modal';
import { TeamEntry } from './TeamEntry';
import { YouTubePreview } from './YouTubePreview';

function submitPath(team: string, song?: Song) {
  return `/teams/${encodeURIComponent(team)}/submit${song ? `?songId=${encodeURIComponent(song.id)}` : ''}`;
}

export function Playlist({ songs, initialTeam }: { songs: Song[]; initialTeam?: string }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [team, setTeam] = useState('');
  const teamInput = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState<{ song?: Song }>();
  const [preview, setPreview] = useState<Song>();
  if (preview && !songs.includes(preview)) setPreview(undefined);

  useEffect(() => {
    if (choosing) teamInput.current?.focus();
  }, [choosing]);

  function choose(song?: Song) {
    if (slug) {
      navigate(submitPath(slug, song));
    } else {
      if (initialTeam !== undefined) setTeam(initialTeam);
      setChoosing({ song });
    }
  }

  return <>
    {songs.length ? <div className="playlist">
      <div className="track track-head" aria-hidden="true">
        <span className="track-title">Song</span><span className="track-artist">Artist</span>
        <span className="track-start">Start time</span>
      </div>
      <ul aria-label="Walk-up songs">
        {songs.map((song) => <li className="track" key={song.id}>
          <YouTubePreview title={song.title} videoId={song.youtubeVideoId} url={song.youtubeUrl}
            startSeconds={song.recommendedStartSeconds}
            compact={{ open: preview === song, onToggle: () => setPreview(preview === song ? undefined : song) }} />
          <h2 className="track-title">{song.title}</h2>
          <span className="track-artist">{song.artist}</span>
          <span className="track-start"><span className="cue-label">Start: </span>
            {formatTimestamp(song.recommendedStartSeconds) || 'Not set'}
          </span>
          <button className="button primary" aria-label={`Choose ${song.title} by ${song.artist}`}
            onClick={() => choose(song)}>Choose</button>
        </li>)}
      </ul>
    </div> : <section className="empty">
      <h2>No matching songs</h2>
      <p>Try another title or artist, clear the filters, or bring your own recording.</p>
      <button className="button primary" onClick={() => choose()}>Use a YouTube link</button>
    </section>}
    {choosing && <Modal title="Which team are you on?" onClose={() => setChoosing(undefined)}>
      <p>{choosing.song ? `Choose “${choosing.song.title}” by ${choosing.song.artist}.` : 'Use your own YouTube link.'}
        {' '}Enter the short name from your coach’s team link.</p>
      <TeamEntry inputRef={teamInput} name={team} onChange={setTeam} action="Continue"
        onSubmit={(name) => navigate(submitPath(name, choosing.song))} />
    </Modal>}
  </>;
}

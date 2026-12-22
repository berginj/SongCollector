import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Playlist } from '../components/Playlist';
import { ErrorMessage, Loading } from '../components/Status';
import { TeamEntry } from '../components/TeamEntry';
import { useLoad } from '../hooks';
import record from '../ballpark-record.svg';

export function HomePage() {
  const [team, setTeam] = useState('');
  const navigate = useNavigate();
  const { loading, data, error } = useLoad(api.songs, []);

  return <div className="page home">
    <section className="team-finder" id="find-team">
      <div>
        <h1>Pick your <span>walk-up song.</span></h1>
        <p>Enter the short name from your coach’s team link.</p>
        <TeamEntry name={team} onChange={setTeam} action="Find my team" onSubmit={(slug) => navigate(`/teams/${slug}`)} />
      </div>
      <img src={record} alt="" width="440" height="320" />
    </section>
    <section className="song-ideas">
      <div className="browser-title">
        <h2>Song ideas</h2>
        <Link className="text-link" to="/discover">Browse all songs <span aria-hidden="true">→</span></Link>
      </div>
      {loading ? <Loading label="Loading songs…" /> : error ? <ErrorMessage message={error} /> :
        data?.length ? <>
          <p>Review the full track with a coach or guardian before choosing.</p>
          <Playlist songs={data.slice(0, 3)} initialTeam={team} />
        </> : <p>Open your team to submit a YouTube link.</p>}
    </section>
    <p className="coach-link">Coaching a team? <Link className="text-link" to="/admin">Create a team or manage the lineup</Link></p>
  </div>;
}

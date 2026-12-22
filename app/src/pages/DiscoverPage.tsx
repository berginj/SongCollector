import { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { Playlist } from '../components/Playlist';
import { ErrorMessage, Loading } from '../components/Status';
import { useLoad } from '../hooks';

export function DiscoverPage() {
  const { slug } = useParams();
  const state = useLoad(api.songs, []);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [era, setEra] = useState('');
  const [vibe, setVibe] = useState('');
  const facets = useMemo(() => {
    const options = (field: 'genres' | 'eras' | 'vibes') => [...new Set(state.data?.flatMap((song) => song[field]))].sort();
    return { genres: options('genres'), eras: options('eras'), vibes: options('vibes') };
  }, [state.data]);
  const filtered = (state.data ?? []).filter((song) => {
    const text = `${song.title} ${song.artist}`.toLowerCase();
    return text.includes(query.trim().toLowerCase()) && (!genre || song.genres.includes(genre)) && (!era || song.eras.includes(era)) && (!vibe || song.vibes.includes(vibe));
  });
  function clearFilters() {
    setQuery(''); setGenre(''); setEra(''); setVibe('');
    search.current?.focus();
  }

  return <div className="page discovery">
    <section className="song-browser" aria-label="Song filters">
      <div className="browser-title">
        <h1>Walk-up songs</h1>
        {slug && <Link to={`/teams/${slug}`}>Back to team</Link>}
      </div>
      <div className="filters">
        <div className="field search">
          <label htmlFor="song-search">Search title or artist</label>
          <div className="search-box">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
            </svg>
            <input id="song-search" ref={search} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “Happy”" />
          </div>
        </div>
        <Filter label="Era" value={era} setValue={setEra} options={facets.eras} />
        <Filter label="Genre" value={genre} setValue={setGenre} options={facets.genres} />
        <Filter label="Vibe" value={vibe} setValue={setVibe} options={facets.vibes} />
      </div>
      <p>Review the full track with a coach or guardian before choosing.</p>
    </section>
    {state.loading ? <Loading label="Loading songs…" /> : state.error ? <ErrorMessage message={state.error} /> : <>
      <div className="results-bar">
        <strong role="status">{filtered.length} {filtered.length === 1 ? 'song' : 'songs'}</strong>
        {(query || genre || era || vibe) && <button className="text-button" onClick={clearFilters}>Clear filters</button>}
      </div>
      <Playlist songs={filtered} />
    </>}
  </div>;
}

function Filter({ label, value, setValue, options }: { label: string; value: string; setValue: (value: string) => void; options: string[] }) {
  return <div className="field">
    <label htmlFor={`filter-${label}`}>{label}</label>
    <select id={`filter-${label}`} value={value} onChange={(event) => setValue(event.target.value)}>
      <option value="">All</option>
      {options.map((item) => <option key={item}>{item}</option>)}
    </select>
  </div>;
}

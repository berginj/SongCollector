import { useState } from 'react';
import { formatTimestamp, youtubeAt } from '@songcollector/shared';

interface PreviewProps {
  videoId: string; url: string; startSeconds?: number; title: string;
  compact?: { open: boolean; onToggle: () => void };
}

export function YouTubePreview(props: PreviewProps) {
  return <Player key={`${props.videoId}:${props.startSeconds}:${props.title}`} {...props} />;
}

function Player({ videoId, url, startSeconds, title, compact }: PreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const open = compact ? compact.open : expanded;
  const cue = startSeconds !== undefined ? ` from ${formatTimestamp(startSeconds)}` : '';
  const embed = `https://www.youtube-nocookie.com/embed/${videoId}${startSeconds !== undefined ? `?start=${startSeconds}` : ''}`;
  return <div className="preview">
    <button type="button" className="preview-button" aria-expanded={open} onClick={compact?.onToggle ?? (() => setExpanded(!open))}
      aria-label={compact ? (open ? `Hide preview of ${title}` : `Play preview of ${title}${cue}`) : undefined}>
      {open ? (compact ? 'Hide' : 'Hide preview') : <><span aria-hidden="true">▶</span> {compact ? 'Play' : `Play preview${cue}`}</>}
    </button>
    {open && <iframe src={embed} title={`YouTube preview: ${title}`} loading="lazy" allowFullScreen allow="encrypted-media; picture-in-picture" />}
    <a href={youtubeAt(url, startSeconds)} target="_blank" rel="noreferrer">
      {compact ? <><span className="sr-only">Open {title} on </span>YouTube <span aria-hidden="true">↗</span></> : 'Open on YouTube '}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  </div>;
}

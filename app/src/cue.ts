import { parseTimestamp, parseYouTubeUrl } from '@songcollector/shared';

export function readCue(url: string, startTime: string, recommendation?: number) {
  let video;
  let urlError;
  let startSeconds;
  let startError;
  try {
    if (url.trim()) video = parseYouTubeUrl(url.trim());
  } catch (reason) {
    urlError = reason instanceof Error ? reason.message : 'Check the YouTube link.';
  }
  try {
    startSeconds = parseTimestamp(startTime) ?? recommendation;
  } catch (reason) {
    startError = reason instanceof Error ? reason.message : 'Use m:ss for the start time.';
  }
  return { video, urlError, startSeconds, startError };
}

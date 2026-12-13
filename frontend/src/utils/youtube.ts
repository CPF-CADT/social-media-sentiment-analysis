export type ParsedUrlLine = {
  lineNumber: number;
  raw: string;
  normalizedUrl?: string;
  videoId?: string;
  status: 'valid' | 'invalid' | 'duplicate';
  reason?: string;
};

export type UrlBatchAnalysis = {
  validUrls: string[];
  validCount: number;
  invalidLines: ParsedUrlLine[];
  duplicateLines: ParsedUrlLine[];
  totalNonEmpty: number;
};

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Accepts youtube.com/watch?v=, youtu.be/, /shorts/, and /embed/ URLs.
 * Returns the 11-character YouTube video ID if valid, otherwise null.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const id = segments[0];
    return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch' || segments[0] === 'watch') {
      const id = parsed.searchParams.get('v');
      return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    }

    if ((segments[0] === 'shorts' || segments[0] === 'embed') && segments[1]) {
      const id = segments[1];
      return YOUTUBE_ID_REGEX.test(id) ? id : null;
    }
  }

  return null;
}

export function analyzeYouTubeUrlLines(text: string): UrlBatchAnalysis {
  const lines = text.split(/\r?\n/);
  const seenIds = new Set<string>();

  const validUrls: string[] = [];
  const invalidLines: ParsedUrlLine[] = [];
  const duplicateLines: ParsedUrlLine[] = [];
  let totalNonEmpty = 0;

  lines.forEach((line, index) => {
    const raw = line.trim();
    if (!raw) return;

    totalNonEmpty += 1;
    const lineNumber = index + 1;
    const videoId = extractYouTubeId(raw);

    if (!videoId) {
      invalidLines.push({
        lineNumber,
        raw,
        status: 'invalid',
        reason: 'Use a valid youtube.com/watch?v=, youtu.be/, /shorts/, or /embed/ link.',
      });
      return;
    }

    if (seenIds.has(videoId)) {
      duplicateLines.push({
        lineNumber,
        raw,
        videoId,
        status: 'duplicate',
      });
      return;
    }

    seenIds.add(videoId);
    const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    validUrls.push(normalizedUrl);
  });

  return {
    validUrls,
    validCount: validUrls.length,
    invalidLines,
    duplicateLines,
    totalNonEmpty,
  };
}

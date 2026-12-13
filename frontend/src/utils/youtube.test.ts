import { describe, expect, it } from 'vitest';
import { analyzeYouTubeUrlLines, extractYouTubeId } from './youtube';

describe('YouTube URL utilities', () => {
  it('accepts standard watch, short, shorts, and embed URLs', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtu.be/3JZ_D3ELwOQ?si=xyz')).toBe('3JZ_D3ELwOQ');
    expect(extractYouTubeId('https://www.youtube.com/shorts/aqz-KE-bpKQ')).toBe('aqz-KE-bpKQ');
    expect(extractYouTubeId('https://www.youtube.com/embed/L_jWHffIx5E')).toBe('L_jWHffIx5E');
    expect(extractYouTubeId('youtu.be/3JZ_D3ELwOQ')).toBe('3JZ_D3ELwOQ');
  });

  it('rejects invalid or non-YouTube URLs', () => {
    expect(extractYouTubeId('')).toBeNull();
    expect(extractYouTubeId('not a url')).toBeNull();
    expect(extractYouTubeId('https://vimeo.com/123456789')).toBeNull();
    expect(extractYouTubeId('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(extractYouTubeId('https://www.youtube.com/channel/UC12345')).toBeNull();
  });

  it('counts valid, invalid, and duplicate video IDs accurately', () => {
    const input = [
      'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
      'https://youtu.be/kJQP7kiw5Fk',
      'https://example.com/not-youtube',
      '',
      'https://www.youtube.com/shorts/aqz-KE-bpKQ',
      'youtube.com/embed/L_jWHffIx5E',
    ].join('\n');

    const result = analyzeYouTubeUrlLines(input);

    expect(result.totalNonEmpty).toBe(5);
    expect(result.validCount).toBe(3);
    expect(result.validUrls).toEqual([
      'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
      'https://www.youtube.com/shorts/aqz-KE-bpKQ',
      'https://youtube.com/embed/L_jWHffIx5E',
    ]);
    expect(result.invalidLines).toHaveLength(1);
    expect(result.invalidLines[0]?.lineNumber).toBe(3);
    expect(result.duplicateLines).toHaveLength(1);
    expect(result.duplicateLines[0]?.lineNumber).toBe(2);
    expect(result.duplicateLines[0]?.videoId).toBe('kJQP7kiw5Fk');
  });
});

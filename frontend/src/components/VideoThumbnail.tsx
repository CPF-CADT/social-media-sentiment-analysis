import { useState } from 'react';
import { FileSpreadsheet, Play } from 'lucide-react';

type VideoThumbnailProps = {
  src: string | null | undefined;
  title: string;
  source?: 'youtube' | 'csv_dataset';
  className?: string;
};

export function VideoThumbnail({
  src,
  title,
  source = 'youtube',
  className = '',
}: VideoThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative aspect-video overflow-hidden rounded-xl bg-[#eef4f1] border border-[#e8eeeb] flex flex-col items-center justify-center p-3 text-center ${className}`}
        role="img"
        aria-label={title}
      >
        {source === 'csv_dataset' ? (
          <FileSpreadsheet className="h-5 w-5 text-[#1f9d74] mb-1 shrink-0" aria-hidden="true" />
        ) : (
          <Play className="h-5 w-5 text-[#1f9d74] mb-1 shrink-0" aria-hidden="true" />
        )}
        <span className="text-[11px] font-medium text-[#51605b] line-clamp-2">{title}</span>
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-video overflow-hidden rounded-xl bg-[#eef4f1] border border-[#e8eeeb] ${className}`}
    >
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

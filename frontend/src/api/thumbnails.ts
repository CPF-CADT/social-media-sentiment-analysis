/**
 * Generates crisp, self-contained 16:9 SVG thumbnail data URIs for mock videos
 * so demo previews work offline with zero external image dependencies.
 */
function encodeSvg(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export function createThumbnailSvg(options: {
  bgFrom: string;
  bgTo: string;
  accent: string;
  kicker: string;
  headline: string;
  duration: string;
  motif: 'lens' | 'wave' | 'timeline' | 'lighting' | 'desk' | 'mic' | 'chart';
}): string {
  const { bgFrom, bgTo, accent, kicker, headline, duration, motif } = options;

  let motifSvg = '';
  if (motif === 'lens') {
    motifSvg = `
      <circle cx="252" cy="86" r="46" fill="none" stroke="${accent}" stroke-opacity="0.32" stroke-width="2" />
      <circle cx="252" cy="86" r="30" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.65" stroke-width="2" />
      <circle cx="252" cy="86" r="12" fill="${accent}" fill-opacity="0.85" />
      <circle cx="261" cy="77" r="4" fill="#ffffff" fill-opacity="0.7" />
    `;
  } else if (motif === 'wave') {
    motifSvg = `
      <g fill="${accent}" fill-opacity="0.82">
        <rect x="206" y="74" width="6" height="26" rx="3" />
        <rect x="218" y="56" width="6" height="62" rx="3" />
        <rect x="230" y="64" width="6" height="46" rx="3" />
        <rect x="242" y="44" width="6" height="86" rx="3" />
        <rect x="254" y="60" width="6" height="54" rx="3" />
        <rect x="266" y="50" width="6" height="74" rx="3" />
        <rect x="278" y="70" width="6" height="34" rx="3" />
        <rect x="290" y="78" width="6" height="18" rx="3" />
      </g>
    `;
  } else if (motif === 'timeline') {
    motifSvg = `
      <rect x="196" y="52" width="102" height="14" rx="4" fill="${accent}" fill-opacity="0.75" />
      <rect x="216" y="74" width="72" height="14" rx="4" fill="#ffffff" fill-opacity="0.22" />
      <rect x="196" y="96" width="54" height="14" rx="4" fill="${accent}" fill-opacity="0.45" />
      <rect x="256" y="96" width="42" height="14" rx="4" fill="#e8893a" fill-opacity="0.7" />
      <line x1="242" y1="42" x2="242" y2="122" stroke="#ffffff" stroke-width="2" stroke-opacity="0.9" />
    `;
  } else if (motif === 'lighting') {
    motifSvg = `
      <polygon points="256,36 210,126 302,126" fill="${accent}" fill-opacity="0.16" />
      <rect x="236" y="34" width="40" height="10" rx="3" fill="${accent}" />
      <circle cx="256" cy="88" r="18" fill="#ffffff" fill-opacity="0.14" stroke="${accent}" stroke-width="2" />
    `;
  } else if (motif === 'desk') {
    motifSvg = `
      <rect x="200" y="46" width="96" height="58" rx="8" fill="#ffffff" fill-opacity="0.12" stroke="${accent}" stroke-opacity="0.7" stroke-width="2" />
      <rect x="210" y="56" width="46" height="24" rx="4" fill="${accent}" fill-opacity="0.55" />
      <rect x="262" y="56" width="24" height="38" rx="4" fill="#ffffff" fill-opacity="0.2" />
      <rect x="236" y="108" width="24" height="6" rx="3" fill="#ffffff" fill-opacity="0.35" />
    `;
  } else if (motif === 'mic') {
    motifSvg = `
      <rect x="240" y="44" width="24" height="44" rx="12" fill="${accent}" fill-opacity="0.85" />
      <path d="M228 74 C228 92, 276 92, 276 74" fill="none" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2.5" stroke-linecap="round" />
      <line x1="252" y1="90" x2="252" y2="112" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2.5" />
      <line x1="238" y1="112" x2="266" y2="112" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2.5" stroke-linecap="round" />
    `;
  } else {
    motifSvg = `
      <polyline points="200,112 224,96 244,102 268,68 294,54" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="268" cy="68" r="4.5" fill="#ffffff" />
      <circle cx="294" cy="54" r="4.5" fill="${accent}" />
    `;
  }

  return encodeSvg(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bgFrom}" />
          <stop offset="100%" stop-color="${bgTo}" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill="url(#bg)" />
      <circle cx="288" cy="24" r="88" fill="${accent}" fill-opacity="0.12" />
      ${motifSvg}
      <text x="20" y="44" fill="${accent}" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2">${kicker}</text>
      <text x="20" y="76" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700">${headline}</text>
      <rect x="20" y="92" width="34" height="3" rx="1.5" fill="${accent}" />
      <rect x="258" y="146" width="46" height="20" rx="4" fill="#0d1613" fill-opacity="0.78" />
      <text x="281" y="160" text-anchor="middle" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600">${duration}</text>
    </svg>
  `);
}

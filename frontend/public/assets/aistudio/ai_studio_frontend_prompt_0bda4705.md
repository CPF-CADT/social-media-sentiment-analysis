Build a web frontend called "Creator Insights". It shows YouTube creators how their audience feels, using 3-class sentiment analysis of comments (Positive, Neutral, Negative). The backend already exists (Python FastAPI). Build ONLY the frontend.

## Tech rules (important)
- React + TypeScript + Vite, styled with Tailwind CSS (installed as a build dependency, not from a CDN).
- Client-side only. NO Node/Express server, NO database, NO authentication.
- Do NOT use the Gemini API or any AI SDK, and do not ask for an API key. All data comes from my REST API.
- Use React Router with HashRouter, React Query for data fetching, Recharts for charts, lucide-react for icons.
- All API calls live in src/api/ with TypeScript types. Components never call fetch directly.
- The app must run with `npm install && npm run dev` and build to `dist/` with `npm run build`, using relative asset paths.

## API and mock mode
- Call relative URLs that start with /api. In vite.config.ts, proxy /api to http://127.0.0.1:8000.
- Env variable VITE_USE_MOCK: when "true", return local mock data with the same types (add a short delay). Use mock mode in the AI Studio preview, where my backend is not reachable. Include .env.example with VITE_USE_MOCK=false.
- Never switch to mock data silently when a real request fails. Show the error and a Retry button.
- Show a visible "Demo data" badge when mock mode is on, or when /api/health returns mode "mock".

## API contract (follow exactly, do not invent fields or endpoints)

type Sentiment = "Positive" | "Neutral" | "Negative";

type Video = {
  id: string;
  title: string;
  thumbnail: string;
  status: "Completed" | "Processing";
  comments: number;      // number of comments analyzed
  positive: number;      // percent, 0 to 100
  neutral: number;       // percent
  negative: number;      // percent
  analyzed: string;      // ready-to-display text, e.g. "Today, 09:42 AM"
  topics: string[];
  url?: string;
};

GET /api/health
  -> { status: "ok", mode: string }

GET /api/dashboard
  -> {
       videos: Video[],
       video_count: number,
       comments: number,
       positive: number,          // percent
       positive_change: number,   // percentage points, can be negative
       distribution: { Positive: number, Neutral: number, Negative: number },
       trend: { labels: string[], positive: number[], neutral: number[], negative: number[] }
     }

GET /api/videos
  -> Video[]

GET /api/videos/{id}
  -> Video & { comments_sample: { sentiment: Sentiment, text: string }[] }
  404 -> { detail: string }

POST /api/videos          body: { urls: string[] }
  -> 201 { added: number, videos: Video[] }

POST /api/predict         body: { comments: string[] }   (1 to 100 items)
  -> { results: { label: Sentiment, confidence: number }[] }   // confidence 0 to 1, same order as the input

## Pages
1. Overview (/): four stat cards (videos analyzed, comments analyzed, positive %, positive change), a donut chart of the distribution, a line chart of the weekly trend with all three sentiments, and the three most recent videos.
2. My Videos (/videos): search by title, filter by status, sort by comments or positive %. Each row shows thumbnail, title, comment count, a stacked sentiment bar, status, and opens the detail page. Poll every 10 seconds while any video is "Processing".
3. Video detail (/videos/:id): title, thumbnail, sentiment breakdown, topics, and sample comments with filter tabs (All, Positive, Neutral, Negative). Handle "not found".
4. Add Videos (/add): textarea, one URL per line. Accept youtube.com/watch?v=, youtu.be/, /shorts/ and /embed/ links. Show counts of valid, invalid and duplicate lines, list the invalid ones, and send only unique valid URLs.
5. Try the Model (/try): textarea, one comment per line, max 100. Show each comment with its label and confidence, plus a summary count. The first request can take over a minute because the model loads, so show a clear loading message and do not time out early. Include a few example comments as one-click buttons.

## States
Every page needs loading skeletons, an empty state, and an error state. A video with status "Processing" shows "In progress" instead of percentages.

## Design
- Clean analytics dashboard: left sidebar on desktop, bottom or drawer navigation on mobile.
- Background #fbfcfb, sidebar #f4f8f5, text #15211d, muted #71817b, border #e8eeeb, primary #1f9d74.
- Sentiment colors, used the same way everywhere: Positive #3dbb87, Neutral #9aa8a2, Negative #e8893a. Always show a text label too, never color alone.
- Fonts: Space Grotesk for headings and numbers, DM Sans for body text.
- Rounded cards (16px), soft shadows, generous spacing. Keyboard accessible.
- The model works on English comments only. Say so on the Try the Model page.

## Deliverable
Complete, working code with a README that lists how to run it in mock mode and against the real API. No placeholder or "coming soon" pages.

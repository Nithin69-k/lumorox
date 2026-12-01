import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Movie } from "@/data/movies";
import type { Genre } from "@/data/genres";
import {
  safe, fbTrending, fbPopular, fbTopRated, fbUpcoming, fbNewest,
  fbByGenre, fbByGenres, fbDiscover, fbDetails, fbSimilar,
} from "@/lib/tmdb-fallback";

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";

const GENRE_BY_ID: Record<number, Genre> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy",
  80: "Crime", 18: "Drama", 10751: "Family", 14: "Fantasy",
  36: "History", 27: "Horror", 9648: "Mystery", 10749: "Romance",
  878: "Science Fiction", 53: "Thriller", 10752: "War", 37: "Western",
};

export const GENRE_NAME_TO_ID: Record<string, number> = {
  "Action": 28, "Adventure": 12, "Animation": 16, "Comedy": 35,
  "Crime": 80, "Drama": 18, "Family": 10751, "Fantasy": 14,
  "History": 36, "Horror": 27, "Mystery": 9648, "Romance": 10749,
  "Science Fiction": 878, "Thriller": 53, "War": 10752, "Western": 37,
};

// In-memory TTL cache (per warm worker instance). Reduces TMDB calls and
// smooths bursty traffic (search typing, repeated route visits).
interface CacheEntry { expires: number; data: unknown }
const CACHE = new Map<string, CacheEntry>();

const MAX_ENTRIES = 500;

// TTLs (ms) tuned per endpoint volatility. Kept short for "live" catalogue
// endpoints so newly released titles surface quickly; long for static details.
const TTL_DEFAULT = 5 * 60_000;
const TTL_BY_PREFIX: Array<[string, number]> = [
  ["/trending", 10 * 60_000],
  ["/movie/now_playing", 10 * 60_000],
  ["/movie/popular", 10 * 60_000],
  ["/movie/top_rated", 60 * 60_000],
  ["/movie/upcoming", 15 * 60_000],
  ["/discover/movie", 10 * 60_000],
  ["/search/movie", 5 * 60_000],
  ["/movie/", 6 * 60 * 60_000], // details + recommendations (immutable-ish)
];
function ttlFor(path: string): number {
  for (const [p, t] of TTL_BY_PREFIX) if (path.startsWith(p)) return t;
  return TTL_DEFAULT;
}

async function tmdb<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const key = process.env["TMDB_API_KEY"]?.trim();
  const accessToken = process.env["TMDB_ACCESS_TOKEN"]?.trim();
  if (!key && !accessToken) throw new Error("TMDB credentials not configured");
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && v !== null) url.searchParams.set(k, String(v));
  }
  const cacheKey = `${path}?${url.searchParams.toString()}`;
  const now = Date.now();
  const hit = CACHE.get(cacheKey);
  if (hit && hit.expires > now) return hit.data as T;

  if (key) url.searchParams.set("api_key", key);
  const headers = new Headers({ Accept: "application/json" });
  if (accessToken && !key) headers.set("Authorization", `Bearer ${accessToken}`);
  // Cloudflare-only cache hints; Vercel/Node runtimes ignore unknown init keys,
  // so only attach them where they are actually honoured.
  const isWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
  const init: RequestInit = isWorkers
    ? ({ headers, cf: { cacheTtl: Math.floor(ttlFor(path) / 1000), cacheEverything: true } } as RequestInit)
    : { headers };
  const res = await fetch(url.toString(), init);
  if (!res.ok) {
    // On failure, serve stale if available
    if (hit) return hit.data as T;
    throw new Error(`TMDB ${path} ${res.status}`);
  }
  const data = (await res.json()) as T;
  if (CACHE.size >= MAX_ENTRIES) {
    const oldest = CACHE.keys().next().value;
    if (oldest) CACHE.delete(oldest);
  }
  CACHE.set(cacheKey, { expires: now + ttlFor(path), data });
  return data;
}

interface TmdbListItem {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  popularity?: number;
  genre_ids?: number[];
}

// TV genre ids differ from movie ids; map them onto our shared genre names.
const TV_GENRE_BY_ID: Record<number, Genre> = {
  10759: "Action", 16: "Animation", 35: "Comedy", 80: "Crime", 18: "Drama",
  10751: "Family", 10762: "Family", 9648: "Mystery", 10765: "Science Fiction",
  10768: "War", 37: "Western",
};

// Movie genre name -> the closest TV genre id (undefined when TV has no match).
const TV_GENRE_ID_FOR: Record<string, number | undefined> = {
  Action: 10759, Adventure: 10759, Animation: 16, Comedy: 35, Crime: 80,
  Drama: 18, Family: 10751, Fantasy: 10765, History: undefined, Horror: undefined,
  Mystery: 9648, Romance: undefined, "Science Fiction": 10765, Thriller: undefined,
  War: 10768, Western: 37,
};

/** TV entries are stored with a `tv-` id prefix so detail routes can tell them apart. */
export const isTvId = (id: string) => id.startsWith("tv-");
const rawId = (id: string) => (id.startsWith("tv-") ? id.slice(3) : id);

function normalizeList(items: TmdbListItem[], kind: "movie" | "tv" = "movie"): Movie[] {

  return items
    .filter((it) => it.poster_path)
    .map((it): Movie => {
      const year = Number((it.release_date || it.first_air_date || "").slice(0, 4)) || 0;
      const genres = (it.genre_ids ?? [])
        .map((g) => (kind === "tv" ? TV_GENRE_BY_ID[g] : GENRE_BY_ID[g]))
        .filter((g): g is Genre => Boolean(g));
      return {
        id: kind === "tv" ? `tv-${it.id}` : String(it.id),
        title: it.title || it.name || "Untitled",

        year,
        genres,
        rating: Math.round((it.vote_average ?? 0) * 10) / 10,
        runtime: 0,
        overview: it.overview || "",
        director: "",
        cast: [],
        keywords: [],
        popularity: Math.min(100, Math.round(it.popularity ?? 0)),
        posterHue: (it.id * 37) % 360,
        posterUrl: it.poster_path ? `${IMG}/w500${it.poster_path}` : null,
        backdropUrl: it.backdrop_path ? `${IMG}/original${it.backdrop_path}` : null,
        trailerYoutubeId: null,
      };
    });
}

function sortList(list: Movie[], sort?: string): Movie[] {
  const arr = [...list];
  switch (sort) {
    case "rating": return arr.sort((a, b) => b.rating - a.rating);
    case "year": return arr.sort((a, b) => b.year - a.year);
    case "title": return arr.sort((a, b) => a.title.localeCompare(b.title));
    default: return arr.sort((a, b) => b.popularity - a.popularity);
  }
}

export const getTrending = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/trending/movie/week");
    const list = normalizeList(data.results);
    return list.length ? list : fbTrending();
  }, fbTrending),
);

export const getPopular = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/movie/popular");
    const list = normalizeList(data.results);
    return list.length ? list : fbPopular();
  }, fbPopular),
);

export const getTopRated = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/movie/top_rated");
    const list = normalizeList(data.results);
    return list.length ? list : fbTopRated();
  }, fbTopRated),
);

export const getUpcoming = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/movie/upcoming");
    const list = normalizeList(data.results);
    return list.length ? list : fbUpcoming();
  }, fbUpcoming),
);

// Currently in cinemas
export const getNowPlaying = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/movie/now_playing");
    const list = normalizeList(data.results);
    return list.length ? list : fbNewest();
  }, fbNewest),
);

// Freshly released titles (last 60 days), newest first
export const getLatestReleases = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
  const today = new Date();
  const from = new Date(today.getTime() - 60 * 24 * 60 * 60_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const data = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
    sort_by: "primary_release_date.desc",
    "primary_release_date.gte": iso(from),
    "primary_release_date.lte": iso(today),
    "vote_count.gte": 20,
    include_adult: "false",
  });
  const list = normalizeList(data.results);
  return list.length ? list : fbNewest();
  }, fbNewest),
);

export const getByGenre = createServerFn({ method: "GET" })
  .inputValidator((d: { genre: string }) => z.object({ genre: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const id = GENRE_NAME_TO_ID[data.genre];
    if (!id) return fbByGenre(data.genre);
    return safe(async () => {
      const res = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
        with_genres: id, sort_by: "popularity.desc", "vote_count.gte": 200,
      });
      const list = normalizeList(res.results);
      return list.length ? list : fbByGenre(data.genre);
    }, () => fbByGenre(data.genre));
  });

/**
 * Per-mood tuning. Plain genre-union discovery returns whatever is popular,
 * which is why "sad" used to surface comedies. Each mood now pins the genres
 * that define it, excludes the ones that break the feeling, and sorts by
 * acclaim so the picks actually fit the mood.
 */
const MOOD_TUNING: Record<string, { with: string; without?: string; sort: string; minVotes: number }> = {
  happy:       { with: "35,10751", without: "27,53,10752,80,18", sort: "vote_average.desc", minVotes: 800 },
  sad:         { with: "18",       without: "35,28,27,10751",     sort: "vote_average.desc", minVotes: 700 },
  excited:     { with: "28,12",    without: "99,10402",           sort: "popularity.desc",   minVotes: 500 },
  romantic:    { with: "10749",    without: "27,53,10752",        sort: "vote_average.desc", minVotes: 400 },
  thriller:    { with: "53,9648",  without: "35,16,10751",        sort: "vote_average.desc", minVotes: 600 },
  action:      { with: "28",       without: "35,10751,99",        sort: "popularity.desc",   minVotes: 500 },
  horror:      { with: "27",       without: "35,10751,16",        sort: "vote_average.desc", minVotes: 400 },
  mindbending: { with: "878,9648", without: "35,10751",           sort: "vote_average.desc", minVotes: 900 },
};

export const getMoodMovies = createServerFn({ method: "GET" })
  .inputValidator((d: { genres: string[]; mood?: string }) =>
    z.object({ genres: z.array(z.string()), mood: z.string().optional() }).parse(d))
  .handler(async ({ data }) => {
    const tune = data.mood ? MOOD_TUNING[data.mood] : undefined;
    const ids = data.genres.map((g) => GENRE_NAME_TO_ID[g]).filter(Boolean).join(",");
    if (!tune && !ids) return fbByGenres(data.genres);
    return safe(async () => {
      const pages = await Promise.all([1, 2].map((page) =>
        tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
          with_genres: tune?.with ?? ids,
          without_genres: tune?.without,
          sort_by: tune?.sort ?? "popularity.desc",
          "vote_count.gte": tune?.minVotes ?? 100,
          include_adult: "false",
          page,
        }).catch(() => ({ results: [] as TmdbListItem[] })),
      ));
      const list = normalizeList(pages.flatMap((p) => p.results));
      return list.length ? list : fbByGenres(data.genres);
    }, () => fbByGenres(data.genres));
  });

export const discoverMovies = createServerFn({ method: "GET" })
  .inputValidator((d: { q?: string; genre?: string; year?: string; min?: number; sort?: string }) =>
    z.object({
      q: z.string().optional(),
      genre: z.string().optional(),
      year: z.string().optional(),
      min: z.number().optional(),
      sort: z.string().optional(),
    }).parse(d))
  .handler(async ({ data }) => safe(async () => {
    const term = data.q?.trim();
    if (term) {
      // Search movies, series and people in parallel, over two pages each, so a
      // typed title, an actor or a director all return what the user expects.
      const [m1, m2, tvRes, personRes] = await Promise.all([
        tmdb<{ results: TmdbListItem[] }>("/search/movie", { query: term, include_adult: "false", page: 1 }).catch(() => ({ results: [] as TmdbListItem[] })),
        tmdb<{ results: TmdbListItem[] }>("/search/movie", { query: term, include_adult: "false", page: 2 }).catch(() => ({ results: [] as TmdbListItem[] })),
        tmdb<{ results: TmdbListItem[] }>("/search/tv", { query: term, include_adult: "false" }).catch(() => ({ results: [] as TmdbListItem[] })),
        tmdb<{ results: { known_for?: TmdbListItem[] }[] }>("/search/person", { query: term, include_adult: "false" }).catch(() => ({ results: [] as { known_for?: TmdbListItem[] }[] })),
      ]);
      const tvList = normalizeList(tvRes.results).map((m) => ({ ...m, id: `tv-${m.id}` }));
      const peopleWorks = normalizeList((personRes.results ?? []).slice(0, 3).flatMap((p) => p.known_for ?? []));
      // Searching a director or actor should surface their films, not documentaries about them.
      const byPerson = new Set(peopleWorks.map((m) => m.id));
      const seen = new Set<string>();
      let list = [...peopleWorks, ...normalizeList([...m1.results, ...m2.results]), ...tvList]
        .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));

      if (data.genre) list = list.filter((m) => m.genres.includes(data.genre as Genre));
      if (data.year) list = list.filter((m) => String(m.year) === data.year);
      if (data.min) list = list.filter((m) => m.rating >= (data.min ?? 0));

      // Relevance first when the user hasn't chosen an explicit sort order.
      if (!data.sort || data.sort === "popularity") {
        const want = term.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const rel = (m: Movie) => {
          const t = m.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          let s = 0;
          if (t === want) s += 1000;
          else if (t.startsWith(want)) s += 600;
          else if (t.includes(want)) s += 300;
          if (byPerson.has(m.id)) s += 900;
          // A documentary *about* the searched name is rarely what was wanted.
          if (byPerson.size > 0 && (m.genres as string[]).includes("Documentary")) s -= 400;
          return s + Math.min(100, m.popularity) + m.rating * 5;
        };
        return list.sort((a, b) => rel(b) - rel(a));
      }
      return sortList(list, data.sort);
    }
    const sortMap: Record<string, string> = {
      popularity: "popularity.desc",
      rating: "vote_average.desc",
      year: "primary_release_date.desc",
      title: "original_title.asc",
    };
    const res = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
      with_genres: data.genre ? GENRE_NAME_TO_ID[data.genre] : undefined,
      primary_release_year: data.year || undefined,
      "vote_average.gte": data.min || undefined,
      "vote_count.gte": 100,
      sort_by: sortMap[data.sort || "popularity"] || "popularity.desc",
    });
    const list = normalizeList(res.results);
    return list.length ? list : fbDiscover(data);
  }, () => fbDiscover(data)));

interface TmdbDetails extends TmdbListItem {
  runtime?: number;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  origin_country?: string[];
  production_countries?: { iso_3166_1: string; name: string }[];
  tagline?: string;
  genres?: { id: number; name: string }[];
  credits?: { cast?: { name: string }[]; crew?: { name: string; job: string }[] };
  videos?: { results?: { site: string; type: string; key: string; official?: boolean }[] };
  keywords?: { keywords?: { name: string }[] };
}

export const getMovieDetails = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }): Promise<Movie | null> => {
    try {
      const tv = isTvId(data.id);
      const it = await tmdb<TmdbDetails & { episode_run_time?: number[] }>(
        `${tv ? "/tv" : "/movie"}/${rawId(data.id)}`,
        { append_to_response: "credits,videos,keywords" },
      );
      const year = Number((it.release_date || it.first_air_date || "").slice(0, 4)) || 0;

      const genres = (it.genres ?? [])
        .map((g) => g.name as Genre)
        .filter((g): g is Genre => Boolean(g));
      const director =
        it.credits?.crew?.find((c) => c.job === "Director")?.name ||
        it.credits?.crew?.find((c) => c.job === "Executive Producer")?.name ||
        "";
      const cast = (it.credits?.cast ?? []).slice(0, 8).map((c) => c.name);
      const keywords = (it.keywords?.keywords ?? []).slice(0, 8).map((k) => k.name);
      const videos = it.videos?.results ?? [];
      const trailer =
        videos.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ||
        videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
        videos.find((v) => v.site === "YouTube");
      return {
        id: tv ? `tv-${it.id}` : String(it.id),
        title: it.title || it.name || "Untitled",
        year,
        genres,
        rating: Math.round((it.vote_average ?? 0) * 10) / 10,
        runtime: it.runtime ?? it.episode_run_time?.[0] ?? 0,
        overview: it.overview || "",
        director,
        cast,
        keywords,
        popularity: Math.min(100, Math.round(it.popularity ?? 0)),
        posterHue: (it.id * 37) % 360,
        posterUrl: it.poster_path ? `${IMG}/w500${it.poster_path}` : null,
        backdropUrl: it.backdrop_path ? `${IMG}/original${it.backdrop_path}` : null,
        trailerYoutubeId: trailer?.key ?? null,
        ...((it.original_title || it.original_name)
          ? { originalTitle: it.original_title || it.original_name }
          : {}),
        ...(it.original_language ? { originalLanguage: it.original_language } : {}),
        ...((it.origin_country?.[0] || it.production_countries?.[0]?.iso_3166_1)
          ? { originCountry: it.origin_country?.[0] || it.production_countries?.[0]?.iso_3166_1 }
          : {}),
        ...(it.production_countries?.[0]?.name ? { countryName: it.production_countries[0].name } : {}),
        ...(it.tagline ? { tagline: it.tagline } : {}),
      };
    } catch {
      return fbDetails(data.id);
    }
  });

export const getMovieImages = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }): Promise<string[]> => {
    try {
      const tv = isTvId(data.id);
      const images = await tmdb<{ backdrops?: { file_path: string; vote_average?: number }[] }>(
        `${tv ? "/tv" : "/movie"}/${rawId(data.id)}/images`,
        { include_image_language: "en,null" },
      );
      return (images.backdrops ?? [])
        .filter((image) => image.file_path)
        .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
        .slice(0, 9)
        .map((image) => `${IMG}/w780${image.file_path}`);
    } catch {
      return [];
    }
  });

export const getSimilar = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    try {
      const tv = isTvId(data.id);
      const res = await tmdb<{ results: TmdbListItem[] }>(
        `${tv ? "/tv" : "/movie"}/${rawId(data.id)}/recommendations`,
      );
      const list = normalizeList(res.results, tv ? "tv" : "movie");
      return list.length ? list : fbSimilar(data.id);
    } catch {
      return fbSimilar(data.id);
    }
  });


// ============================================================================
// Personalized recommendations (Phase 1 + 2): candidate pool from user seeds,
// enriched with details (director/cast/keywords), scored locally, explained.
// ============================================================================

async function fetchDetails(id: string): Promise<Movie | null> {
  try {
    const it = await tmdb<TmdbDetails>(`/movie/${id}`, {
      append_to_response: "credits,keywords",
    });
    const year = Number((it.release_date || "").slice(0, 4)) || 0;
    const genres = (it.genres ?? []).map((g) => g.name as Genre).filter((g): g is Genre => Boolean(g));
    return {
      id: String(it.id),
      title: it.title || it.name || "Untitled",
      year,
      genres,
      rating: Math.round((it.vote_average ?? 0) * 10) / 10,
      runtime: it.runtime ?? 0,
      overview: it.overview || "",
      director: it.credits?.crew?.find((c) => c.job === "Director")?.name || "",
      cast: (it.credits?.cast ?? []).slice(0, 8).map((c) => c.name),
      keywords: (it.keywords?.keywords ?? []).slice(0, 10).map((k) => k.name),
      popularity: Math.min(100, Math.round(it.popularity ?? 0)),
      posterHue: (it.id * 37) % 360,
      posterUrl: it.poster_path ? `${IMG}/w500${it.poster_path}` : null,
      backdropUrl: it.backdrop_path ? `${IMG}/original${it.backdrop_path}` : null,
      trailerYoutubeId: null,
    };
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const overlap = <T,>(a: readonly T[], b: readonly T[]) => a.filter((x) => b.includes(x)).length;

export interface ScoreBreakdown {
  genre: number;
  keyword: number;
  cast: number;
  director: number;
  year: number;
  popularity: number;
  quality: number;
  total: number;
}

export interface ScoredMovie {
  movie: Movie;
  score: number;
  breakdown: ScoreBreakdown;
  reason: string;
  matchedSeedId?: string;
  matchedSeedTitle?: string;
}

function contentSimVsSeeds(candidate: Movie, seeds: Movie[]): {
  breakdown: ScoreBreakdown;
  best: { seed: Movie; score: number } | null;
} {
  if (seeds.length === 0) {
    const quality = candidate.rating / 10;
    const popularity = candidate.popularity / 100;
    return {
      breakdown: { genre: 0, keyword: 0, cast: 0, director: 0, year: 0, popularity, quality, total: quality * 0.5 + popularity * 0.5 },
      best: null,
    };
  }
  let sumGenre = 0, sumKw = 0, sumCast = 0, sumDir = 0, sumYear = 0;
  let best: { seed: Movie; score: number } | null = null;
  for (const seed of seeds) {
    const g = overlap(candidate.genres, seed.genres) / Math.max(candidate.genres.length, seed.genres.length, 1);
    const k = overlap(candidate.keywords, seed.keywords) / Math.max(candidate.keywords.length, seed.keywords.length, 1);
    const c = overlap(candidate.cast, seed.cast) / Math.max(candidate.cast.length, seed.cast.length, 1);
    const d = seed.director && candidate.director === seed.director ? 1 : 0;
    const y = 1 - Math.min(Math.abs(candidate.year - seed.year) / 40, 1);
    const pair = g * 0.45 + k * 0.2 + c * 0.15 + d * 0.1 + y * 0.1;
    sumGenre += g; sumKw += k; sumCast += c; sumDir += d; sumYear += y;
    if (!best || pair > best.score) best = { seed, score: pair };
  }
  const n = seeds.length;
  const content = (sumGenre / n) * 0.45 + (sumKw / n) * 0.2 + (sumCast / n) * 0.15 + (sumDir / n) * 0.1 + (sumYear / n) * 0.1;
  const popularity = candidate.popularity / 100;
  const quality = candidate.rating / 10;
  const total = content * 0.6 + popularity * 0.2 + quality * 0.2;
  return {
    breakdown: {
      genre: sumGenre / n,
      keyword: sumKw / n,
      cast: sumCast / n,
      director: sumDir / n,
      year: sumYear / n,
      popularity,
      quality,
      total,
    },
    best,
  };
}

function buildReason(candidate: Movie, best: { seed: Movie; score: number } | null, ratings: Record<string, number>): string {
  if (!best) {
    if (candidate.rating >= 8) return `Top-rated pick — ${candidate.rating.toFixed(1)}/10 on TMDB`;
    return "Trending across the LumoroX catalog";
  }
  const seed = best.seed;
  const seedRating = ratings[seed.id];
  const dirMatch = seed.director && candidate.director === seed.director;
  const sharedCast = candidate.cast.filter((c) => seed.cast.includes(c));
  const sharedKw = candidate.keywords.filter((k) => seed.keywords.includes(k));
  const sharedGenres = candidate.genres.filter((g) => seed.genres.includes(g));

  if (dirMatch) return `Directed by ${candidate.director}, like ${seed.title}`;
  if (sharedCast.length > 0) return `Stars ${sharedCast[0]}, like ${seed.title}`;
  if (sharedKw.length >= 2) return `Shares themes (${sharedKw.slice(0, 2).join(", ")}) with ${seed.title}`;
  if (seedRating && seedRating >= 8) return `Because you rated ${seed.title} ${seedRating}/10`;
  if (sharedGenres.length > 0) return `${sharedGenres.slice(0, 2).join(" · ")} — like ${seed.title}`;
  return `Similar in feel to ${seed.title}`;
}

export const getPersonalizedRecommendations = createServerFn({ method: "POST" })
  .inputValidator((d: {
    likes: string[];
    dislikes: string[];
    watchlist: string[];
    ratings: Record<string, number>;
  }) => z.object({
    likes: z.array(z.string()),
    dislikes: z.array(z.string()),
    watchlist: z.array(z.string()),
    ratings: z.record(z.string(), z.number()),
  }).parse(d))
  .handler(async ({ data }): Promise<ScoredMovie[]> => {
    // Build seed IDs: liked + highly rated (>=7), cap to 6 to control API cost
    const highlyRated = Object.entries(data.ratings).filter(([, r]) => r >= 7).map(([id]) => id);
    const seedIds = Array.from(new Set([...data.likes, ...highlyRated])).slice(0, 6);

    if (seedIds.length === 0) {
      // Cold start: return trending as ScoredMovie w/ generic reasons
      const trending = await safe(
        async () => {
          const r = await tmdb<{ results: TmdbListItem[] }>("/trending/movie/week");
          const l = normalizeList(r.results);
          return l.length ? l : fbTrending();
        },
        fbTrending,
      );
      return trending.slice(0, 24).map((m): ScoredMovie => ({
        movie: m,
        score: m.rating / 10 * 0.5 + m.popularity / 100 * 0.5,
        breakdown: { genre: 0, keyword: 0, cast: 0, director: 0, year: 0, popularity: m.popularity / 100, quality: m.rating / 10, total: 0 },
        reason: m.rating >= 8 ? `Top-rated — ${m.rating.toFixed(1)}/10 on TMDB` : "Trending this week",
      }));
    }

    // 1. Fetch seed details (enriched) in parallel
    const seeds = (await Promise.all(seedIds.map((id) => fetchDetails(id)))).filter((m): m is Movie => Boolean(m));

    // 2. Pull both TMDB's recommendation graph and its "similar" graph for each
    //    seed, TV-aware, so series seeds also contribute instead of silently failing.
    const recLists = await Promise.all(
      seedIds.flatMap((id) => {
        const base = `${isTvId(id) ? "/tv" : "/movie"}/${rawId(id)}`;
        const tv = isTvId(id);
        return ["recommendations", "similar"].map(async (kind) => {
          try {
            const res = await tmdb<{ results: TmdbListItem[] }>(`${base}/${kind}`);
            const list = normalizeList(res.results);
            return tv ? list.map((m) => ({ ...m, id: `tv-${m.id}` })) : list;
          } catch { return [] as Movie[]; }
        });
      }),
    );

    // 3. Merge unique, drop anything already seen/liked/disliked, and drop
    //    genres the user has actively thumbed down.
    const blocked = new Set([...data.dislikes, ...data.likes, ...data.watchlist]);
    const dislikedSeeds = (await Promise.all(data.dislikes.slice(0, 6).map((id) => fetchDetails(id))))
      .filter((m): m is Movie => Boolean(m));
    const dislikedGenres = new Set(dislikedSeeds.flatMap((m) => m.genres as string[]));
    const likedGenres = new Set(seeds.flatMap((m) => m.genres as string[]));
    for (const g of likedGenres) dislikedGenres.delete(g);
    const merged = new Map<string, Movie>();
    for (const list of recLists) {
      for (const m of list) {
        if (blocked.has(m.id) || merged.has(m.id)) continue;
        if (m.genres.length > 0 && m.genres.every((g) => dislikedGenres.has(g as string))) continue;
        merged.set(m.id, m);
      }
    }

    // 4. Cap candidate pool for enrichment (avoid API blowup)
    const pool = Array.from(merged.values())
      .sort((a, b) => (b.rating * 0.6 + b.popularity / 100 * 0.4) - (a.rating * 0.6 + a.popularity / 100 * 0.4))
      .slice(0, 36);

    // 5. Enrich each candidate with details in parallel (cached; concurrency capped)
    const enriched = (await mapWithConcurrency(pool, 6, (m) => fetchDetails(m.id)))
      .filter((m): m is Movie => Boolean(m));

    // 6. Score
    const scored: ScoredMovie[] = enriched.map((cand) => {
      const { breakdown, best } = contentSimVsSeeds(cand, seeds);
      return {
        movie: cand,
        score: breakdown.total,
        breakdown,
        reason: buildReason(cand, best, data.ratings),
        matchedSeedId: best?.seed.id,
        matchedSeedTitle: best?.seed.title,
      };
    });

    return scored.sort((a, b) => b.score - a.score).slice(0, 24);
  });


// ---------------------------------------------------------------------------
// Worldwide / regional catalogue rows
// ---------------------------------------------------------------------------

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Top 10 trending today, worldwide. */
export const getTopTenToday = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/trending/movie/day");
    const list = normalizeList(data.results).slice(0, 10);
    return list.length ? list : fbTrending().slice(0, 10);
  }, () => fbTrending().slice(0, 10)),
);

/** Best rated releases of the last 30 days. */
export const getBestThisMonth = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const today = new Date();
    const from = new Date(today.getTime() - 30 * 24 * 60 * 60_000);
    const data = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
      sort_by: "vote_average.desc",
      "primary_release_date.gte": iso(from),
      "primary_release_date.lte": iso(today),
      "vote_count.gte": 50,
      include_adult: "false",
    });
    const list = normalizeList(data.results);
    return list.length ? list : fbTopRated();
  }, fbTopRated),
);

/** All-time greatest films (high vote count, high score). */
export const getAllTimeBest = createServerFn({ method: "GET" }).handler(async () =>
  safe(async () => {
    const data = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
      sort_by: "vote_average.desc",
      "vote_count.gte": 5000,
      include_adult: "false",
    });
    const list = normalizeList(data.results);
    return list.length ? list : fbTopRated();
  }, fbTopRated),
);

/**
 * Popular movies for a specific original language (e.g. te, ta, kn, hi, ml,
 * ja, ko, zh, es, fr). Falls back to the local catalogue when TMDB is down.
 */
export const getByLanguage = createServerFn({ method: "GET" })
  .inputValidator((d: { lang: string; window?: "recent" | "all" }) =>
    z.object({ lang: z.string().min(2).max(5), window: z.enum(["recent", "all"]).optional() }).parse(d))
  .handler(async ({ data }) =>
    safe(async () => {
      const today = new Date();
      const from = new Date(today.getTime() - 365 * 24 * 60 * 60_000);
      const res = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
        with_original_language: data.lang,
        sort_by: "popularity.desc",
        "vote_count.gte": 20,
        include_adult: "false",
        ...(data.window === "recent"
          ? { "primary_release_date.gte": iso(from), "primary_release_date.lte": iso(today) }
          : {}),
      });
      const list = normalizeList(res.results);
      return list.length ? list : fbPopular();
    }, fbPopular),
  );

// ============================================================================
// Genre browsing (newest → oldest, paginated) + full credits for detail pages.
// ============================================================================

/**
 * Everything in a genre — movies AND TV series/shows — ordered newest → oldest.
 * Paginated so the UI can offer a "Load more" button.
 */
export const getGenrePage = createServerFn({ method: "GET" })
  .inputValidator((d: { genre: string; page?: number }) =>
    z.object({ genre: z.string().min(1), page: z.number().int().min(1).max(500).optional() }).parse(d))
  .handler(async ({ data }) => {
    const page = data.page ?? 1;
    return safe(
      async () => {
        const id = GENRE_NAME_TO_ID[data.genre];
        if (!id) return { movies: [] as Movie[], page, totalPages: 1 };
        const today = new Date().toISOString().slice(0, 10);
        const tvId = TV_GENRE_ID_FOR[data.genre];

        const moviePromise = tmdb<{ results: TmdbListItem[]; total_pages?: number }>("/discover/movie", {
          with_genres: id,
          sort_by: "primary_release_date.desc",
          "primary_release_date.lte": today,
          "vote_count.gte": 20,
          include_adult: "false",
          page,
        });
        const tvPromise = tvId
          ? tmdb<{ results: TmdbListItem[]; total_pages?: number }>("/discover/tv", {
              with_genres: tvId,
              sort_by: "first_air_date.desc",
              "first_air_date.lte": today,
              "vote_count.gte": 20,
              include_adult: "false",
              page,
            }).catch(() => ({ results: [] as TmdbListItem[], total_pages: 1 }))
          : Promise.resolve({ results: [] as TmdbListItem[], total_pages: 1 });

        const [movieRes, tvRes] = await Promise.all([moviePromise, tvPromise]);
        const dated = [
          ...movieRes.results.map((r) => ({ r, kind: "movie" as const, d: r.release_date ?? "" })),
          ...tvRes.results.map((r) => ({ r, kind: "tv" as const, d: r.first_air_date ?? "" })),
        ].sort((a, b) => b.d.localeCompare(a.d));

        const movies = dated.flatMap((x) => normalizeList([x.r], x.kind));
        if (!movies.length && page === 1) {
          return { movies: fbByGenre(data.genre).sort((a, b) => b.year - a.year), page, totalPages: 1 };
        }
        return {
          movies,
          page,
          totalPages: Math.min(Math.max(movieRes.total_pages ?? 1, tvRes.total_pages ?? 1), 500),
        };
      },
      () => ({
        movies: page === 1 ? fbByGenre(data.genre).sort((a, b) => b.year - a.year) : [],
        page,
        totalPages: 1,
      }),
    );
  });

/**
 * Recently released titles for a specific country/region (TMDB release region),
 * newest first — used for the "New releases around the world" home rows.
 */
export const getRecentByRegion = createServerFn({ method: "GET" })
  .inputValidator((d: { region: string; lang?: string }) =>
    z.object({ region: z.string().min(2).max(2), lang: z.string().min(2).max(5).optional() }).parse(d))
  .handler(async ({ data }) =>
    safe(async () => {
      const today = new Date();
      const from = new Date(today.getTime() - 120 * 24 * 60 * 60_000);
      const res = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
        region: data.region,
        with_origin_country: data.region,
        ...(data.lang ? { with_original_language: data.lang } : {}),
        sort_by: "primary_release_date.desc",
        "primary_release_date.gte": iso(from),
        "primary_release_date.lte": iso(today),
        "vote_count.gte": 5,
        include_adult: "false",
      });
      let list = normalizeList(res.results);
      if (list.length < 6) {
        const relaxed = await tmdb<{ results: TmdbListItem[] }>("/discover/movie", {
          ...(data.lang ? { with_original_language: data.lang } : { with_origin_country: data.region }),
          sort_by: "primary_release_date.desc",
          "primary_release_date.gte": iso(new Date(today.getTime() - 365 * 24 * 60 * 60_000)),
          "primary_release_date.lte": iso(today),
          include_adult: "false",
        });
        list = normalizeList(relaxed.results);
      }
      return list.length ? list : fbNewest();
    }, fbNewest),
  );


export interface CreditPerson {
  id: string;
  name: string;
  role: string;
  profileUrl: string | null;
}

export const getMovieCredits = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }): Promise<{ cast: CreditPerson[]; crew: CreditPerson[] }> => {
    try {
      const res = await tmdb<{
        cast?: { id: number; name: string; character?: string; profile_path?: string | null; order?: number }[];
        crew?: { id: number; name: string; job?: string; department?: string; profile_path?: string | null }[];
      }>(`${isTvId(data.id) ? "/tv" : "/movie"}/${rawId(data.id)}/credits`);
      const cast: CreditPerson[] = (res.cast ?? []).slice(0, 24).map((c) => ({
        id: `cast-${c.id}-${c.character ?? ""}`,
        name: c.name,
        role: c.character || "Cast",
        profileUrl: c.profile_path ? `${IMG}/w185${c.profile_path}` : null,
      }));
      const KEY_JOBS = [
        "Director", "Producer", "Executive Producer", "Screenplay", "Writer", "Story",
        "Original Music Composer", "Director of Photography", "Editor", "Production Design",
        "Costume Design",
      ];
      const seen = new Set<string>();
      const crew: CreditPerson[] = (res.crew ?? [])
        .filter((c) => c.job && KEY_JOBS.includes(c.job))
        .sort((a, b) => KEY_JOBS.indexOf(a.job!) - KEY_JOBS.indexOf(b.job!))
        .filter((c) => {
          const k = `${c.id}-${c.job}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .slice(0, 18)
        .map((c) => ({
          id: `crew-${c.id}-${c.job}`,
          name: c.name,
          role: c.job || c.department || "Crew",
          profileUrl: c.profile_path ? `${IMG}/w185${c.profile_path}` : null,
        }));
      // Merge cast + crew into one entry per person (e.g. "Director · Hero").
      const byPerson = new Map<string, CreditPerson & { roles: string[] }>();
      for (const p of [...cast, ...crew]) {
        const pid = p.id.split("-")[1];
        const ex = byPerson.get(pid);
        if (ex) {
          if (!ex.roles.includes(p.role)) ex.roles.push(p.role);
          if (!ex.profileUrl && p.profileUrl) ex.profileUrl = p.profileUrl;
        } else {
          byPerson.set(pid, { ...p, id: `person-${pid}`, roles: [p.role] });
        }
      }
      const people = [...byPerson.values()].map(({ roles, ...p }) => ({ ...p, role: roles.join(" · ") }));
      return { cast: people, crew: [] };
    } catch {
      return { cast: [], crew: [] };
    }
  });

export interface WatchProvider {
  id: number;
  name: string;
  logoUrl: string | null;
}
export interface WatchProviders {
  link: string | null;
  stream: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}

/**
 * Legal "where to watch" options (stream / rent / buy) for a title, sourced
 * from TMDB's JustWatch-backed provider data. Falls back to an empty result
 * when the region has no listings or TMDB is unavailable.
 */
export const getWatchProviders = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string; region?: string }) =>
    z.object({ id: z.string(), region: z.string().length(2).optional() }).parse(d),
  )
  .handler(async ({ data }): Promise<WatchProviders> => {
    const empty: WatchProviders = { link: null, stream: [], rent: [], buy: [] };
    try {
      const res = await tmdb<{
        results?: Record<
          string,
          { link?: string; flatrate?: TmdbProvider[]; free?: TmdbProvider[]; ads?: TmdbProvider[]; rent?: TmdbProvider[]; buy?: TmdbProvider[] }
        >;
      }>(`${isTvId(data.id) ? "/tv" : "/movie"}/${rawId(data.id)}/watch/providers`);
      const region = (data.region ?? "IN").toUpperCase();
      const entry = res.results?.[region] ?? res.results?.["US"] ?? res.results?.["GB"];
      if (!entry) return empty;
      const map = (list?: TmdbProvider[]): WatchProvider[] =>
        (list ?? [])
          .sort((a, b) => (a.display_priority ?? 99) - (b.display_priority ?? 99))
          .slice(0, 8)
          .map((p) => ({
            id: p.provider_id,
            name: p.provider_name,
            logoUrl: p.logo_path ? `${IMG}/w92${p.logo_path}` : null,
          }));
      return {
        link: entry.link ?? null,
        stream: map([...(entry.flatrate ?? []), ...(entry.free ?? []), ...(entry.ads ?? [])]),
        rent: map(entry.rent),
        buy: map(entry.buy),
      };
    } catch {
      return empty;
    }
  });

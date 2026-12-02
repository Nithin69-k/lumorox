import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { MovieRow } from "@/components/MovieRow";
import { MovieRowSkeleton } from "@/components/MovieCardSkeleton";
import { Hero } from "@/components/Hero";
import { GENRES, genreSlug } from "@/data/genres";
import { motion } from "framer-motion";
import {
  getTrending, getPopular, getTopRated, getUpcoming, getByGenre,
  getNowPlaying, getLatestReleases,
  getTopTenToday, getBestThisMonth, getAllTimeBest, getByLanguage, getRecentByRegion,
} from "@/lib/tmdb.functions";

// Auto-refresh cadence for catalogue data (15 minutes)
const REFRESH_MS = 15 * 60_000;
const live = { staleTime: REFRESH_MS, refetchInterval: REFRESH_MS, refetchOnWindowFocus: true } as const;

const trendingOpts = queryOptions({ queryKey: ["tmdb", "trending"], queryFn: () => getTrending(), ...live });
const nowPlayingOpts = queryOptions({ queryKey: ["tmdb", "nowPlaying"], queryFn: () => getNowPlaying(), ...live });
const latestOpts = queryOptions({ queryKey: ["tmdb", "latest"], queryFn: () => getLatestReleases(), ...live });
const popularOpts = queryOptions({ queryKey: ["tmdb", "popular"], queryFn: () => getPopular(), ...live });
const topRatedOpts = queryOptions({ queryKey: ["tmdb", "topRated"], queryFn: () => getTopRated(), ...live });
const upcomingOpts = queryOptions({ queryKey: ["tmdb", "upcoming"], queryFn: () => getUpcoming(), ...live });
const topTenOpts = queryOptions({ queryKey: ["tmdb", "topTenToday"], queryFn: () => getTopTenToday(), ...live });
const bestMonthOpts = queryOptions({ queryKey: ["tmdb", "bestMonth"], queryFn: () => getBestThisMonth(), ...live });
const allTimeOpts = queryOptions({ queryKey: ["tmdb", "allTimeBest"], queryFn: () => getAllTimeBest(), ...live });
const langOpts = (lang: string, window?: "recent" | "all") =>
  queryOptions({
    queryKey: ["tmdb", "lang", lang, window ?? "all"],
    queryFn: () => getByLanguage({ data: { lang, ...(window ? { window } : {}) } }),
    ...live,
  });
const regionOpts = (region: string, lang?: string) =>
  queryOptions({
    queryKey: ["tmdb", "region", region, lang ?? "any"],
    queryFn: () => getRecentByRegion({ data: { region, ...(lang ? { lang } : {}) } }),
    ...live,
  });
const genreOpts = (g: string) => queryOptions({ queryKey: ["tmdb", "genre", g], queryFn: () => getByGenre({ data: { genre: g } }), ...live });

// Recently released titles, grouped by country/region of release
const REGION_ROWS: Array<{ region: string; lang?: string; title: string }> = [
  { region: "IN", lang: "te", title: "New Releases in India · Telugu" },
  { region: "IN", lang: "ta", title: "New Releases in India · Tamil" },
  { region: "IN", lang: "hi", title: "New Releases in India · Hindi" },
  { region: "US", title: "New Releases in the USA" },
  { region: "GB", title: "New Releases in the UK" },
  { region: "JP", lang: "ja", title: "New Releases in Japan" },
  { region: "KR", lang: "ko", title: "New Releases in South Korea" },
  { region: "CN", lang: "zh", title: "New Releases in China" },
  { region: "FR", lang: "fr", title: "New Releases in France" },
  { region: "ES", lang: "es", title: "New Releases in Spain" },
];

// Worldwide language rows shown on the home page
const LANGUAGE_ROWS: Array<{ lang: string; title: string }> = [
  { lang: "te", title: "Telugu Cinema" },
  { lang: "ta", title: "Tamil Cinema" },
  { lang: "kn", title: "Kannada Cinema" },
  { lang: "ml", title: "Malayalam Cinema" },
  { lang: "hi", title: "Hindi / Bollywood" },
  { lang: "ja", title: "Japanese Cinema" },
  { lang: "ko", title: "Korean Cinema" },
  { lang: "zh", title: "Chinese Cinema" },
  { lang: "es", title: "Spanish Cinema" },
  { lang: "fr", title: "French Cinema" },
];


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Lumorox Cinema — Discover Your Next Favorite Film" },
      { name: "description", content: "Explore world cinema, new releases, acclaimed films, trailers and thoughtful recommendations curated for your next great watch." },
      { property: "og:title", content: "Lumorox Cinema — Discover Your Next Favorite Film" },
      { property: "og:description", content: "Explore world cinema, new releases, acclaimed films, trailers and thoughtful recommendations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://lumorox.vercel.app/" },
    ],
    links: [{ rel: "canonical", href: "https://lumorox.vercel.app/" }],
  }),
  loader: ({ context }) => {
    context.queryClient.ensureQueryData(trendingOpts);
    context.queryClient.prefetchQuery(nowPlayingOpts);
    context.queryClient.prefetchQuery(latestOpts);
    context.queryClient.prefetchQuery(popularOpts);
    context.queryClient.prefetchQuery(topRatedOpts);
    context.queryClient.prefetchQuery(upcomingOpts);
    context.queryClient.prefetchQuery(topTenOpts);
    context.queryClient.prefetchQuery(bestMonthOpts);
  },
  component: HomePage,
});

function HomePage() {
  const { data: trendingList } = useSuspenseQuery(trendingOpts);
  const hero = trendingList[0];

  return (
    <>
      {!hero && <h1 className="sr-only">Lumorox Cinema — discover your next favorite film</h1>}
      {hero && <Hero movie={hero} />}


      <div className="space-y-2 pb-2">
        <Suspense fallback={<MovieRowSkeleton title="Top 10 Today" />}><TopTenRow /></Suspense>
        <MovieRow title="Trending This Week" subtitle="What the world is watching right now" movies={trendingList} />
        <Suspense fallback={<MovieRowSkeleton title="In Cinemas Now" />}><NowPlayingRow /></Suspense>
        <Suspense fallback={<MovieRowSkeleton title="New Movies" />}><LatestRow /></Suspense>
        <Suspense fallback={<MovieRowSkeleton title="Best This Month" />}><BestMonthRow /></Suspense>
        <Suspense fallback={<MovieRowSkeleton title="Popular Right Now" />}><PopularRow /></Suspense>
        <LazyRow fallback={<MovieRowSkeleton title="Top Rated" />}><Suspense fallback={<MovieRowSkeleton title="Top Rated" />}><TopRatedRow /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Best Movies of All Time" />}><Suspense fallback={<MovieRowSkeleton title="Best Movies of All Time" />}><AllTimeRow /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Coming Soon" />}><Suspense fallback={<MovieRowSkeleton title="Coming Soon" />}><UpcomingRow /></Suspense></LazyRow>

        <section aria-labelledby="region-releases" className="container mx-auto px-4 pt-8">
          <p className="eyebrow-label">Cinema without borders</p>
          <h2 id="region-releases" className="mt-1 font-display text-2xl text-foreground sm:text-3xl">
            New Releases Around the World
          </h2>
          <div className="accent-rule mt-2" />
          <p className="mt-2 text-sm text-muted-foreground">
            The latest cinema releases country by country, refreshed daily.
          </p>
        </section>
        {REGION_ROWS.map((r) => (
          <LazyRow key={`${r.region}-${r.lang ?? "any"}`} fallback={<MovieRowSkeleton title={r.title} />}>
            <Suspense fallback={<MovieRowSkeleton title={r.title} />}>
              <RegionRow region={r.region} {...(r.lang ? { lang: r.lang } : {})} title={r.title} />
            </Suspense>
          </LazyRow>
        ))}

        {LANGUAGE_ROWS.map((l) => (
          <LazyRow key={l.lang} fallback={<MovieRowSkeleton title={l.title} />}>
            <Suspense fallback={<MovieRowSkeleton title={l.title} />}>
              <LanguageRow lang={l.lang} title={l.title} />
            </Suspense>
          </LazyRow>
        ))}

        <LazyRow fallback={<MovieRowSkeleton title="Action & Adventure" />}><Suspense fallback={<MovieRowSkeleton title="Action & Adventure" />}><GenreRow genre="Action" title="Action & Adventure" /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Mind-Bending Sci-Fi" />}><Suspense fallback={<MovieRowSkeleton title="Mind-Bending Sci-Fi" />}><GenreRow genre="Science Fiction" title="Mind-Bending Sci-Fi" /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Drama Spotlight" />}><Suspense fallback={<MovieRowSkeleton title="Drama Spotlight" />}><GenreRow genre="Drama" title="Drama Spotlight" /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Animation Picks" />}><Suspense fallback={<MovieRowSkeleton title="Animation Picks" />}><GenreRow genre="Animation" title="Animation Picks" /></Suspense></LazyRow>



        <section className="container mx-auto px-4 py-12">
          <p className="eyebrow-label">Find your next frame</p>
          <h2 className="mt-1 font-display text-3xl text-foreground">Browse by Genre</h2>
          <div className="accent-rule mt-2" />
          <div className="genre-grid mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4">
            {GENRES.map((g, i) => (
              <motion.div
                key={g}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.35, delay: (i % 8) * 0.03 }}
              >
                <Link
                  to="/genre/$genre"
                  params={{ genre: genreSlug(g) }}
                  aria-label={`Browse all ${g} movies, newest first`}
                  className="genre-tile group relative flex h-24 items-end overflow-hidden border border-foreground/10 p-3 transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-28 sm:p-4"
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-3 -top-5 font-display text-7xl leading-none text-foreground/15 transition-transform duration-500 group-hover:scale-110 group-hover:text-foreground/25"
                  >
                    {g.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="relative font-display text-lg text-foreground transition-transform duration-300 group-hover:translate-x-1 sm:text-xl">
                    {g}
                  </span>
                </Link>
              </motion.div>
            ))}
          </div>
        </section>

      </div>
    </>
  );
}

// Renders children (and fires their data fetches) only when the row scrolls
// near the viewport, so the first screen on phones isn't competing with 30+
// requests for rows the user hasn't reached yet.
function LazyRow({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  return <div ref={ref}>{visible ? children : fallback}</div>;
}

function NowPlayingRow() {
  const { data } = useSuspenseQuery(nowPlayingOpts);
  return <MovieRow title="In Cinemas Now" movies={data} />;
}
function LatestRow() {
  const { data } = useSuspenseQuery(latestOpts);
  return <MovieRow title="New Movies" movies={data} />;
}
function PopularRow() {
  const { data } = useSuspenseQuery(popularOpts);
  return <MovieRow title="Popular Right Now" movies={data} />;
}
function TopTenRow() {
  const { data } = useSuspenseQuery(topTenOpts);
  return <MovieRow title="Top 10 Today" subtitle="Ranked by global viewers today" movies={data} ranked />;
}
function BestMonthRow() {
  const { data } = useSuspenseQuery(bestMonthOpts);
  return <MovieRow title="Best This Month" movies={data} />;
}
function AllTimeRow() {
  const { data } = useSuspenseQuery(allTimeOpts);
  return <MovieRow title="Best Movies of All Time" movies={data} />;
}
function LanguageRow({ lang, title }: { lang: string; title: string }) {
  const { data } = useSuspenseQuery(langOpts(lang));
  return <MovieRow title={title} movies={data} />;
}

function RegionRow({ region, lang, title }: { region: string; lang?: string; title: string }) {
  const { data } = useSuspenseQuery(regionOpts(region, lang));
  return <MovieRow title={title} movies={data} subtitle="Newest first" />;
}

function TopRatedRow() {
  const { data } = useSuspenseQuery(topRatedOpts);
  return <MovieRow title="Top Rated" movies={data} />;
}
function UpcomingRow() {
  const { data } = useSuspenseQuery(upcomingOpts);
  return <MovieRow title="Coming Soon" movies={data} />;
}
function GenreRow({ genre, title }: { genre: string; title?: string }) {
  const { data } = useSuspenseQuery(genreOpts(genre));
  return <MovieRow title={title ?? genre} movies={data} />;
}

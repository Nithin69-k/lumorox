import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { MovieRow } from "@/components/MovieRow";
import { MovieRowSkeleton } from "@/components/MovieCardSkeleton";
import { Hero } from "@/components/Hero";
import { MoviePoster } from "@/components/MoviePoster";
import { Button } from "@/components/ui/button";
import { GENRES, genreSlug } from "@/data/genres";
import { motion } from "framer-motion";
import { ArrowRight, Globe2 } from "lucide-react";
import {
  getTrending, getPopular, getTopRated, getUpcoming, getByGenre,
  getNowPlaying, getLatestReleases,
  getTopTenToday, getBestThisMonth, getAllTimeBest,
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
const genreOpts = (g: string) => queryOptions({ queryKey: ["tmdb", "genre", g], queryFn: () => getByGenre({ data: { genre: g } }), ...live });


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

        <section className="container mx-auto px-4 py-8 sm:py-10" aria-labelledby="browse-genres">
          <p className="eyebrow-label">Find your next frame</p>
          <h2 id="browse-genres" className="mt-1 font-display text-3xl text-foreground">Browse by Genre</h2>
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
                  <span aria-hidden className="pointer-events-none absolute -right-3 -top-5 font-display text-7xl leading-none text-foreground/15 transition-transform duration-500 group-hover:scale-110 group-hover:text-foreground/25">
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

        <LazyRow fallback={<MovieRowSkeleton title="Top Rated" />}><Suspense fallback={<MovieRowSkeleton title="Top Rated" />}><TopRatedRow /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Best Movies of All Time" />}><Suspense fallback={<MovieRowSkeleton title="Best Movies of All Time" />}><AllTimeRow /></Suspense></LazyRow>
        <LazyRow fallback={<MovieRowSkeleton title="Coming Soon" />}><Suspense fallback={<MovieRowSkeleton title="Coming Soon" />}><UpcomingRow /></Suspense></LazyRow>

        <section className="my-6 border-y border-border bg-surface/40 py-10 sm:py-14" aria-labelledby="world-cinema-title">
          <div className="container mx-auto grid items-center gap-8 px-4 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:gap-12">
            <div className="min-w-0">
              <p className="eyebrow-label flex items-center gap-2"><Globe2 aria-hidden className="h-4 w-4" /> Cinema without borders</p>
              <h2 id="world-cinema-title" className="mt-3 max-w-xl font-display text-4xl leading-none text-foreground sm:text-5xl">
                Stories from everywhere.
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
                Explore fresh discoveries by language and region — from Telugu and Tamil cinema to Japan, Korea, and beyond.
              </p>
              <Button asChild size="lg" className="mt-6 gap-2">
                <Link to="/world-cinema">Explore World Cinema <ArrowRight aria-hidden className="h-4 w-4" /></Link>
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-3 md:justify-self-end md:gap-4">
              {trendingList.slice(0, 3).map((movie, index) => (
                <Link
                  key={movie.id}
                  to="/world-cinema"
                  aria-label={`Explore world cinema, featuring ${movie.title}`}
                  className={`block overflow-hidden rounded-sm border border-foreground/10 shadow-[var(--shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${index === 1 ? "mt-6" : ""}`}
                >
                  <div className="aspect-[2/3] w-[25vw] max-w-[150px] sm:w-[30vw] md:w-[140px] lg:w-[165px]">
                    <MoviePoster movie={movie} rounded="rounded-sm" />
                  </div>
                </Link>
              ))}
            </div>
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
function TopRatedRow() {
  const { data } = useSuspenseQuery(topRatedOpts);
  return <MovieRow title="Top Rated" movies={data} />;
}
function UpcomingRow() {
  const { data } = useSuspenseQuery(upcomingOpts);
  return <MovieRow title="Coming Soon" movies={data} />;
}

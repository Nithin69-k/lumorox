import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Globe2, Languages } from "lucide-react";
import { z } from "zod";
import { MovieCard } from "@/components/MovieCard";
import { MovieGridSkeleton } from "@/components/MovieCardSkeleton";
import { Button } from "@/components/ui/button";
import { getByLanguage, getRecentByRegion } from "@/lib/tmdb.functions";
import { Suspense } from "react";

const searchSchema = z.object({
  mode: fallback(z.string(), "language").default("language"),
  collection: fallback(z.string(), "te").default("te"),
});

const LANGUAGES = [
  { code: "te", name: "Telugu", region: "India" },
  { code: "ta", name: "Tamil", region: "India" },
  { code: "kn", name: "Kannada", region: "India" },
  { code: "ml", name: "Malayalam", region: "India" },
  { code: "hi", name: "Hindi", region: "India" },
  { code: "ja", name: "Japanese", region: "Japan" },
  { code: "ko", name: "Korean", region: "South Korea" },
  { code: "zh", name: "Chinese", region: "China" },
  { code: "es", name: "Spanish", region: "Spain & Latin America" },
  { code: "fr", name: "French", region: "France" },
  { code: "en", name: "English", region: "Worldwide" },
] as const;

const REGIONS = [
  { code: "IN", name: "India", note: "South Asian cinema" },
  { code: "JP", name: "Japan", note: "Japanese cinema" },
  { code: "KR", name: "South Korea", note: "Korean cinema" },
  { code: "CN", name: "China", note: "Chinese cinema" },
  { code: "US", name: "United States", note: "Hollywood & beyond" },
  { code: "GB", name: "United Kingdom", note: "British cinema" },
  { code: "FR", name: "France", note: "French cinema" },
  { code: "ES", name: "Spain", note: "Spanish cinema" },
] as const;

const getCollection = (mode: string, collection: string) => {
  if (mode === "region") {
    return getRecentByRegion({ data: { region: collection } });
  }
  return getByLanguage({ data: { lang: collection, window: "recent" } });
};

const collectionOptions = (mode: string, collection: string) =>
  queryOptions({
    queryKey: ["tmdb", "world-cinema", mode, collection],
    queryFn: () => getCollection(mode, collection),
    staleTime: 15 * 60_000,
  });

export const Route = createFileRoute("/world-cinema")({
  validateSearch: zodValidator(searchSchema),
  loaderDeps: ({ search }) => ({ mode: search.mode, collection: search.collection }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(collectionOptions(deps.mode, deps.collection)),
  head: () => ({
    meta: [
      { title: "World Cinema — Discover Films by Language & Region | Lumorox" },
      { name: "description", content: "Explore recent movies from around the world. Browse Telugu, Tamil, Kannada, Hindi, Japanese, Korean, Chinese, French, Spanish and more cinema by language or region." },
      { property: "og:title", content: "World Cinema — Lumorox" },
      { property: "og:description", content: "Discover recent films by language and region, all in one cinematic collection." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://lumorox.vercel.app/world-cinema" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://lumorox.vercel.app/world-cinema" }],
  }),
  component: WorldCinemaPage,
});

function WorldCinemaPage() {
  const navigate = useNavigate({ from: "/world-cinema" });
  const { mode, collection } = Route.useSearch();
  const safeMode = mode === "region" ? "region" : "language";
  const title = safeMode === "region"
    ? REGIONS.find((item) => item.code === collection)?.name ?? "India"
    : LANGUAGES.find((item) => item.code === collection)?.name ?? "Telugu";
  const { data: rawMovies } = useSuspenseQuery(collectionOptions(safeMode, collection));
  const movies = [...rawMovies].sort((a, b) => b.year - a.year || b.popularity - a.popularity);

  const choose = (nextMode: "language" | "region", nextCollection: string) =>
    navigate({ search: { mode: nextMode, collection: nextCollection } });

  return (
    <main className="container mx-auto min-w-0 px-4 pb-14 pt-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 rounded-full glass px-3 py-1.5 text-sm text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" /> Back to cinema
      </Link>

      <section className="relative isolate mt-5 overflow-hidden rounded-sm border border-foreground/10 bg-surface px-5 py-8 sm:px-8 sm:py-11 lg:px-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_0%,color-mix(in_oklab,var(--brand)_24%,transparent),transparent_48%),linear-gradient(120deg,transparent_35%,color-mix(in_oklab,var(--gold)_8%,transparent))]" />
        <div className="relative max-w-3xl">
          <p className="eyebrow-label flex items-center gap-2"><Globe2 aria-hidden className="h-4 w-4" /> A world of cinema</p>
          <h1 className="mt-3 font-display text-4xl leading-[0.95] text-foreground sm:text-6xl">
            Stories cross every border.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Discover new voices, familiar favorites, and films worth finding — curated by language or the place they call home.
          </p>
          <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium text-muted-foreground">
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">Fresh releases</span>
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">Worldwide stories</span>
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">One collection at a time</span>
          </div>
        </div>
      </section>

      <section className="mt-8" aria-label="Choose a world cinema collection">
        <div className="mb-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => choose("language", LANGUAGES[0].code)}
            aria-pressed={safeMode === "language"}
            className={`flex min-h-14 items-center justify-center gap-2 rounded-sm border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-16 sm:text-base ${safeMode === "language" ? "border-brand bg-brand/10 text-foreground" : "border-border bg-surface text-muted-foreground hover:border-brand/50 hover:text-foreground"}`}
          >
            <Languages aria-hidden className="h-4 w-4" /> By language
          </button>
          <button
            type="button"
            onClick={() => choose("region", REGIONS[0].code)}
            aria-pressed={safeMode === "region"}
            className={`flex min-h-14 items-center justify-center gap-2 rounded-sm border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-16 sm:text-base ${safeMode === "region" ? "border-brand bg-brand/10 text-foreground" : "border-border bg-surface text-muted-foreground hover:border-brand/50 hover:text-foreground"}`}
          >
            <Globe2 aria-hidden className="h-4 w-4" /> By region
          </button>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] xl:items-start">
          <div className="min-w-0 rounded-sm border border-border bg-surface/50 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow-label">Choose your perspective</p>
                <h2 className="mt-1 font-display text-2xl text-foreground sm:text-3xl">
                  {safeMode === "language" ? "Languages" : "Regions"}
                </h2>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{safeMode === "language" ? LANGUAGES.length : REGIONS.length} collections</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
              {safeMode === "language"
                ? LANGUAGES.map((item) => {
                    const active = collection === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => choose("language", item.code)}
                        aria-pressed={active}
                        className={`min-w-0 rounded-sm border px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${active ? "border-brand bg-brand/10" : "border-border bg-background/60 hover:border-brand/50"}`}
                      >
                        <span className="block truncate text-sm font-semibold text-foreground">{item.name}</span>
                        <span className="mt-1 block truncate text-[11px] text-muted-foreground">{item.region}</span>
                      </button>
                    );
                  })
                : REGIONS.map((item) => {
                    const active = collection === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => choose("region", item.code)}
                        aria-pressed={active}
                        className={`min-w-0 rounded-sm border px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${active ? "border-brand bg-brand/10" : "border-border bg-background/60 hover:border-brand/50"}`}
                      >
                        <span className="block truncate text-sm font-semibold text-foreground">{item.name}</span>
                        <span className="mt-1 block truncate text-[11px] text-muted-foreground">{item.note}</span>
                      </button>
                    );
                  })}
            </div>
          </div>

          <section aria-labelledby="collection-heading" className="min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
              <div className="min-w-0">
                <p className="eyebrow-label">Now showing</p>
                <h2 id="collection-heading" className="mt-1 truncate font-display text-3xl text-foreground sm:text-4xl">
                  {title} Cinema
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">Recent discoveries, with the newest titles first.</p>
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link to="/search" search={{ q: "", genre: "", year: "", min: 0, sort: "year" }}>
                  Search titles <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
            <Suspense fallback={<MovieGridSkeleton count={8} />}>
              <MovieCollection mode={safeMode} collection={collection} />
            </Suspense>
          </section>
        </div>
      </section>
    </main>
  );
}

function MovieCollection({ mode, collection }: { mode: "language" | "region"; collection: string }) {
  const { data } = useSuspenseQuery(collectionOptions(mode, collection));
  const movies = [...data].sort((a, b) => b.year - a.year || b.popularity - a.popularity);

  return movies.length ? (
    <div className="mt-5 grid min-w-0 grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4">
      {movies.map((movie, index) => (
        <MovieCard key={movie.id} movie={movie} index={index} className="w-full min-w-0" />
      ))}
    </div>
  ) : (
    <div className="mt-5 rounded-sm border border-dashed border-border px-5 py-10 text-center">
      <p className="font-display text-2xl text-foreground">No recent titles found</p>
      <p className="mt-2 text-sm text-muted-foreground">Try another language or region to keep exploring.</p>
    </div>
  );
}
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { ArrowDown, Info, Play, Plus, Star } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { Movie } from "@/data/movies";
import { getMovieDetails } from "@/lib/tmdb.functions";
import { useUserStore } from "@/store/user";
import { MoviePoster } from "./MoviePoster";

export function Hero({ movie }: { movie: Movie }) {
  const toggleWatchlist = useUserStore((s) => s.toggleWatchlist);
  const inWatchlist = useUserStore((s) => s.watchlist.includes(movie.id));
  const { data: details } = useQuery({
    queryKey: ["tmdb", "details", movie.id],
    queryFn: () => getMovieDetails({ data: { id: movie.id } }),
    staleTime: 15 * 60 * 1000,
  });
  const runtime = details?.runtime ?? movie.runtime;

  return (
    <section className="relative -mt-28 h-[min(850px,100svh)] min-h-[680px] w-full overflow-hidden pt-24 md:h-[86vh] md:min-h-[720px]" aria-label={`Featured film: ${movie.title}`}>
      <div className="absolute inset-0">
        <MoviePoster
          movie={{ ...movie, posterUrl: movie.backdropUrl ?? movie.posterUrl }}
          rounded=""
          loading="eager"
          alt=""
          className="object-cover object-[center_32%] brightness-[0.58]"
        />
      </div>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-background/95 via-background/50 to-background/10" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-background via-background/25 to-background/10" />

      <div className="container relative z-10 mx-auto grid h-full grid-cols-1 items-end gap-8 px-4 pb-10 pt-16 md:grid-cols-[minmax(0,1fr)_290px] md:items-center md:pb-8 md:pt-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-3xl"
        >
          <span className="eyebrow-label inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" /> Lumorox presents · Featured film
          </span>
          <h1 className="mt-3 max-w-3xl font-display text-5xl leading-[0.9] text-foreground sm:text-7xl md:text-8xl">
            {movie.title}
          </h1>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-foreground/80">
            {movie.rating > 0 && (
              <span className="flex items-center gap-1.5 text-gold">
                <Star className="h-4 w-4 fill-current" /> {movie.rating.toFixed(1)}
              </span>
            )}
            <span>{movie.year || "New release"}</span>
            {runtime > 0 && <span>{Math.floor(runtime / 60)}h {runtime % 60}m</span>}
            <span className="hidden sm:inline">{movie.genres.slice(0, 3).join("  /  ")}</span>
          </div>
          <p className="mt-5 line-clamp-3 max-w-2xl text-sm leading-7 text-foreground/85 sm:text-base">
            {movie.overview}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg" className="min-h-12 rounded-sm bg-foreground px-6 text-background hover:bg-foreground/90">
              <Link to="/movie/$id" params={{ id: movie.id }} search={{ play: true }}>
                <Play className="h-4 w-4 fill-current" /> Watch trailer
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="min-h-12 rounded-sm border-foreground/35 bg-background/20 px-6 text-foreground backdrop-blur-md hover:bg-foreground/10">
              <Link to="/movie/$id" params={{ id: movie.id }} search={{ play: undefined }}>
                <Info className="h-4 w-4" /> Explore film
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => toggleWatchlist(movie.id)}
              className="min-h-12 gap-2 rounded-sm border border-foreground/25 px-4 text-foreground hover:border-brand hover:bg-background/30 hover:text-brand"
            >
              <Plus className="h-4 w-4" /> {inWatchlist ? "In watchlist" : "Watchlist"}
            </Button>
          </div>
          <a href="#discover" className="mt-8 hidden items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground md:inline-flex">
            <ArrowDown className="h-3.5 w-3.5" /> Discover more cinema
          </a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="relative hidden aspect-[2/3] w-full overflow-hidden border border-foreground/15 shadow-[var(--shadow-card)] md:block"
        >
          <MoviePoster movie={movie} rounded="" className="transition duration-700 hover:scale-[1.03]" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-background/95 via-background/50 to-transparent p-5 pt-20">
            <p className="eyebrow-label">Lumorox selection</p>
            <p className="mt-1 font-display text-2xl text-foreground">{movie.year}</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
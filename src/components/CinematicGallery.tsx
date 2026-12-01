export function CinematicGallery({ title, images }: { title: string; images: string[] }) {
  if (images.length === 0) return null;

  return (
    <section className="container mx-auto mt-14 w-full min-w-0 px-4" aria-label={`${title} film stills`}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow-label">Frames from the film</p>
          <h2 className="mt-1 font-display text-3xl text-foreground sm:text-4xl">THE GALLERY</h2>
        </div>
        <span className="pb-1 text-xs tabular-nums text-muted-foreground">
          {String(images.length).padStart(2, "0")} STILLS
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3" role="list">
        {images.map((src, index) => (
          <figure key={src} className="group relative aspect-[4/3] min-w-0 overflow-hidden bg-secondary" role="listitem">
            <img
              src={src}
              alt={`${title} film still ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-background/90 to-transparent px-2 pb-2 pt-8 text-[10px] font-medium uppercase tracking-wide text-foreground sm:px-3 sm:pb-3 sm:text-xs">
              <span>{title}</span>
              <span className="tabular-nums text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
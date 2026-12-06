# Curated cinematic browsing

## Goal
Keep the homepage cinematic and uncluttered while preserving easy access to worldwide releases and genre browsing.

## What will change
- Remove the many country and language movie rows from the homepage so they do not dominate the viewing experience.
- Replace them with one concise, cinematic World Cinema feature that links to a dedicated browsing page.
- Add a `/world-cinema` page with clear side-by-side language and region choices. Show one selected collection at a time, with its newest titles first, rather than loading every collection together.
- Keep genre search results prominent and make the page hierarchy clear on phones and larger screens.
- Preserve existing TMDB data, movie details, watchlist, and recommendation flows.

## Technical approach
- Use the existing TanStack file-based routing, TMDB server functions, query cache, MovieCard/MovieRow patterns, semantic design tokens, and shadcn controls.
- Add page-specific SEO metadata for the new browsing page.
- Update the project roadmap and verify both desktop and phone layouts in the running preview.

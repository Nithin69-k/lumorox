# Project architecture rules

- Keep reusable cinematic presentation UI in `src/components/` and TMDB-backed serializable reads in `src/lib/*.functions.ts`, with credentials read only inside server-function handlers; this keeps the visual layer reusable and secret-backed requests within the server boundary.
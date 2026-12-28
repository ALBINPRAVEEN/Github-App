# GitHub Explorer

A responsive public GitHub profile and repository explorer, inspired by Albin's weather dashboard. No account or API key is required.

## Run locally

Serve the `site` directory with any static HTTP server (for example, `python3 -m http.server 8080 --directory site`), then visit localhost:8080.

```sh
npm test
```

## Structure
- `site/index.html` — accessible dashboard layout
- `site/styles.css` — responsive light/dark styling
- `site/github.js` — validated public GitHub API client, pagination and statistics
- `site/app.js` — search, rendering, filters, local theme preference and caching
- `tests/` — unit tests using the Node.js test runner

Public API calls are made in the visitor's browser. GitHub's unauthenticated rate limit applies; failed searches and rate limits have clear messages. Up to 1,000 public repositories are loaded, with partial results explicitly labelled. Stars, forks, and language counts are aggregated across loaded non-fork repositories. Language counts use primary repository language, not source-code byte percentages. No user data or credentials are stored on a server. Vercel publishes the static `site` directory after tests pass.

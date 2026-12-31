# GitHub Explorer

A responsive public GitHub dashboard: a light profile-card layout and a dark sidebar layout, activity pulse, contribution calendar (read from the public third-party service github-contributions-api.jogruber.de, with a push-date fallback), top repositories, repository health checks, profile comparison, saved repositories, and CSV, JSON or print export. No sign-in or tokens. Figures come only from GitHub public REST data.

## Development

```sh
npm test
python3 -m http.server 8080 --directory site
```

GitHub public REST endpoints are called by the visitor's browser and are subject to unauthenticated quotas. Public events cover roughly the last 30 days. Up to 1,000 repositories are loaded, and partial statistics are labelled. Saved repositories, recent searches and theme live in the browser. CSV export escapes formula-like cells.

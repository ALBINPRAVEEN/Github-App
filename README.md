# GitHub Explorer

A premium dark-purple (with matching light) GitHub profile and repository intelligence dashboard. Search public GitHub accounts without sign-in; explore followers and following, organizations, public gists, starred repositories, latest releases from top repositories, aggregate language bytes sampled from top repositories, topics and repository health, recent public events, and repository push-date activity. Compare profiles with visual bars, filter and save repositories, inspect language bytes, commits, releases and top contributors, copy a clone URL, export CSV or JSON, copy a profile summary, generate a share-card PNG in the browser, copy an embed link, save named views (profile + filters + theme + accent), search GitHub repositories and users, browse a trending-search approximation (new, highly-starred repositories), revisit recent profiles, check the public API limit, choose an accent color and density, and install the app (PWA) with an offline shell. Press `/` to search and `T` to toggle the theme.

## Development

```sh
npm test
python3 -m http.server 8080 --directory site
```

GitHub public REST endpoints are called by the visitor's browser; requests are subject to GitHub's unauthenticated quotas. Followers, following, organizations, gists and starred repositories load the first 100 of each; repo details, public events and aggregate language bytes are fetched on demand (bytes are sampled from the top 10 original repositories). Up to 1,000 repositories are loaded, and partial statistics are labelled. The repository pulse shows each loaded repository's most recent push date, not a GitHub contribution calendar — contributions, pinned items, achievements and private data require sign-in and are never faked; top repositories are ranked by stars and highlights are derived from public data. Trending is a search approximation, not an official GitHub trending feed. Language overview counts repositories by primary language; language-byte charts are based on source-code bytes. Counts of open issues include pull requests as provided by GitHub. Saved repositories, saved views, accent, density and theme preferences live in the browser; no tokens or secrets are requested. CSV export escapes formula-like cells.

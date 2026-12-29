# GitHub Explorer

A modern, responsive GitHub profile and repository intelligence dashboard. Search public GitHub accounts without sign-in, compare profiles, filter and save repositories, inspect language bytes, commits and releases, view recent public events, see repository push-date activity, and export the filtered view as CSV. Color-coded metrics, consistent language colors, clickable language filters, keyboard-navigable push dates, and responsive light and dark themes make the information easy to explore.

## Development

```sh
npm test
python3 -m http.server 8080 --directory site
```

GitHub public REST endpoints are called by the visitor's browser; requests are subject to GitHub's unauthenticated quotas. Repo details and public events are fetched on demand. Up to 1,000 repositories are loaded, and partial statistics are labelled. The repository pulse shows each loaded repository's most recent push date, not a GitHub contribution calendar. Language overview counts repositories by primary language; repo-specific language charts are based on source-code bytes. Counts of open issues include pull requests as provided by GitHub. Saved repositories and theme preferences live in the browser; no tokens or secrets are requested. CSV export escapes formula-like cells.

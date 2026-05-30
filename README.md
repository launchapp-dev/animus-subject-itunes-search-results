# animus-subject-itunes-search-results

Animus subject backend for iTunes Search API results.

The plugin queries Apple iTunes Search, maps catalog results into Animus subjects, and supports local filtering by status, assignee, labels, update time, explicitness, and text query.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `ITUNES_TERM` | iTunes search term. Defaults to `jack johnson`. |
| `ITUNES_COUNTRY` | iTunes country code. Defaults to `US`. |
| `ITUNES_MEDIA` | iTunes media type. Defaults to `music`. |
| `ITUNES_ENTITY` | iTunes entity type. Defaults to `song`. |
| `ITUNES_EXPLICIT` | Local explicitness filter, such as `not-explicit` or `explicit`. |
| `ITUNES_API_URL` | API base URL. Defaults to `https://itunes.apple.com`. |
| `ITUNES_LOCAL_QUERY` | Local text query applied after fetch. |
| `ITUNES_LIMIT` | Maximum results to fetch, 1-200. Defaults to `50`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-itunes-search-results
```

# 0167. Show the favicon in search results, and say what Tesel is

- Status: Accepted
- Date: 2026-11-30

## Context

Google listed tesel.eu among the first results for "Tesel", but with a blank globe where the site's icon goes, and with its description cut short. Three things kept it so:

- The icons live in `/app/icons/`, and `robots.txt` kept crawlers out of `/app/` ([ADR-0094](0094-found-by-search-engines.md)). Google shows a favicon only if it may fetch both the home page and the icon.
- Google takes a raster favicon only at a size that is a multiple of 48 pixels; ours was 64. (It takes SVG too, but the PNG is what it falls back to.)
- The search description ran to some 230 characters, and Google cuts at about 160: what was cut was what sets Tesel apart, that it keeps working without coverage.

Other businesses are called Tesel too, so the site has to tell search engines plainly what it is.

## Decision

- `robots.txt` allows `/app/icons/` and still keeps crawlers out of the rest of the app.
- The PNG favicon is 96 pixels (`favicon-96.png`, in place of `favicon-64.png`), rendered by `render-icons.js` like the other icons; every page links it.
- Each home page's search description (`<meta name="description">`) is under 160 characters and names what people search for: a free app for teams, the shared map, chat, tasks and SOS, and that it keeps working without coverage over its own network of nodes. It names no brand of node firmware. The Open Graph description, which chats and social networks show in full, keeps the longer text.
- Each home page's structured data is a graph of three: the `WebSite` (name Tesel, alternate name Tesel.eu), the `Organization` behind it with its logo (`icon-512.png`), and the `WebApplication`: free, in the browser on any system, a communication app. None of it links to the source code.
- The words on the page itself do not change: they are the owner's.

## Consequences

- Google fetches the favicon the next time it crawls the home page, and shows it in results some days or weeks later; asking Search Console to inspect the home page and request indexing speeds this up.
- Every new icon of the site must live under `/app/icons/`, or elsewhere outside the disallowed paths, for search engines to read it.
- The search descriptions must be kept short when the page's words change.

# Lazy Route

A door-to-door trip planner for public transport in the Netherlands that looks for the least effort and a backup, with a live map of trains, buses, trams, metros and ferries. It runs at https://mangolabs.nl/lazyroute/ and is not commercial.

- `public/lazyroute/` is the page: plain JavaScript modules, no build step.
- `src/live/` is a Cloudflare Worker with one Durable Object, which fetches the open transport feeds at most once a minute and gives every visitor the same small copy.
- `public/lazyroute/weights.js` holds what counts as effort in the planner, and how much.
- `npx wrangler dev` runs it on your computer, `node --test` runs the tests.

This is a copy of the code behind the site. For questions, open an issue here.

## Sources

- Trips: [Transitous](https://transitous.org/sources/). If you reuse the planner, follow [their terms](https://transitous.org/api/).
- Timetables, positions, delays and notices: [OVapi](https://ovapi.nl/) and NDOV.
- Weather in the effort score: [Open-Meteo](https://open-meteo.com/) and [MET Norway](https://api.met.no/), CC BY 4.0.
- Addresses and base map: [PDOK](https://www.pdok.nl/), Kadaster and CBS, CC BY 4.0.
- Track lines in `public/lazyroute/rail.json`: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.

## Licence

The code is under the MIT licence in `LICENSE`. Not covered by it: the data above, MapLibre GL JS (`public/lazyroute/vendor/maplibre-LICENSE.txt`) and the Gabarito typeface (`public/gabarito-OFL.txt`).

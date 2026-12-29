# Living Radar TW

[繁體中文](README.md) ｜ English

Pick a spot in Taipei or New Taipei City and see how it scores on transit, shopping, air quality, quietness, undesirable facilities and natural hazards. You can also compare two places side by side.

**Live site: https://robinhetw.github.io/living-radar-tw/** (the interface is in Traditional Chinese)

![Desktop view: a map of the area around Ximen Station on the left, the six-axis radar chart and scores on the right](docs/images/desktop.png)

<img src="docs/images/mobile.png" alt="Mobile view: Ximen Station and Banqiao Station compared side by side" width="300">

## Features

- Click the map, drag the pin, search for an address or choose a station to see the scores for that spot.
- Every score comes with the reason behind it, a list of nearby facilities, and a ranking against other neighbourhoods in the two cities.
- Compare places A and B side by side, including rents for their districts.
- Saved places stay in your own browser. Share links contain the coordinates, plus the place name when one has been found.
- Works on desktop and mobile, with no sign-up.

## How scoring works

Each axis runs from 0 to 100, and higher is better. The six scores are shown separately and never combined into one total.

| Axis | Based on |
| :--- | :--- |
| Transit | The nearest rail station, plus bus stops and YouBike (bike-share) stations within 500 m |
| Shopping | Supermarkets and convenience stores within 500 m, and the nearest traditional or night market |
| Air quality | Average PM2.5 over the last 12 months; the current AQI is shown for reference only |
| Quietness | Distance to, or number of, major roads, night markets, entertainment venues, malls and temples |
| Undesirable facilities | Distance to incinerators, landfills, funeral facilities, substations, petrol stations, transmission towers and recycling yards |
| Hazard safety | Mapped potential for flooding, soil liquefaction, landslides, debris flows and large-scale slope failure |

The full formulas are on the site under 「關於本站」 (About). All thresholds and weights live in [`src/config/scoring.ts`](src/config/scoring.ts), and the reasoning behind them is in the [scoring log](docs/dev-log/06-scoring-v2.md) (in Chinese).

### Please note

- Scores are estimates from public data. The thresholds and weights are this project's own judgement, not an official rating.
- Quietness is not based on measured noise.
- Hazard safety does not cover active faults, and a high score does not mean there is no risk.
- OpenStreetMap is maintained by volunteers, so facilities may be missing or out of date.
- Before renting, buying or making any other important decision, visit the place and check with the relevant authorities.

## Tech

React 19, TypeScript, Vite, MapLibre GL JS, Recharts and Flatbush, hosted on GitHub Pages.

- **No backend**: data is prepared ahead of time as static files, and scores are calculated in a Web Worker in the browser.
- **A size budget**: code and data together must stay under 850 KB gzipped (map tiles excluded), or the site is not deployed.
- **No guessing when data is missing**: if any source for an axis fails to load, that axis is marked as missing instead of being scored on partial data.
- **Automatic AQI updates**: GitHub Actions fetches the AQI every 4 hours. The step that can read the API key installs no third-party packages and is kept separate from deployment.
- **Privacy**: no login, cookies or trackers. Search text and selected coordinates are sent to OpenStreetMap's Nominatim service for lookups; the site's privacy tab has the details.

## Running locally

Requires Node.js 22.12 or later.

```bash
npm ci
npm run dev
```

Open http://localhost:5173/living-radar-tw/. The prepared data is already in `public/data/`, so no API key is needed. Without a local AQI file, the site says the current AQI is not available.

| Command | Purpose |
| :--- | :--- |
| `npm test` | Unit tests |
| `npm run build` | Type check and production build |
| `npm run size` | Check the size of the build |
| `npm run data` | Rebuild `public/data/` from the raw data, which is not in the repository |

## Project structure

```text
src/config/   Scoring parameters, text and data sources
src/engine/   Data loading and scoring in the Web Worker
src/map/      Map layers and pins
scripts/      Data preparation, AQI updates and scoring reports
docs/         Product spec and development logs (in Chinese)
```

## Data sources and licences

The code is released under the [MIT License](LICENSE). The data is not covered by MIT and keeps its original licences:

- **Transit**: [Transport Data eXchange (TDX), Ministry of Transportation and Communications](https://tdx.transportdata.tw/) (交通部運輸資料流通服務平臺), under the TDX data terms of use.
- **Government open data**: Ministry of the Interior; National Land Surveying and Mapping Center; Water Resources Agency; Geological Survey and Mining Management Agency; Ministry of Agriculture; Ministry of Environment; Taipei City Market Administration Office; and New Taipei City Environmental Protection Department, under the [Open Government Data License, version 1.0](https://data.gov.tw/license).
- **Facilities, roads, address search and base map data**: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- **Base map service**: [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://openmaptiles.org/), with [CARTO](https://carto.com/attributions) as a fallback.

Dataset names and versions are listed on the site's About page.

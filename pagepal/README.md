# PagePal

Browser-first voice study tutor for PDF handouts. Specs: [SRS](docs/srs.md), [SDD](docs/sdd.md).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
```

## Status

- [ ] Phase 0: feasibility spike ([results](spike/RESULTS.md) still to be filled in)
- [ ] Phase 1: foundation and PDF workspace
  - [x] Scaffold, layout, continuous-scroll PDF viewer, fingerprint, last-page restore
  - [ ] Index worker: text extraction, Map, BM25 search, cache
  - [ ] Map drawer, scanned-PDF and page-limit warnings
- [ ] Phases 2–5: see [SDD §10](docs/sdd.md#10-phased-implementation-plan)

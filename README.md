# Code Blobs

A visual companion for Cursor (or any AI IDE). Modules are grouped into clear layers so you can see how code wires together while the agent works.

## What you get

- **Layered architecture map** — Entry → UI → Logic → Data → Util…
- **Click to inspect** — role, summary, exports, imports, connected files
- **Selection wiring** — only related connections light up (blue = imports from, green = imported by)
- **Demo + Live modes** — explore a sample map, or watch a real project as files change

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Stack

- React + Vite (structured swimlane UI)
- Express + WebSocket + chokidar (scan + watch)
- Design system: Modern Dark / IBM Plex Sans + JetBrains Mono

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Web UI + scanner server |
| `npm run build` | Production client build |
| `npm start` | Scanner server only |

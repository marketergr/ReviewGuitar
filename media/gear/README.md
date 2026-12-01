# Gear Photo Overrides

Drop real product photos here named by their `youtube/gear.json` key to automatically override AI hero shots in video renders:

- `<gear-key>.png` or `<gear-key>.webp` — treated as a transparent/studio cutout (framed cleanly on a light studio pedestal inside Remotion).
- `<gear-key>.jpg` — treated as a full-bleed editorial photo.

Examples:
- `martin-d-10e.png`
- `yamaha-fg800.png`
- `taylor-gs-mini-mahogany.jpg`

Any guitar without a file here automatically falls back to `images/gear/<gear-key>.jpg` (or generates one reusable studio hero image on first use).

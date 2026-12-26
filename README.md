# Deterministic Local Graph

Deterministic Local Graph shows the active note and its direct links as a small graph in the sidebar. Unlike the core local graph, it has no physics simulation: a note looks the same every time you open it, and every node and label fits the pane.

| Deterministic Local Graph | Core local graph |
| --- | --- |
| ![Deterministic Local Graph: a note with 20 links in two even rings, links between neighbours drawn](images/deterministic-local-graph.jpg) | ![Core local graph of the same note: off-centre, with tangled links and overlapping labels](images/core-local-graph.jpg) |

The same note with 20 links, in the same sidebar pane.

## Features

- Shows the active note, every note it links to and every note that links to it, with edges between those neighbours. Links in properties count too. Optionally adds a second level: the notes linked to and from those neighbours.
- Nodes sit in fixed slots that depend only on how many links the note has and the pane's size. Two notes with three links get the same layout, and the same note always renders the same way.
- The graph fills the pane at any size. Long names wrap to two lines, break after a hyphen, underscore, slash or dot where they can, and end with an ellipsis; the full name shows in a tooltip.
- Zoom is a setting. There's no dragging, panning or wheel zoom, and notes with many links always shrink to fit the same way.
- Uses the core graph's colours, so it follows your theme and switches with light and dark mode.
- Click a node to open the note, Cmd/Ctrl-click to open it in a new tab, right-click for the usual link menu. Hovering highlights a node's links and shows the page preview (hold Cmd/Ctrl, or change it under **Page preview** settings).
- Keeps showing the last note when you move to the file explorer, settings or a new tab.

Run **Deterministic Local Graph: Open in sidebar** to open it, then drag the pane where you want it, for example below the Outline.

## Settings

- **Zoom**: size of nodes, labels and lines, from 0.5 to 2. The graph always spreads to fill the pane, so zoom never crops anything.
- **Show unresolved links**: links to notes that don't exist yet. Off by default.
- **Show attachments**: linked files that aren't notes, such as images, PDFs and canvases. Off by default.
- **Show tags**: one node for each tag on the active note, joined to neighbours with that tag. Off by default.
- **Show second-level links**: notes that link to or from the active note's links, in an outer ring. Unresolved links and attachments follow the settings above; tags come only from the active note. Off by default.

![Second-level links: the active note's four links in an inner ring, six notes linked to them in an outer ring](images/second-level-links.png)

## Layout

The graph shows up to 60 nodes besides the active note and counts the rest in a "+K more" label in the top-right corner. Neighbours are ordered by direction (mutual links, then outgoing, then incoming), then tags, attachments and unresolved links, and by name within each group. Second-level nodes come after all neighbours, ordered by how many neighbours they link with, then by kind and name, and get what's left of the 60.

Nodes that link to each other then swap slots so their link stays short and doesn't pass the centre, where it would look like two links to the active note. When a link can't avoid the centre, for example between the two neighbours of a note with only two links, it isn't drawn. The slots themselves never move, and neighbours never swap with second-level nodes.

- 1 to 8 neighbours: one ring, starting at the top. With 4 or 8, the ring turns half a step so no node sits level with the centre, next to its label.
- 9 to 30: two rings.
- 31 to 60: three rings.
- Second-level nodes: one more ring outside those, or two from 29 on.

The rings stretch into ellipses to match the pane. Each node gets a fixed label box two lines tall. When boxes would overlap, labels get narrower first, then everything shrinks in 10% steps down to half the zoom. At that floor the plugin keeps the layout even if some labels touch. With zoom 1 that happens from 57 neighbours in a 300 × 250 pane, and from 25 in a 220 × 160 pane. Panes smaller than 200 × 150 show only the centre's label.

## Install

In Obsidian, go to **Settings → Community plugins → Browse**, search for "Deterministic Local Graph", install it and turn it on.

## Development

```bash
npm install
npm run build
```

Copy `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/deterministic-local-graph/`, then enable the plugin under **Settings → Community plugins**.

`npm run dev` rebuilds on change and turns on a check that logs an error if a layout ever crops the pane. `npm test` runs the unit tests. `npm run contact-sheet` writes `contact-sheet.html`, which draws N = 0 to 24 at several pane sizes with the plugin's own layout and renderer (direct links only); pass options as in `npm run contact-sheet -- "zoom=1.5&panes=300x250,600x450&max=60"`.

## Compatibility

Requires Obsidian 1.13.1 or later. It uses no desktop-only APIs, but hasn't been tested on mobile yet.

It takes its colours from the core graph's CSS classes, which Obsidian doesn't document, so an app update could change them. Everything else uses the public API.

The plugin doesn't use the network, collect telemetry, or read files outside the vault.

## License

GPL-3.0, see [LICENSE](LICENSE).

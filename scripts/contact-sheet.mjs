// Writes contact-sheet.html: N = 0…24 at several pane sizes, drawn by the plugin's own layout and renderer.
// Options, as a query string or the first argument: zoom=1.5&panes=300x250,600x450&max=60
import esbuild from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const { outputFiles } = await esbuild.build({ entryPoints: ["scripts/contact-sheet.ts"], bundle: true, write: false, format: "iife" });
const styles = readFileSync("styles.css", "utf8");
// The Sandbox vault's dark theme, read from the app, standing in for the user's theme.
const theme = `
body { --graph-node: oklch(0.69 0 285); --graph-node-focused: rgb(166, 138, 249); --graph-node-tag: rgb(48, 209, 88);
	--graph-node-attachment: rgb(255, 214, 0); --graph-node-unresolved: oklch(0.45 0 285); --graph-line: oklch(0.34 0 285);
	--graph-text: oklch(0.9 0 285); --interactive-accent: rgb(138, 92, 245); --background-secondary: oklch(0.27 0 285);
	--text-faint: oklch(0.45 0 285); --font-interface: "SF Pro", -apple-system, system-ui, sans-serif;
	margin: 16px; background: oklch(0.235 0 285); color: var(--graph-text); font-family: var(--font-interface); }
.graph-view.color-fill { color: var(--graph-node); }
.graph-view.color-fill-focused { color: var(--graph-node-focused); }
.graph-view.color-fill-tag { color: var(--graph-node-tag); }
.graph-view.color-fill-attachment { color: var(--graph-node-attachment); }
.graph-view.color-fill-unresolved { color: var(--graph-node-unresolved); opacity: 0.5; }
.graph-view.color-line { color: var(--graph-line); }
.graph-view.color-text { color: var(--graph-text); }
.grid { display: flex; flex-wrap: wrap; gap: 12px; }
figure { margin: 0; }
figure svg { background: var(--background-secondary); border-radius: 6px; }
figcaption { font-size: 11px; opacity: 0.6; margin-top: 4px; }
h2 { font-size: 14px; font-weight: 600; margin: 24px 0 8px; }`;
writeFileSync(
	"contact-sheet.html",
	`<!doctype html><html><head><meta charset="utf-8"><title>Contact sheet</title><style>${theme}\n${styles}</style></head><body data-query="${(process.argv[2] ?? "").replace(/"/g, "")}"><script>${outputFiles[0].text}</script></body></html>`,
);
process.stdout.write("Wrote contact-sheet.html\n");

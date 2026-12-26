// Browser entry for the contact sheet: the real layout and renderer, measured with the browser's own font.
import { arrange, type Graph, type GraphNode } from "../src/graph-data";
import { computeLayout, template, type Measure } from "../src/layout";
import { drawGraph } from "../src/render";

const NAMES = [
	"Шмотки",
	"Final Home Survival Jacket — manufacturing year estimations",
	"Куртки",
	"Kosuke Tsumura",
	"Issey Miyake Pleats Please archive",
	"Зимний гардероб 2024",
	"Nylon",
	"Как стирать мембрану Gore-Tex",
	"Reading list",
	"Barbour Bedale vs Beaufort",
	"Ремонт молнии",
	"Tokyo 1994",
	"ACRONYM J1A-GT",
	"Пуховики и синтепон: сравнение утеплителей",
	"Inbox",
	"Margiela",
	"Стёганые жилеты",
	"Wax cotton",
	"Survivalism and fashion in the 90s",
	"Карго",
	"Packing list for Hokkaido trip",
	"Japan",
	"Сезонная ротация вещей",
	"Fabric weight (oz) cheatsheet",
];

const params = new URLSearchParams(document.body.dataset.query || location.search);
const zoom = Number(params.get("zoom") ?? 1);
const panes = (params.get("panes") ?? "220x160,300x250,420x320").split(",").map((p) => p.split("x").map(Number) as [number, number]);
const max = Number(params.get("max") ?? 24);

const ctx = document.createElement("canvas").getContext("2d")!;
const family = getComputedStyle(document.body).fontFamily;
const measure: Measure = (text, size) => {
	ctx.font = `${size}px ${family}`;
	return ctx.measureText(text).width;
};

function sample(n: number): Graph {
	const nodes: GraphNode[] = [{ name: "Final Home Survival Jacket — manufacturing year estimations", kind: "centre", link: "" }];
	for (let i = 0; i < n; i++) {
		const kind = n > 6 && i === n - 1 ? "unresolved" : n > 8 && i === n - 2 ? "tag" : "note";
		nodes.push({ name: kind === "tag" ? "#wardrobe" : NAMES[(i + 2) % NAMES.length]!, kind, link: "" });
	}
	const edges: [number, number][] = nodes.slice(1).map((_, i) => [0, i + 1]);
	for (let i = 1; i < n; i += 3) edges.push([i, i + 1]);
	if (n >= 4) edges.push([1, 1 + Math.floor(n / 2)]);
	return { nodes, edges, outer: 0, hidden: 0 };
}

document.title = `Contact sheet, zoom ${zoom}`;
for (const [w, h] of panes) {
	const section = document.body.appendChild(document.createElement("section"));
	section.appendChild(document.createElement("h2")).textContent = `${w} × ${h}, zoom ${zoom}`;
	const grid = section.appendChild(document.createElement("div"));
	grid.className = "grid";
	for (let n = 0; n <= max; n++) {
		const fig = grid.appendChild(document.createElement("figure"));
		const svg = fig.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
		svg.setAttribute("class", "dlg-svg");
		svg.setAttribute("width", String(w));
		svg.setAttribute("height", String(h));
		const layout = computeLayout(n, w, h, zoom);
		drawGraph(svg, arrange(sample(n), template(n)), layout, w, measure);
		fig.appendChild(document.createElement("figcaption")).textContent =
			`N=${n} · scale ${layout.scale.toFixed(2)} · label ${Math.round(layout.labelWidth)}px${layout.crowded ? " · crowded" : ""}`;
	}
}

// Draws a graph into an SVG with plain DOM calls, so the contact sheet renders exactly what the view does.
import { segmentDistance, type Graph, type GraphNode, type NodeKind } from "./graph-data";
import { PADDING, labelBox, wrapLabel, type Circle, type Layout, type Measure } from "./layout";

const NS = "http://www.w3.org/2000/svg";

// The core graph's colour classes, which themes target. Theme rules colour the element itself through `color`.
const FILL: Record<NodeKind, string> = {
	centre: "color-fill-focused",
	note: "color-fill",
	tag: "color-fill-tag",
	attachment: "color-fill-attachment",
	unresolved: "color-fill-unresolved",
};

export interface Handlers {
	open(node: GraphNode, evt: MouseEvent | KeyboardEvent): void;
	hover(node: GraphNode, evt: MouseEvent, el: SVGElement): void;
	menu(node: GraphNode, evt: MouseEvent): void;
}

type Attrs = Record<string, string | number>;

function add<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Attrs): SVGElementTagNameMap[K] {
	const el = parent.ownerDocument.createElementNS(NS, tag);
	for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
	parent.appendChild(el);
	return el;
}

const num = (n: number) => Math.round(n * 100) / 100;

const line = (p: Circle, q: Circle) => `M${num(p.x)},${num(p.y)}L${num(q.x)},${num(q.y)}`;

export function drawGraph(
	svg: SVGSVGElement,
	graph: Graph,
	layout: Layout,
	width: number,
	measure: Measure,
	handlers?: Handlers,
): void {
	svg.replaceChildren();
	svg.classList.remove("is-hovering");
	svg.setAttribute("font-size", String(num(layout.fontSize)));
	const edgeLayer = add(svg, "g", { class: "dlg-edges" });
	const nodeLayer = add(svg, "g", { class: "dlg-nodes" });
	const centre = layout.nodes[0];
	if (!centre) return;
	const clearance = centre.r + 4 * layout.scale;

	const edges = graph.edges.map(([a, b]) => {
		const p = layout.nodes[a];
		const q = layout.nodes[b];
		// Arranging already left out links that pass the centre; in small panes a few more can still touch it.
		if (!p || !q || (a !== 0 && segmentDistance(centre, p, q) < clearance)) return null;
		return add(edgeLayer, "path", { d: line(p, q), class: "dlg-edge graph-view color-line", "stroke-width": num(layout.lineWidth) });
	});

	const groups: SVGGElement[] = [];
	const circles: SVGCircleElement[] = [];
	graph.nodes.forEach((node, i) => {
		const pos = layout.nodes[i];
		if (!pos) return;
		// Tags open nothing, so they aren't links and the Tab key skips them.
		const g = add(nodeLayer, "g", { class: "dlg-node", ...(node.kind === "tag" ? {} : { role: "link", tabindex: 0 }) });
		// Obsidian's tooltips skip SVG, so use the native one for the full name. It also names the node for screen readers.
		add(g, "title", {}).textContent = node.name;
		circles.push(add(g, "circle", { cx: num(pos.x), cy: num(pos.y), r: num(pos.r), class: `graph-view ${FILL[node.kind]}` }));
		groups.push(g);
		const box = labelBox(layout, i);
		if (!box) return;
		const text = add(g, "text", { class: "dlg-label graph-view color-text", "text-anchor": "middle" });
		wrapLabel(node.name, layout.labelWidth, layout.fontSize, measure).forEach((line, k) => {
			// Baseline about one em below the line's top leaves room for descenders within the line height.
			const y = box.top + layout.fontSize + k * layout.lineHeight;
			add(text, "tspan", { x: num(pos.x), y: num(y) }).textContent = line;
		});
	});

	if (graph.hidden > 0) {
		const more = add(svg, "text", { class: "dlg-more", x: num(width - PADDING), y: num(PADDING + layout.fontSize), "text-anchor": "end" });
		more.textContent = `+${graph.hidden} more`;
	}

	if (!handlers) return;
	const highlight = (index: number, on: boolean) => {
		svg.classList.toggle("is-hovering", on);
		groups[index]?.classList.toggle("is-related", on);
		const circle = circles[index];
		const node = graph.nodes[index];
		if (circle && node) circle.setAttribute("class", `graph-view ${on ? "color-fill-highlight" : FILL[node.kind]}`);
		graph.edges.forEach(([a, b], e) => {
			if ((a !== index && b !== index) || !edges[e]) return;
			edges[e]?.classList.toggle("is-related", on);
			edges[e]?.classList.toggle("color-line", !on);
			edges[e]?.classList.toggle("color-line-highlight", on);
			groups[a === index ? b : a]?.classList.toggle("is-related", on);
		});
	};
	groups.forEach((g, i) => {
		const node = graph.nodes[i];
		if (!node) return;
		g.addEventListener("pointerenter", (evt) => {
			highlight(i, true);
			handlers.hover(node, evt, g);
		});
		g.addEventListener("pointerleave", () => highlight(i, false));
		g.addEventListener("click", (evt) => handlers.open(node, evt));
		g.addEventListener("auxclick", (evt) => {
			if (evt.button === 1) handlers.open(node, evt);
		});
		g.addEventListener("keydown", (evt) => {
			if (evt.key === "Enter") handlers.open(node, evt);
		});
		g.addEventListener("contextmenu", (evt) => {
			evt.preventDefault();
			handlers.menu(node, evt);
		});
	});
}

// Builds the depth-1 graph, and optionally the second level, from link tables. No Obsidian import, so it can be tested on plain data.

export type NodeKind = "centre" | "note" | "tag" | "attachment" | "unresolved";

export interface GraphNode {
	name: string;
	kind: NodeKind;
	/** Vault path for files, link text for unresolved links, `#tag` for tags. */
	link: string;
}

export interface Graph {
	/** The centre first, then neighbours in slot order, then second-level nodes in slot order. */
	nodes: GraphNode[];
	/** With `slots`, links between two nodes that would pass the centre are left out. */
	edges: [number, number][];
	/** How many of the last nodes are second-level. */
	outer: number;
	/** Nodes left out by the cap. */
	hidden: number;
}

export interface LinkIndex {
	/** `MetadataCache.resolvedLinks`: source path → target path → count. */
	resolved: Record<string, Record<string, number>>;
	/** `MetadataCache.unresolvedLinks`: source path → link text → count. */
	unresolved: Record<string, Record<string, number>>;
	tags(path: string): string[];
}

export interface GraphOptions {
	unresolved: boolean;
	attachments: boolean;
	tags: boolean;
	/** Also show what the neighbours link to and what links to them. */
	secondLevel: boolean;
	/** Cap on neighbours and second-level nodes together. Neighbours come first. */
	limit: number;
	/** Normalised slot positions for N neighbours and `outer` second-level nodes. When given, linked nodes move to nearby slots. */
	slots?: (n: number, outer: number) => { x: number; y: number }[];
}

// Slot order: direction groups first, then extras.
const MUTUAL = 0;
const OUTGOING = 1;
const INCOMING = 2;
const TAG = 3;
const ATTACHMENT = 4;
const UNRESOLVED = 5;

const isNote = (path: string) => path.endsWith(".md");
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const noteName = (path: string) => (isNote(path) ? fileName(path).slice(0, -3) : fileName(path));
const unresolvedId = (text: string) => `unresolved:${text}`;

function uniqueTags(tags: string[]): string[] {
	const seen = new Map<string, string>();
	for (const tag of tags) if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
	return [...seen.values()];
}

type Candidate = GraphNode & { group: number; links?: number };

/** Most links first (second level only), then group, then name. */
const byRank = ([idA, a]: [string, Candidate], [idB, b]: [string, Candidate]) =>
	(b.links ?? 0) - (a.links ?? 0) ||
	a.group - b.group ||
	a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) ||
	(idA < idB ? -1 : idA > idB ? 1 : 0);

export function buildGraph(path: string, index: LinkIndex, options: GraphOptions): Graph {
	const candidates = new Map<string, Candidate>();
	const addFile = (target: string, group: number) => {
		if (target === path) return;
		if (!isNote(target)) {
			if (options.attachments) candidates.set(target, { name: fileName(target), kind: "attachment", link: target, group: ATTACHMENT });
			return;
		}
		const known = candidates.get(target);
		if (known) known.group = MUTUAL;
		else candidates.set(target, { name: noteName(target), kind: "note", link: target, group });
	};

	for (const target in index.resolved[path]) addFile(target, OUTGOING);
	for (const source in index.resolved) if (index.resolved[source]?.[path]) addFile(source, INCOMING);
	if (options.tags) {
		for (const tag of uniqueTags(index.tags(path))) candidates.set(tag.toLowerCase(), { name: tag, kind: "tag", link: tag, group: TAG });
	}
	if (options.unresolved) {
		for (const text in index.unresolved[path]) candidates.set(unresolvedId(text), { name: text, kind: "unresolved", link: text, group: UNRESOLVED });
	}

	const sorted = [...candidates.entries()].sort(byRank);
	const first = sorted.slice(0, options.limit);
	const second = options.secondLevel ? secondLevel(path, index, options, first) : [];
	const outer = second.slice(0, options.limit - first.length);
	const shown = [...first, ...outer];
	const nodes: GraphNode[] = [
		{ name: noteName(path), kind: "centre", link: path },
		...shown.map(([, { name, kind, link }]) => ({ name, kind, link })),
	];
	const slot = new Map(shown.map(([id], i) => [id, i + 1]));

	const edges: [number, number][] = first.map((_, i) => [0, i + 1]);
	const seen = new Set<string>();
	const connect = (a: number, b: number | undefined) => {
		if (b === undefined || b === a) return;
		const key = a < b ? `${a},${b}` : `${b},${a}`;
		if (seen.has(key)) return;
		seen.add(key);
		edges.push(a < b ? [a, b] : [b, a]);
	};
	shown.forEach(([id, node], i) => {
		if (node.kind !== "note" && node.kind !== "attachment") return;
		for (const target in index.resolved[id]) connect(i + 1, slot.get(target));
		if (options.unresolved) for (const text in index.unresolved[id]) connect(i + 1, slot.get(unresolvedId(text)));
		if (options.tags && node.kind === "note") for (const tag of index.tags(id)) connect(i + 1, slot.get(tag.toLowerCase()));
	});

	const graph = { nodes, edges, outer: outer.length, hidden: sorted.length - first.length + second.length - outer.length };
	return options.slots ? arrange(graph, options.slots(first.length, outer.length)) : graph;
}

/** Files linked to or from the shown neighbours, and their unresolved links, ranked by how many neighbours they touch. */
function secondLevel(path: string, index: LinkIndex, options: GraphOptions, first: [string, Candidate][]): [string, Candidate][] {
	const taken = new Set([path, ...first.map(([id]) => id)]);
	const files = new Set(first.filter(([, node]) => node.kind === "note" || node.kind === "attachment").map(([id]) => id));
	const found = new Map<string, Candidate>();
	const reach = (id: string, make: () => Candidate) => {
		if (taken.has(id)) return;
		const known = found.get(id);
		if (known) known.links = (known.links ?? 0) + 1;
		else found.set(id, { ...make(), links: 1 });
	};
	const addFile = (target: string) => {
		if (isNote(target)) reach(target, () => ({ name: noteName(target), kind: "note", link: target, group: OUTGOING }));
		else if (options.attachments) reach(target, () => ({ name: fileName(target), kind: "attachment", link: target, group: ATTACHMENT }));
	};
	for (const id of files) {
		for (const target in index.resolved[id]) addFile(target);
		if (options.unresolved) {
			for (const text in index.unresolved[id]) reach(unresolvedId(text), () => ({ name: text, kind: "unresolved", link: text, group: UNRESOLVED }));
		}
	}
	for (const source in index.resolved) for (const target in index.resolved[source]) if (files.has(target)) addFile(source);
	return [...found.entries()].sort(byRank);
}

type Point = { x: number; y: number };

/** Distance from `c` to the segment from `p` to `q`. */
export function segmentDistance(c: Point, p: Point, q: Point): number {
	const dx = q.x - p.x;
	const dy = q.y - p.y;
	const t = Math.min(1, Math.max(0, ((c.x - p.x) * dx + (c.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x + t * dx - c.x, p.y + t * dy - c.y);
}

// A link passing this close to the centre, in slot units, looks like two links to the centre. It costs more than
// the longest link, so avoiding one beats any shortening. Links that still pass the centre are left out. Some
// can't be avoided, such as a note that links to all three others in a ring of four: whoever sits opposite it.
const NEAR_CENTRE = 0.15;
const THROUGH_CENTRE = 4;
const nearCentre = (p: Point, q: Point) => segmentDistance({ x: 0, y: 0 }, p, q) < NEAR_CENTRE;

/**
 * Swap nodes between slots while that keeps links among them away from the centre and short, then leave out the
 * links that still pass it. Slots never move, only who sits where, and neighbours and second-level nodes each keep
 * to their own rings. Starting from slot order keeps unlinked nodes in place.
 */
export function arrange(graph: Graph, slots: Point[]): Graph {
	const n = graph.nodes.length - 1;
	const inner = n - graph.outer;
	const links: number[][] = Array.from({ length: n }, () => []);
	for (const [a, b] of graph.edges) {
		if (a === 0) continue;
		links[a - 1]?.push(b - 1);
		links[b - 1]?.push(a - 1);
	}
	if (links.every((l) => l.length === 0)) return graph;

	/** `slot[i]` is where neighbour `i` sits. */
	const slot = links.map((_, i) => i);
	const pair = slots.map((p) => slots.map((q) => Math.hypot(q.x - p.x, q.y - p.y) + (nearCentre(p, q) ? THROUGH_CENTRE : 0)));
	const cost = (i: number) => links[i]!.reduce((sum, j) => sum + pair[slot[i]!]![slot[j]!]!, 0);
	const swap = (i: number, j: number) => ([slot[i], slot[j]] = [slot[j]!, slot[i]!]);
	// Each kept swap strictly lowers the total, so this ends. Swaps reach the fewest crossings on 99% of random
	// graphs of up to 8 neighbours; adding three-way rotations got 99.9% but cost up to 5× more on dense graphs.
	for (let improved = true; improved; ) {
		improved = false;
		for (let i = 0; i < n; i++) {
			for (let j = i + 1; j < n; j++) {
				if ((links[i]!.length === 0 && links[j]!.length === 0) || (i < inner) !== (j < inner)) continue;
				const before = cost(i) + cost(j);
				swap(i, j);
				if (cost(i) + cost(j) < before - 1e-9) improved = true;
				else swap(i, j);
			}
		}
	}

	const order: number[] = [];
	slot.forEach((s, i) => (order[s] = i));
	const moved = (index: number) => (index === 0 ? 0 : slot[index - 1]! + 1);
	return {
		nodes: [graph.nodes[0]!, ...order.map((i) => graph.nodes[i + 1]!)],
		edges: graph.edges
			.filter(([a, b]) => a === 0 || !nearCentre(slots[slot[a - 1]!]!, slots[slot[b - 1]!]!))
			.map(([a, b]): [number, number] => {
				const [x, y] = [moved(a), moved(b)];
				return x < y ? [x, y] : [y, x];
			}),
		outer: graph.outer,
		hidden: graph.hidden,
	};
}

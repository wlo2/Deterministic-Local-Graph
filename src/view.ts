import { ItemView, Keymap, Menu, debounce, getAllTags, type HoverPopover, type TFile, type WorkspaceLeaf } from "obsidian";
import { buildGraph, type Graph, type GraphNode, type LinkIndex } from "./graph-data";
import { MAX_NEIGHBOURS, computeLayout, cropped, template, type Measure } from "./layout";
import type DeterministicLocalGraphPlugin from "./main";
import { drawGraph } from "./render";

export const VIEW_TYPE = "deterministic-local-graph";

declare const DEV: boolean;

export class LocalGraphView extends ItemView {
	hoverPopover: HoverPopover | null = null;
	private plugin: DeterministicLocalGraphPlugin;
	/** Not `file`: Obsidian reads that on views to find the active note. */
	private centre: TFile | null = null;
	private graph: Graph | null = null;
	private signature = "";
	private svg: SVGSVGElement;
	private frame = 0;
	private context: CanvasRenderingContext2D | null = null;
	private font = "";

	constructor(leaf: WorkspaceLeaf, plugin: DeterministicLocalGraphPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.contentEl.addClass("deterministic-local-graph", "is-empty");
		this.svg = this.contentEl.createSvg("svg", { cls: "dlg-svg" });
		this.contentEl.createDiv({ cls: "dlg-empty", text: "Open a note to see its links." });
	}

	getViewType() {
		return VIEW_TYPE;
	}

	getDisplayText() {
		return "Deterministic local graph";
	}

	getIcon() {
		return "waypoints";
	}

	async onOpen() {
		const { workspace, metadataCache, vault } = this.app;
		// Views with no file (this pane, settings, the file explorer, a new tab) leave the last file in place,
		// until no tab in the main area shows a file at all.
		this.registerEvent(workspace.on("file-open", (file) => file && this.follow(file)));
		this.registerEvent(
			workspace.on("layout-change", () => {
				if (!this.anyFileOpen()) this.follow(null);
			}),
		);
		this.registerEvent(
			workspace.on("active-leaf-change", () => {
				const file = workspace.getActiveFile();
				if (file) this.follow(file);
			}),
		);
		const changed = debounce(() => this.refresh(), 250, true);
		this.registerEvent(metadataCache.on("resolved", changed));
		this.registerEvent(vault.on("create", changed));
		this.registerEvent(vault.on("rename", changed));
		this.registerEvent(
			vault.on("delete", (file) => {
				if (file === this.centre) this.centre = null;
				changed();
			}),
		);
		this.registerEvent(workspace.on("css-change", () => this.draw()));
		// A theme's web font may arrive after the first draw, which measured labels with a fallback font.
		const fonts = this.contentEl.doc.fonts;
		const redraw = () => this.draw();
		fonts.addEventListener("loadingdone", redraw);
		this.register(() => fonts.removeEventListener("loadingdone", redraw));

		const observer = new ResizeObserver(() => {
			const win = this.contentEl.win;
			win.cancelAnimationFrame(this.frame);
			this.frame = win.requestAnimationFrame(() => this.draw());
		});
		// Not the SVG: for SVG elements the observer tracks their content, not their box.
		observer.observe(this.contentEl);
		this.register(() => {
			observer.disconnect();
			this.contentEl.win.cancelAnimationFrame(this.frame);
		});

		this.centre = workspace.getActiveFile();
		this.refresh(true);
	}

	private follow(file: TFile | null) {
		if (file === this.centre) return;
		this.centre = file;
		this.refresh();
	}

	/** Background tabs may not be loaded yet, so ask their saved state rather than their view. */
	private anyFileOpen(): boolean {
		let open = false;
		this.app.workspace.iterateRootLeaves((leaf) => {
			// A truthy return would stop the iteration.
			if (leaf.getViewState().state?.file) open = true;
		});
		return open;
	}

	/** Rebuild the graph from the metadata cache, and redraw if it changed or `force` is set. */
	refresh(force = false) {
		const { showUnresolved, showAttachments, showTags, showSecondLevel } = this.plugin.settings;
		this.graph = this.centre
			? buildGraph(this.centre.path, this.linkIndex(), {
					unresolved: showUnresolved,
					attachments: showAttachments,
					tags: showTags,
					secondLevel: showSecondLevel,
					limit: MAX_NEIGHBOURS,
					slots: template,
				})
			: null;
		const signature = JSON.stringify(this.graph);
		if (!force && signature === this.signature) return;
		this.signature = signature;
		this.draw();
	}

	private linkIndex(): LinkIndex {
		const { metadataCache, vault } = this.app;
		return {
			resolved: metadataCache.resolvedLinks,
			unresolved: metadataCache.unresolvedLinks,
			tags: (path) => {
				const file = vault.getFileByPath(path);
				const cache = file && metadataCache.getFileCache(file);
				return (cache && getAllTags(cache)) ?? [];
			},
		};
	}

	private draw() {
		this.contentEl.toggleClass("is-empty", !this.graph);
		// The SVG's own box, since themes may pad the view. A collapsed sidebar has no size; the observer fires again when it opens.
		// Not getBoundingClientRect: it includes the zoom animation of an opening pane, which no resize event follows.
		const { clientWidth: width, clientHeight: height } = this.svg;
		if (!this.graph || width === 0 || height === 0) return;
		this.font = getComputedStyle(this.svg).fontFamily;
		const { nodes, outer } = this.graph;
		const layout = computeLayout(nodes.length - 1 - outer, width, height, this.plugin.settings.zoom, outer);
		if (DEV && cropped(layout, width, height)) console.error("Deterministic Local Graph: layout crops the pane", { width, height, layout });
		drawGraph(this.svg, this.graph, layout, width, this.measure, {
			open: (node, evt) => this.openNode(node, evt),
			hover: (node, evt, el) => this.hoverNode(node, evt, el),
			menu: (node, evt) => this.showMenu(node, evt),
		});
	}

	private measure: Measure = (text, fontSize) => {
		this.context ??= this.contentEl.doc.createElement("canvas").getContext("2d");
		if (!this.context) return text.length * fontSize * 0.6;
		this.context.font = `${fontSize}px ${this.font}`;
		return this.context.measureText(text).width;
	};

	// Not `open`: View uses that name to attach itself.
	private openNode(node: GraphNode, evt: MouseEvent | KeyboardEvent) {
		if (node.kind === "tag") return;
		// The view isn't navigable, so even a plain click opens in the main area rather than replacing this pane.
		void this.app.workspace.openLinkText(node.link, this.centre?.path ?? "", Keymap.isModEvent(evt));
	}

	private hoverNode(node: GraphNode, event: MouseEvent, targetEl: SVGElement) {
		if (node.kind === "tag") return;
		this.app.workspace.trigger("hover-link", {
			event,
			source: VIEW_TYPE,
			hoverParent: this,
			targetEl,
			linktext: node.link,
			sourcePath: this.centre?.path ?? "",
		});
	}

	private showMenu(node: GraphNode, evt: MouseEvent) {
		if (node.kind === "tag") return;
		const menu = new Menu();
		if (this.app.workspace.handleLinkContextMenu(menu, node.link, this.centre?.path ?? "")) menu.showAtMouseEvent(evt);
	}
}

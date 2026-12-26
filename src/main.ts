import { Plugin } from "obsidian";
import { DeterministicLocalGraphSettingTab, DeterministicLocalGraphSettings, DEFAULT_SETTINGS, cleanSettings } from "./settings";
import { LocalGraphView, VIEW_TYPE } from "./view";

export default class DeterministicLocalGraphPlugin extends Plugin {
	settings: DeterministicLocalGraphSettings = DEFAULT_SETTINGS;

	async onload() {
		this.settings = cleanSettings(await this.loadData());
		this.registerView(VIEW_TYPE, (leaf) => new LocalGraphView(leaf, this));
		this.registerHoverLinkSource(VIEW_TYPE, { display: "Deterministic Local Graph", defaultMod: true });
		this.addCommand({
			id: "open",
			name: "Open in sidebar",
			callback: async () => {
				await this.app.workspace.ensureSideLeaf(VIEW_TYPE, "right", { active: true });
			},
		});
		this.addSettingTab(new DeterministicLocalGraphSettingTab(this.app, this));
	}

	refreshViews() {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			// Deferred leaves aren't loaded yet; they read the settings when they open.
			if (leaf.view instanceof LocalGraphView) leaf.view.refresh(true);
		}
	}
}

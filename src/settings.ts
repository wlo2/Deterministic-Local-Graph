import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import type DeterministicLocalGraphPlugin from "./main";

export interface DeterministicLocalGraphSettings {
	zoom: number;
	showUnresolved: boolean;
	showAttachments: boolean;
	showTags: boolean;
	showSecondLevel: boolean;
}

export const DEFAULT_SETTINGS: DeterministicLocalGraphSettings = {
	zoom: 1,
	showUnresolved: false,
	showAttachments: false,
	showTags: false,
	showSecondLevel: false,
};

/** Saved data can be from an older version or edited by hand, so check every field. */
export function cleanSettings(data: unknown): DeterministicLocalGraphSettings {
	const saved: Partial<Record<keyof DeterministicLocalGraphSettings, unknown>> = typeof data === "object" && data !== null ? data : {};
	const zoom = Number(saved.zoom);
	return {
		zoom: Number.isFinite(zoom) ? Math.min(2, Math.max(0.5, zoom)) : DEFAULT_SETTINGS.zoom,
		showUnresolved: saved.showUnresolved === true,
		showAttachments: saved.showAttachments === true,
		showTags: saved.showTags === true,
		showSecondLevel: saved.showSecondLevel === true,
	};
}

export class DeterministicLocalGraphSettingTab extends PluginSettingTab {
	private plugin: DeterministicLocalGraphPlugin;

	constructor(app: App, plugin: DeterministicLocalGraphPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Zoom",
				desc: "Size of nodes, labels and lines. The graph always fills the pane; crowded graphs shrink further.",
				control: {
					type: "slider",
					key: "zoom",
					min: 0.5,
					max: 2,
					step: 0.05,
					displayFormat: (value) => `${value.toFixed(2)}×`,
				},
			},
			{
				name: "Show unresolved links",
				desc: "Links to notes that don't exist yet.",
				control: { type: "toggle", key: "showUnresolved" },
			},
			{
				name: "Show attachments",
				desc: "Linked files that aren't notes, such as images and PDFs.",
				control: { type: "toggle", key: "showAttachments" },
			},
			{
				name: "Show tags",
				desc: "One node for each tag on the active note.",
				control: { type: "toggle", key: "showTags" },
			},
			{
				name: "Show second-level links",
				desc: "Notes that link to or from the active note's links, in an outer ring.",
				aliases: ["depth"],
				control: { type: "toggle", key: "showSecondLevel" },
			},
		];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		await super.setControlValue(key, value);
		this.plugin.refreshViews();
	}
}

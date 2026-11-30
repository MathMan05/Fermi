// Async in order to account for maybe some day Spacebar supporting account data...
export const enum AnimateTristateValue {
	Always = "always",
	OnlyOnHover = "hover",
	Never = "never",
}
export const AnimateTristateValues = [
	AnimateTristateValue.Always,
	AnimateTristateValue.OnlyOnHover,
	AnimateTristateValue.Never,
];

export const enum ThemeOption {
	Dark = "Dark",
	White = "WHITE",
	Light = "Light",
	DarkAccent = "Dark-Accent",
	NightSky = "NightSky",
	NightSkyAccent = "NightSky-Accent",
}
export const ThemeOptionValues = [
	ThemeOption.Dark,
	ThemeOption.White,
	ThemeOption.Light,
	ThemeOption.DarkAccent,
	ThemeOption.NightSky,
	ThemeOption.NightSkyAccent,
];
export const enum ClockFormatOverride {
	automatic = "automatic",
	show12Hour = "12hour",
	show24Hour = "24hour",
}
export const ClockFormatOverrideValues = [
	ClockFormatOverride.automatic,
	ClockFormatOverride.show12Hour,
	ClockFormatOverride.show24Hour,
];
export const enum StripTracking {
	all = 0,
	known = 1,
	none = 2,
}
export class UserPreferences {
	showBlogUpdates?: boolean;
	locale: string = navigator.language || "en";

	// render settings
	animateIcons: AnimateTristateValue = AnimateTristateValue.OnlyOnHover;
	animateGifs: AnimateTristateValue = AnimateTristateValue.OnlyOnHover;
	animateEmoji: AnimateTristateValue = AnimateTristateValue.Always;
	animateSticker: AnimateTristateValue = AnimateTristateValue.Always;
	renderJoinAvatars: boolean = true;
	theme: ThemeOption = ThemeOption.Dark;
	accentColor: string = "#5865F2";
	emojiFont?: string;
	checkMemberList = false;
	gifProvidor?: string;
	showToday = true;
	clockFormatOverride: ClockFormatOverride = ClockFormatOverride.automatic;
	tracking: StripTracking = StripTracking.all;
	advancedInfo = false;
	clientInfo = false;

	constructor(init?: Partial<UserPreferences>) {
		Object.assign(this, init);
	}
}

export function getPreferences(): UserPreferences {
	return new UserPreferences(JSON.parse(localStorage.getItem("userPreferences") || "{}"));
}

export async function setPreferences(prefs: UserPreferences): Promise<void> {
	localStorage.setItem("userPreferences", JSON.stringify(prefs));
}

//region Migration from untyped storage
async function migrateOldPreferences(): Promise<void> {
	const prefs = await getPreferences();
	const oldBlogUpdates = localStorage.getItem("blogUpdates");
	let mod = false;

	if (oldBlogUpdates !== null) {
		prefs.showBlogUpdates = oldBlogUpdates === "Yes";
		localStorage.removeItem("blogUpdates");
		mod = true;
	}

	const oldAnimateGifs = localStorage.getItem("gifSetting");
	if (oldAnimateGifs !== null) {
		prefs.animateGifs = oldAnimateGifs as AnimateTristateValue;
		localStorage.removeItem("gifSetting");
		mod = true;
	}

	const oldAnimateIcons = localStorage.getItem("iconSetting");
	if (oldAnimateIcons !== null) {
		prefs.animateIcons = oldAnimateIcons as AnimateTristateValue;
		localStorage.removeItem("iconSetting");
		mod = true;
	}

	const oldTheme = localStorage.getItem("theme");
	if (oldTheme !== null) {
		prefs.theme = oldTheme as ThemeOption;
		localStorage.removeItem("theme");
		mod = true;
	}

	const oldLocale = localStorage.getItem("locale");
	if (oldLocale !== null) {
		prefs.locale = oldLocale;
		localStorage.removeItem("locale");
		mod = true;
	}

	const oldEmojiFont = localStorage.getItem("emoji-font");
	if (oldEmojiFont !== null) {
		prefs.emojiFont = oldEmojiFont;
		localStorage.removeItem("emoji-font");
		mod = true;
	}

	if (mod) {
		// TODO: proper saving and versioning and crap...
		localStorage.setItem("userPreferences", JSON.stringify(prefs));
	}
}

await migrateOldPreferences();
//endregion

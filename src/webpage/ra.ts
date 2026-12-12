import {I18n} from "./i18n";
import {Dialog} from "./settings";
import {useCode} from "./utils/ra";
import {AccountSwitcher} from "./utils/switcher";
import {getUsersHighEffort} from "./utils/utils";

ra: if (window.location.pathname.startsWith("/ra")) {
	await I18n.done;
	const params = new URLSearchParams(window.location.search);
	const hash = window.location.pathname
		.split("/")
		.filter((_) => _)
		.at(-1);
	if (!hash) throw new Error("hash is required?");
	//TODO replace me
	const well = params.get("instance") || "http://localhost:3001";
	const {joinable, urls} = await getUsersHighEffort(well);
	const allowed = new Set(joinable.map((_) => _.uid));
	const a = new AccountSwitcher((_) => allowed.has(_.uid), {
		canCreate: false,
		canLogOut: false,
		canHide: false,
	});
	if (!a.hasValid()) {
		const d = new Dialog("");
		d.options.addText(I18n.noValid());
		d.show();
		break ra;
	}
	const s = await a.show();
	console.log(s);
	await useCode(hash, urls.api, {
		"Content-type": "application/json; charset=UTF-8",
		Authorization: s.token,
	});
	window.close();
}

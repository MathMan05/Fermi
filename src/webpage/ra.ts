import {useCode} from "./utils/ra";
import {AccountSwitcher} from "./utils/switcher";
import {getUsersHighEffort} from "./utils/utils";

if (window.location.pathname.startsWith("/ra")) {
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
	const s = await a.show();
	console.log(s);
	await useCode(hash, urls.api, {
		"Content-type": "application/json; charset=UTF-8",
		Authorization: s.token,
	});
	window.close();
}

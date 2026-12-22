import {I18n} from "../i18n";
import {makeQR} from "../qr";
import {Dialog} from "../settings";
import {decode64} from "./base64";
import {CDNParams} from "./cdnParams";
import {instanceString} from "./utils";

export async function useCode(fingerprint: string, api: string, headers: Record<string, string>) {
	if (URL.canParse(fingerprint)) {
		fingerprint = new URL(fingerprint).pathname.split("/").at(-1)!;
	}
	const j = (await (
		await fetch(api + "/users/@me/remote-auth", {
			headers,
			method: "POST",
			body: JSON.stringify({fingerprint}),
		})
	).json()) as {
		handshake_token: string;
	};
	const {promise, resolve} = Promise.withResolvers<void>();
	if (!j.handshake_token) {
		const d = new Dialog(I18n.ra.bad(), {ltr: true});
		d.options.addButtonInput("", I18n.ok(), () => {
			d.hide();
		});
		d.show();
		return;
	}
	const d = new Dialog(I18n.ra.confirm());
	d.onhide = resolve;
	d.options.addText(I18n.raWarn());
	const opt = d.options.addOptions("", {ltr: true});
	opt.addButtonInput("", I18n.yes(), async () => {
		await fetch(api + "/users/@me/remote-auth/finish", {
			headers,
			method: "POST",
			body: JSON.stringify(j),
		});
		d.hide();
	});
	opt.addButtonInput("", I18n.no(), async () => {
		await fetch(api + "/users/@me/remote-auth/cancel", {
			headers,
			method: "POST",
			body: JSON.stringify(j),
		});
		d.hide();
	});
	d.show();
	return promise;
}
async function inview() {
	if (("hidden" in document) as boolean) {
		while (document.hidden) await new Promise((res) => setTimeout(res, 1000));
	} else {
		while (!document.hasFocus()) await new Promise((res) => setTimeout(res, 1000));
	}
}
export function makeCode() {
	const div = document.createElement("div");
	div.classList.add("raarea");
	let ws: WebSocket | undefined = undefined;
	const obj = {
		div,
		setInfo: async (api: string, gateway: string, cdn: string, wellknown: string) => {
			const {promise, resolve} = Promise.withResolvers<string>();
			const url = gateway + "/ra";
			if (ws && ws.url === url) return promise;
			const kp = crypto.subtle.generateKey(
				{
					name: "RSA-OAEP",
					modulusLength: 2048,
					hash: "SHA-256",
					publicExponent: new Uint8Array([1, 0, 1]),
				},
				false,
				["encrypt", "decrypt"],
			) as Promise<CryptoKeyPair>;
			const old = ws;

			const t = (ws = new WebSocket(url));
			if (old) {
				old.close();
			}
			ws.onclose = async (e) => {
				if (t === ws) {
					if (e.reason === "not the right WS, sorry") {
						div.append(I18n.noRA());
						return;
					}
					div.innerHTML = "";
					await inview();
					ws = undefined;
					obj.setInfo(api, gateway, cdn, wellknown);
				}
			};
			ws.onmessage = async (m) => {
				const obj = JSON.parse(m.data);
				handleMessage(obj, ws!, await kp, div, cdn, api, wellknown, resolve);
			};
			return promise;
		},
	};
	return obj;
}
async function makeQRcode(url: string): Promise<HTMLElement> {
	const div = document.createElement("div");
	div.classList.add("qrcodearea");
	const qr = (await makeQR(url))!;
	const p = document.createElement("p");
	p.textContent = I18n.qrcodetext();
	const a = document.createElement("a");
	a.textContent = I18n.orUseLink();
	a.href = url;
	a.target = "_blank";
	div.append(qr, p, a);

	return div;
}
async function handleMessage(
	obj: any,
	ws: WebSocket,
	kp: CryptoKeyPair,
	div: HTMLDivElement,
	cdn: string,
	api: string,
	wellknown: string,
	callback: (str: string) => void,
) {
	switch (obj.op) {
		case "hello": {
			const t = setInterval(() => {
				if (ws.readyState !== 1) {
					clearTimeout(t);
					return;
				}
				ws.send('{"op": "heartbeat"}');
			}, obj.heartbeat_interval);

			const b = await crypto.subtle.exportKey("spki", kp.publicKey);
			const key = new Uint8Array(b).toBase64();
			ws.send(
				JSON.stringify({
					encoded_public_key: key,
					op: "init",
				}),
			);
			break;
		}
		case "nonce_proof": {
			try {
				let b = new Uint8Array(decode64(obj.encrypted_nonce));
				let back = b.length;
				while (!b[back]) back--;
				b = new Uint8Array(b.buffer, 0, back + 1);

				const de = new Uint8Array(await crypto.subtle.decrypt("RSA-OAEP", kp.privateKey, b));
				ws.send(
					JSON.stringify({
						nonce: de.toBase64(),
						op: "nonce_proof",
					}),
				);
			} catch (e) {
				console.error(e);
			}
			break;
		}
		case "pending_remote_init": {
			const b = await crypto.subtle.exportKey("spki", kp.publicKey);
			const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", b))
				.toBase64({alphabet: "base64url"})
				.replaceAll("=", "");
			if (hash !== obj.fingerprint) break;
			const url = new URL("/ra/" + hash, window.location.href);
			url.searchParams.set("instance", instanceString(wellknown));
			const elm = await makeQRcode(url.toString());
			div.innerHTML = "";
			div.append(elm);
			break;
		}
		case "pending_ticket": {
			let b = new Uint8Array(decode64(obj.encrypted_user_payload));
			let back = b.length;
			while (!b[back]) back--;
			b = new Uint8Array(b.buffer, 0, back + 1);

			const de = await crypto.subtle.decrypt("RSA-OAEP", kp.privateKey, b);
			const payload = new TextDecoder().decode(de);
			const [id, discriminator, avatar, username] = payload.split(":");
			const int = Number((BigInt(id) >> 22n) % 6n);
			const av =
				avatar === "0"
					? `${cdn}/embed/avatars/${int}.png`
					: `${cdn}/avatars/${id}/${avatar}.png` + new CDNParams({expectedSize: 96});
			div.innerHTML = "";
			const img = document.createElement("img");
			img.src = av;
			img.classList.add("pfp", "rapfp");
			const p = document.createElement("p");
			p.textContent = `${username}#${discriminator.padStart(4, "0")}`;
			div.append(img, p);
			break;
		}
		case "pending_login": {
			const ticket = obj.ticket as string;
			const j = (await (
				await fetch(`${api}/users/@me/remote-auth/login`, {
					method: "POST",
					body: JSON.stringify({ticket}),
					headers: {"Content-type": "application/json; charset=UTF-8"},
				})
			).json()) as {encrypted_token: string};
			let b = new Uint8Array(decode64(j.encrypted_token));
			let back = b.length;
			while (!b[back]) back--;
			b = new Uint8Array(b.buffer, 0, back + 1);

			const de = new Uint8Array(await crypto.subtle.decrypt("RSA-OAEP", kp.privateKey, b));
			const payload = new TextDecoder().decode(de);
			callback(payload);
			break;
		}
		case 10:
			ws.close(4999, "not the right WS, sorry");
			break;
	}
}

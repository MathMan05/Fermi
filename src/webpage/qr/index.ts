const rsTable = [
	[],
	[[26, 16]],
	[[44, 28]],
	[[70, 44]],
	[
		[50, 32],
		[50, 32],
	],
	[
		[67, 43],
		[67, 43],
	],
	[
		[43, 27],
		[43, 27],
		[43, 27],
		[43, 27],
	],
	[
		[49, 31],
		[49, 31],
		[49, 31],
		[49, 31],
	],
	[
		[60, 38],
		[60, 38],
		[61, 39],
		[61, 39],
	],
	[
		[58, 36],
		[58, 36],
		[58, 36],
		[59, 37],
		[59, 37],
	],
	[
		[69, 43],
		[69, 43],
		[69, 43],
		[69, 43],
		[70, 44],
	],
] as const;
const alignTable = [
	[],
	[],
	[6, 18],
	[6, 22],
	[6, 26],
	[6, 30],
	[6, 34],
	[6, 22, 38],
	[6, 24, 42],
	[6, 26, 46],
	[6, 28, 50],
] as const;
const expTable = new Array(512).fill(0);
const logTable = new Array(256).fill(0);

let x = 1;
for (let i = 0; i < 255; i++) {
	expTable[i] = x;
	logTable[x] = i;
	x <<= 1;
	if (x & 0x100) x ^= 0x11d;
}
for (let j = 255; j < 512; j++) expTable[j] = expTable[j - 255];
function gmul(a: number, b: number) {
	return a && b ? expTable[logTable[a] + logTable[b]] : 0;
}
function genPoly(n: number) {
	let p = [1];
	for (let i = 0; i < n; i++) {
		let q = new Array(p.length + 1).fill(0);
		for (let j = 0; j < p.length; j++) {
			q[j] ^= p[j];
			q[j + 1] ^= gmul(p[j], expTable[i]);
		}
		p = q;
	}
	return p;
}
function rsEcc(data: number[], n: number) {
	const poly = genPoly(n);
	const msg = data.concat(new Array(n).fill(0));
	for (let i = 0; i < data.length; i++) {
		let c = msg[i];
		if (c) for (let j = 0; j < poly.length; j++) msg[i + j] ^= gmul(poly[j], c);
	}
	return msg.slice(data.length);
}
function utf8(s: string) {
	let out: number[] = [];
	let enc = encodeURIComponent(s);
	for (let i = 0; i < enc.length; i++) {
		if (enc[i] === "%") {
			out.push(parseInt(enc.substr(i + 1, 2), 16));
			i += 2;
		} else out.push(enc.charCodeAt(i));
	}
	return out;
}
function bch(val: number, poly: number, plen: number, total: number) {
	let d = val << (total - plen);
	function highestBit(x: number) {
		let n = 0;
		while (x) {
			n++;
			x >>= 1;
		}
		return n;
	}
	let g = poly;
	let gl = highestBit(g);
	while (highestBit(d) >= gl) d ^= g << (highestBit(d) - gl);
	return (val << (total - plen)) | d;
}
export async function makeQR(text: string) {
	const bytes = utf8(text);
	let version = 0;
	let blocks: readonly (readonly number[])[] = [];
	let dataCW = 0;
	for (let t = 1; t <= 10; t++) {
		blocks = rsTable[t];
		dataCW = 0;
		for (let b = 0; b < blocks.length; b++) dataCW += blocks[b][1];
		let lenBits = t < 10 ? 8 : 16;
		if (4 + lenBits + 8 * bytes.length <= dataCW * 8) {
			version = t;
			break;
		}
	}
	if (!version) return null;
	const bits: number[] = [];
	const push = (val: number, len: number) => {
		for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
	};
	push(4, 4);
	push(bytes.length, version < 10 ? 8 : 16);
	bytes.forEach((byte) => {
		push(byte, 8);
	});
	let cap = dataCW * 8;
	push(0, Math.min(4, cap - bits.length));
	while (bits.length % 8) bits.push(0);

	let flip = false;
	while (bits.length < cap) {
		push(flip ? 0x11 : 0xec, 8);
		flip = !flip;
	}

	const cw: number[] = [];
	for (let i = 0; i < bits.length; i += 8) {
		let x = 0;
		for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j];
		cw.push(x);
	}

	const dBlocks: number[][] = [];
	const eBlocks: number[][] = [];
	let off = 0;
	blocks.forEach((bl) => {
		let d = cw.slice(off, off + bl[1]);
		off += bl[1];
		dBlocks.push(d);
		eBlocks.push(rsEcc(d, bl[0] - bl[1]));
	});
	let seq: number[] = [];
	let maxd = Math.max(
		...dBlocks.map((d) => {
			return d.length;
		}),
	);
	for (let i = 0; i < maxd; i++)
		dBlocks.forEach((d) => {
			if (i < d.length) seq.push(d[i]);
		});
	let maxe = eBlocks[0].length;
	for (let i = 0; i < maxe; i++)
		eBlocks.forEach((e) => {
			seq.push(e[i]);
		});

	let size = 17 + 4 * version;
	const value: number[][] = new Array(size).fill(0).map((_) => new Array(size).fill(0));
	const hasSet: boolean[][] = new Array(size).fill(0).map((_) => new Array(size).fill(false));

	function setValue(x: number, y: number, val: number) {
		value[x][y] = val;
		hasSet[x][y] = true;
	}
	function finder(r0: number, c0: number) {
		for (let r = -1; r <= 7; r++)
			for (let c = -1; c <= 7; c++) {
				const rr = r0 + r;
				const cc = c0 + c;
				if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
				const dark =
					r >= 0 &&
					r <= 6 &&
					c >= 0 &&
					c <= 6 &&
					(r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
				setValue(rr, cc, dark ? 1 : 0);
			}
	}
	finder(0, 0);
	finder(0, size - 7);
	finder(size - 7, 0);
	alignTable[version].forEach((r) => {
		alignTable[version].forEach((c) => {
			if ((r < 9 && c < 9) || (r < 9 && c > size - 10) || (r > size - 10 && c < 9)) return;
			for (let dr = -2; dr <= 2; dr++)
				for (let dc = -2; dc <= 2; dc++) {
					const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
					setValue(r + dr, c + dc, dark ? 1 : 0);
				}
		});
	});
	for (let i = 8; i < size - 8; i++) {
		if (!hasSet[6][i]) setValue(6, i, i % 2 === 0 ? 1 : 0);
		if (!hasSet[i][6]) setValue(i, 6, i % 2 === 0 ? 1 : 0);
	}
	setValue(4 * version + 9, 8, 1);
	for (let i = 0; i <= 8; i++) {
		if (i === 6) continue;
		if (!hasSet[8][i]) setValue(8, i, 0);
		if (!hasSet[i][8]) setValue(i, 8, 0);
	}
	for (let i = 0; i < 8; i++) {
		if (!hasSet[8][size - 1 - i]) setValue(8, size - 1 - i, 0);
		if (!hasSet[size - 1 - i][8]) setValue(size - 1 - i, 8, 0);
	}
	if (version >= 7) {
		let vinfo = bch(version, 0x1f25, 6, 18);
		for (let i = 0; i < 18; i++) {
			let bit = (vinfo >> i) & 1;
			setValue(size - 11 + (i % 3), Math.floor(i / 3), bit);
			setValue(Math.floor(i / 3), size - 11 + (i % 3), bit);
		}
	}
	let di = 0;
	const total = seq.length * 8;
	let col = size - 1;
	let up = true;
	while (col > 0) {
		if (col === 6) col--;
		for (let s = 0; s < size; s++) {
			let r = up ? size - 1 - s : s;
			for (let k = 0; k < 2; k++) {
				let c2 = col - k;
				if (hasSet[r][c2]) continue;
				let bit2 = 0;
				if (di < total) bit2 = (seq[di >> 3] >> (7 - (di & 7))) & 1;
				di++;
				value[r][c2] = bit2;
			}
		}
		col -= 2;
		up = !up;
	}
	function maskFn(maskType: number) {
		switch (maskType) {
			case 0:
				return (r: number, c: number) => (r + c) % 2 === 0;
			case 1:
				return (r: number, _: number) => r % 2 === 0;
			case 2:
				return (_: number, c: number) => c % 3 === 0;
			case 3:
				return (r: number, c: number) => (r + c) % 3 === 0;
			case 4:
				return (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
			case 5:
				return (r: number, c: number) => ((r * c) % 2) + ((r * c) % 3) === 0;
			case 6:
				return (r: number, c: number) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
			case 7:
				return (r: number, c: number) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
		}
		return () => 0;
	}
	function applyMask(maskType: number) {
		let out = value.map((row) => {
			return row.slice();
		});
		const mask = maskFn(maskType);
		for (let r = 0; r < size; r++)
			for (let c = 0; c < size; c++) if (!hasSet[r][c] && mask(r, c)) out[r][c] ^= 1;

		const f = bch(maskType, 0x537, 5, 15) ^ 0x5412;
		const fb: number[] = [];
		let i: number = 14;
		while (i >= 0) fb.push((f >> i--) & 1);
		const pos1 = [
			[8, 0],
			[8, 1],
			[8, 2],
			[8, 3],
			[8, 4],
			[8, 5],
			[8, 7],
			[8, 8],
			[7, 8],
			[5, 8],
			[4, 8],
			[3, 8],
			[2, 8],
			[1, 8],
			[0, 8],
		];
		for (let i = 0; i < 15; i++) out[pos1[i][0]][pos1[i][1]] = fb[i];
		for (let i = 0; i < 7; i++) out[size - 1 - i][8] = fb[i];
		for (let i = 7; i < 15; i++) out[8][size - 15 + i] = fb[i];
		return out;
	}
	function penalty(grid: number[][]) {
		let p = 0;
		let r = 0;
		let c = 0;
		for (let dir = 0; dir < 2; dir++) {
			for (r = 0; r < size; r++) {
				let run = 1;
				for (c = 1; c < size; c++) {
					let cur = dir ? grid[c][r] : grid[r][c],
						prev = dir ? grid[c - 1][r] : grid[r][c - 1];
					if (cur === prev) {
						run++;
					} else {
						if (run >= 5) p += 3 + run - 5;
						run = 1;
					}
				}
				if (run >= 5) p += 3 + run - 5;
			}
		}
		for (r = 0; r < size - 1; r++)
			for (c = 0; c < size - 1; c++)
				if (
					grid[r][c] === grid[r][c + 1] &&
					grid[r][c] === grid[r + 1][c] &&
					grid[r][c] === grid[r + 1][c + 1]
				)
					p += 3;
		const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
		const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
		for (let dir2 = 0; dir2 < 2; dir2++) {
			for (r = 0; r < size; r++)
				for (c = 0; c <= size - 11; c++) {
					let ok1 = true;
					let ok2 = true;
					for (let i = 0; i < 11; i++) {
						let val = dir2 ? grid[c + i][r] : grid[r][c + i];
						if (val !== pat1[i]) ok1 = false;
						if (val !== pat2[i]) ok2 = false;
					}
					if (ok1) p += 40;
					if (ok2) p += 40;
				}
		}
		let darkness = 0;
		for (r = 0; r < size; r++) for (c = 0; c < size; c++) darkness += grid[r][c];
		p += 10 * Math.floor(Math.abs((darkness * 100) / (size * size) - 50) / 5);
		return p;
	}
	let best = null;
	let bestP = Infinity;

	for (let i = 0; i < 8; i++) {
		const cand = applyMask(i);
		const pp = penalty(cand);
		if (pp < bestP) {
			bestP = pp;
			best = cand;
		}
	}
	if (!best) return null;

	const c = document.createElement("canvas");
	c.classList.add("sharp");
	c.width = best.length;
	c.height = best.length;
	const r = c.getContext("bitmaprenderer")!;
	const ca = new Uint8ClampedArray(
		best.flatMap((_) => _.flatMap((_) => (_ ? [0, 0, 0, 255] : [255, 255, 255, 255]))),
	);
	r.transferFromImageBitmap(await createImageBitmap(new ImageData(ca, best.length, best.length)));

	c.style.width = 180 - (180 % best.length) + "px";

	return c;
}

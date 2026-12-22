/** An SVG of the town as a PNG, for a WhatsApp message. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { H, W } from './life/draw';

/** `static` in a checkout, `build/client` in a release. */
const FONT_DIRS = ['static', 'build/client'];
let fonts = false;

export async function townPng(svg: string): Promise<Buffer> {
	// Loaded when first needed: it is a native module, and only this path wants it.
	const { createCanvas, GlobalFonts, loadImage } = await import('@napi-rs/canvas');
	if (!fonts) {
		const dir = FONT_DIRS.map((d) => join(process.cwd(), d, 'fonts/selawik')).find((d) => existsSync(join(d, 'selawik-bold.woff2')));
		if (dir) for (const f of ['bold', 'regular']) GlobalFonts.registerFromPath(join(dir, `selawik-${f}.woff2`), 'TownFont');
		else console.warn('[wa-life] the picture font was not found; using the system\'s');
		fonts = true;
	}
	const canvas = createCanvas(W, H);
	canvas.getContext('2d').drawImage(await loadImage(Buffer.from(svg)), 0, 0, W, H);
	return canvas.encode('png');
}

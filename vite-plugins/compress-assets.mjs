/**
 * Precompress the built client at Brotli level 9 instead of Kit's fixed 11.
 *
 * Every pull request waits on the build. Measured on 2026-12-22: about 88s of CPU
 * at 11 against 5s at 9 for one real build (841 files, 23 MB), which on a CI
 * runner, where it shares the adapter step with other work, is about 9s of
 * waiting. The files are 9% larger in total.
 *
 * It replaces the adapter's `compress` step rather than turning `precompress`
 * off, because the adapter also reads that option when deciding whether to SERVE
 * the .br and .gz files.
 */
import { createReadStream, createWriteStream, existsSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { constants, createBrotliCompress, createGzip } from 'node:zlib';

export const BROTLI_QUALITY = 9;

/** The types Kit's own compress step covers. */
const EXTENSIONS = new Set(['.html', '.js', '.mjs', '.json', '.css', '.svg', '.xml', '.wasm', '.txt', '.md', '.mdx']);

/** @param {string} directory */
export async function compressAssets(directory) {
	if (!existsSync(directory)) return;
	const files = readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile() && EXTENSIONS.has(extname(e.name)))
		.map((e) => join(e.parentPath, e.name));
	await Promise.all(
		files.flatMap((file) => [
			pipeline(
				createReadStream(file),
				createBrotliCompress({
					params: {
						[constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
						[constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
						[constants.BROTLI_PARAM_SIZE_HINT]: statSync(file).size
					}
				}),
				createWriteStream(`${file}.br`)
			),
			pipeline(createReadStream(file), createGzip({ level: constants.Z_BEST_COMPRESSION }), createWriteStream(`${file}.gz`))
		])
	);
}

/**
 * @param {import('@sveltejs/kit').Adapter} adapter
 * @returns {import('@sveltejs/kit').Adapter}
 */
export function withFasterCompression(adapter) {
	return {
		...adapter,
		adapt: (builder) => adapter.adapt(Object.create(builder, { compress: { value: compressAssets } }))
	};
}

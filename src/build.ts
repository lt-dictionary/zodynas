/**
 * Writes the static website from the two public releases: the dictionary (lt-dictionary/lt-dictionary)
 * and the categories (lt-dictionary/lt-categories).
 *
 * Run with:  make website-build   (builds the releases first)
 * Directly:  node .tmp/build.mjs <dictionary folder> <categories folder> <output folder> [--base-url=https://...]
 */
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { buildSync } from 'esbuild';

import { buildCss } from './css';
import { readCases, readReleases, readSentences } from './release';
import { megabytes, planSite, writeSite } from './site';

const PACKAGE_DIR = resolve(import.meta.dirname, '..');

/**
 * The builder pages' script, with `lt-sentence` taken from `sentence/` of the dictionary release, as
 * this file's own bundle takes it (the alias in package.json), so pages and script share one engine.
 */
export function builderScript(dictionaryDir: string): string {
	const result = buildSync({
		entryPoints: [join(PACKAGE_DIR, 'src/builder/script.ts')],
		alias: { 'lt-sentence': join(dictionaryDir, 'sentence/index.ts') },
		bundle: true,
		format: 'esm',
		target: 'es2017',
		minify: true,
		write: false,
		logLevel: 'warning'
	});
	return result.outputFiles[0].text;
}

/** The entry pages' deck script, one file at the website's root that every entry page with tables loads. */
export function deckScript(): string {
	const result = buildSync({
		entryPoints: [join(PACKAGE_DIR, 'src/deck/script.ts')],
		bundle: true,
		format: 'esm',
		target: 'es2017',
		minify: true,
		write: false,
		logLevel: 'warning'
	});
	return result.outputFiles[0].text;
}

/** The case links' tooltip script, one file at the website's root that entry pages with described cases load. */
export function casesScript(): string {
	const result = buildSync({
		entryPoints: [join(PACKAGE_DIR, 'src/cases/tooltip.ts')],
		bundle: true,
		format: 'esm',
		target: 'es2017',
		minify: true,
		write: false,
		logLevel: 'warning'
	});
	return result.outputFiles[0].text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [dictionaryArg, categoriesArg, outArg, ...flags] = process.argv.slice(2);
	if (!dictionaryArg || !categoriesArg || !outArg) {
		console.error('Usage: build <dictionary folder> <categories folder> <output folder> [--base-url=https://...]');
		process.exit(1);
	}
	const baseUrl = flags.find((flag) => flag.startsWith('--base-url='))?.slice('--base-url='.length) || process.env.WEBSITE_BASE_URL || undefined;
	try {
		const dictionary = resolve(dictionaryArg);
		const { entries, classification } = readReleases(dictionary, resolve(categoriesArg));
		const sentences = readSentences(dictionary);
		const cases = readCases(dictionary);
		const css = buildCss(resolve(PACKAGE_DIR, 'styles/site.css'), PACKAGE_DIR);
		const out = resolve(outArg);
		const script = sentences.length ? builderScript(dictionary) : undefined;
		const result = writeSite(planSite(entries, { css, baseUrl, classification, sentences, builderScript: script, deckScript: deckScript(), cases, casesScript: casesScript() }), out);
		console.log(`Wrote ${relative(process.cwd(), out)}`);
		console.log(`  ${entries.length} entries, ${result.files} files, ${megabytes(result.bytes)}`);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

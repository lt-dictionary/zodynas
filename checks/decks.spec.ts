import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const KEY = 'practice-decks';
const GATVE = 'noun/gatve.html';
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const genitivePlural = {
	key: 'noun/gatve#declension.plural.genitive',
	entry: 'noun/gatve',
	cell: 'declension.plural.genitive',
	baseForm: 'gãtvė',
	label: 'Linksniavimas: Kilmininkas, Daugiskaita',
	forms: ['gãtvių'],
	addedAt: '2026-12-01',
	results: []
};
const filler = (i: number) => ({ ...genitivePlural, key: `f#${i}`, entry: 'f', cell: String(i) });

type StoredDeck = { id: string; name: string; updatedAt: string; cards: { key: string }[] };
type Stored = { version: number; current: string | null; decks: StoredDeck[] };

async function openWith(page: Page, stored: unknown): Promise<void> {
	await page.goto(GATVE);
	await page.evaluate(([key, value]) => (value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value)), [KEY, stored === null ? null : JSON.stringify(stored)] as const);
	await page.reload();
}

const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY) as Promise<Stored>;
const today = (page: Page) => page.evaluate(() => new Date().toISOString().slice(0, 10));
const bar = (page: Page) => page.locator('.deck-bar');
const oneDeck = (cards: unknown[]) => ({ version: 1, current: 'a1', decks: [{ id: 'a1', name: 'Gatvė ir kt.', updatedAt: '2026-12-01', cards }] });

test.describe('the deck controls of an entry page', () => {
	test('the whole word adds the 14 forms of gãtvė to the current deck, from gãtvė to gãtvės', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await page.getByRole('button', { name: 'Pridėti į pratybas' }).click();
		await expect(bar(page).getByRole('status')).toHaveText('Pridėta 14 kortelių į kaladę „Gatvė ir kt.“');
		const cards = (await stored(page)).decks[0].cards as unknown as { key: string; forms: string[]; label: string }[];
		expect(cards).toHaveLength(14);
		expect(cards[0]).toMatchObject({ key: 'noun/gatve#declension.singular.nominative', forms: ['gãtvė'], label: 'Linksniavimas: Vardininkas, Vienaskaita' });
		expect(cards[13]).toMatchObject({ key: 'noun/gatve#declension.plural.vocative', forms: ['gãtvės'] });
	});

	test('the first add ever creates the deck Kaladė with today’s date and makes it current', async ({ page }) => {
		await openWith(page, null);
		await expect(page.locator('.deck-line')).toHaveText('Kaladžių dar nėra: pirmas pridėjimas sukurs kaladę.');
		await page.getByRole('button', { name: 'Pridėti į pratybas' }).click();
		const name = `Kaladė ${await today(page)}`;
		const state = await stored(page);
		expect(state.decks.map((deck) => deck.name)).toEqual([name]);
		expect(state.current).toBe(state.decks[0].id);
		await expect(page.locator('.deck-line')).toHaveText(`Kaladė „${name}“: 14 kortelių`);
	});

	test('two selected forms go to the current deck and the checkboxes disappear', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await page.getByRole('button', { name: 'Pasirinkti formas' }).click();
		await expect(page.getByRole('checkbox')).toHaveCount(14);
		await page.getByRole('checkbox', { name: 'gãtvių: Linksniavimas: Kilmininkas, Daugiskaita' }).check();
		await page.getByRole('checkbox', { name: 'gatvès: Linksniavimas: Galininkas, Daugiskaita' }).check();
		await page.getByRole('button', { name: 'Pridėti pasirinktas' }).click();
		expect((await stored(page)).decks[0].cards.map((card) => card.key)).toEqual(['noun/gatve#declension.plural.genitive', 'noun/gatve#declension.plural.accusative']);
		await expect(page.getByRole('checkbox')).toHaveCount(0);
		await expect(page.locator('td[data-cell="declension.plural.genitive"]')).toHaveText('gãtvių');
	});

	test('a form the deck holds is checked and cannot be changed', async ({ page }) => {
		await openWith(page, oneDeck([genitivePlural]));
		await page.getByRole('button', { name: 'Pasirinkti formas' }).click();
		const box = page.getByRole('checkbox', { name: 'gãtvių: Linksniavimas: Kilmininkas, Daugiskaita' });
		await expect(box).toBeChecked();
		await expect(box).toBeDisabled();
	});

	test('cancelling leaves the selection mode adding nothing', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await page.getByRole('button', { name: 'Pasirinkti formas' }).click();
		await page.getByRole('checkbox').first().check();
		await page.getByRole('button', { name: 'Atšaukti' }).click();
		await expect(page.getByRole('checkbox')).toHaveCount(0);
		expect((await stored(page)).decks[0].cards).toEqual([]);
	});

	test('the current deck line names the deck and its cards and links to the practice app’s deck list', async ({ page, baseURL }) => {
		await openWith(page, oneDeck([genitivePlural, ...Array.from({ length: 15 }, (_, i) => filler(i))]));
		const link = page.getByRole('link', { name: 'Kaladė „Gatvė ir kt.“: 16 kortelių' });
		await expect(link).toBeVisible();
		const target = await link.evaluate((a) => (a as HTMLAnchorElement).href);
		expect(target).toBe(new URL('/practice/decks.html', baseURL).href);
	});

	test('a full deck takes no form and says so', async ({ page }) => {
		await openWith(page, oneDeck(Array.from({ length: 295 }, (_, i) => filler(i))));
		await page.getByRole('button', { name: 'Pridėti į pratybas' }).click();
		await expect(bar(page).getByRole('status')).toContainText('pilna');
		expect((await stored(page)).decks[0].cards).toHaveLength(295);
	});

	test('decks of a later version are not changed and the page offers no button', async ({ page }) => {
		await openWith(page, { version: 2, current: 'a1', decks: [] });
		await expect(page.locator('.deck-line')).toHaveText('Kaladės išsaugotos naujesne pratybų versija. Atnaujinkite puslapį.');
		await expect(page.getByRole('button', { name: 'Pridėti į pratybas' })).toBeHidden();
		expect(await stored(page)).toEqual({ version: 2, current: 'a1', decks: [] });
	});

	for (const scheme of ['light', 'dark'] as const) {
		test(`the selection mode has no WCAG 2.2 AA violations axe can find in the ${scheme} scheme`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme });
			await openWith(page, oneDeck([genitivePlural]));
			await page.getByRole('button', { name: 'Pasirinkti formas' }).click();
			const violations = (await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze()).violations.map((v) => v.id);
			expect(violations).toEqual([]);
		});
	}
});

test('opened from disk, the page of gãtvė shows its tables and no deck control', async ({ page }) => {
	await page.goto(pathToFileURL(resolve('dist/noun/gatve.html')).href);
	await expect(page.locator('table')).toHaveCount(2);
	await expect(page.getByRole('button', { name: 'Pridėti į pratybas' })).toHaveCount(0);
	await expect(page.locator('#deck')).toBeHidden();
});

test.describe('with JavaScript turned off', () => {
	test.use({ javaScriptEnabled: false });

	test('the page of gãtvė is as before: its tables and no deck control', async ({ page }) => {
		await page.goto(GATVE);
		await expect(page.locator('table')).toHaveCount(2);
		await expect(page.locator('#deck')).toBeHidden();
		await expect(page.getByRole('button')).toHaveCount(0);
	});
});

test('where the browser blocks local storage, the entry page shows no deck control', async ({ page }) => {
	await page.addInitScript(() =>
		Object.defineProperty(window, 'localStorage', {
			get() {
				throw new DOMException('blocked', 'SecurityError');
			}
		})
	);
	await page.goto(GATVE);
	await expect(page.locator('table')).toHaveCount(2);
	await expect(page.locator('#deck')).toBeHidden();
});

test.describe('the bar after adding', () => {
	const addAll = (page: Page) => page.getByRole('button', { name: 'Pridėti į pratybas' });

	test('Mokytis leads to the setup of the current deck, by its id', async ({ page, baseURL }) => {
		await openWith(page, oneDeck([]));
		await expect(bar(page)).toBeHidden();
		await addAll(page).click();
		const study = bar(page).getByRole('link', { name: 'Mokytis' });
		expect(await study.evaluate((a) => (a as HTMLAnchorElement).href)).toBe(new URL('/practice/decks.html#a1', baseURL).href);
	});

	test('forms already in the deck are said in the bar, which still links to the deck', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await page.reload();
		await addAll(page).click();
		await expect(bar(page).getByRole('status')).toHaveText('Visos šios formos jau yra kaladėje „Gatvė ir kt.“');
		await expect(bar(page).getByRole('link', { name: 'Mokytis' })).toBeVisible();
	});

	test('Uždaryti hides the bar, and the next add shows it again with the new outcome', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await bar(page).getByRole('button', { name: 'Uždaryti' }).click();
		await expect(bar(page)).toBeHidden();
		await expect(addAll(page)).toBeFocused();
		await addAll(page).click();
		await expect(bar(page).getByRole('status')).toHaveText('Visos šios formos jau yra kaladėje „Gatvė ir kt.“');
	});

	test('Escape in the bar hides it', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await bar(page).getByRole('link', { name: 'Mokytis' }).focus();
		await page.keyboard.press('Escape');
		await expect(bar(page)).toBeHidden();
		await expect(addAll(page)).toBeFocused();
	});

	test('a failed save is said above the tables, with no bar', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await page.evaluate((key) => {
			const setItem = Storage.prototype.setItem;
			Storage.prototype.setItem = function (name: string, value: string) {
				if (name === key) throw new DOMException('full', 'QuotaExceededError');
				return setItem.call(this, name, value);
			};
		}, KEY);
		await addAll(page).click();
		await expect(page.locator('.deck-message')).toHaveText('Kaladės išsaugoti nepavyko.');
		await expect(bar(page)).toBeHidden();
	});

	test('another entry page shows no bar, and its deck line names the deck', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await expect(bar(page)).toBeVisible();
		await page.goto('adjective/aiskus.html');
		await expect(page.locator('.deck-line')).toHaveText('Kaladė „Gatvė ir kt.“: 14 kortelių');
		await expect(bar(page)).toBeHidden();
	});

	test('going back to the page through the history shows no bar', async ({ page }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await page.goto('adjective/aiskus.html');
		await page.goBack();
		await expect(page.locator('.deck-line')).toHaveText('Kaladė „Gatvė ir kt.“: 14 kortelių');
		await expect(bar(page)).toBeHidden();
	});

	test('deleting the deck in another tab hides the bar', async ({ page, context }) => {
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await expect(bar(page)).toBeVisible();
		const other = await context.newPage();
		await other.goto(GATVE);
		await other.evaluate((key) => localStorage.setItem(key, JSON.stringify({ version: 1, current: null, decks: [] })), KEY);
		await expect(bar(page)).toBeHidden();
		await other.close();
	});

	test('at 360 × 640 px the last line of the page is visible above the bar', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 640 });
		await openWith(page, oneDeck([]));
		await addAll(page).click();
		await expect(bar(page).getByRole('status')).not.toBeEmpty();
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const last = await page.locator('.site-footer').evaluate((footer) => footer.getBoundingClientRect().bottom);
		const barTop = await bar(page).evaluate((element) => element.getBoundingClientRect().top);
		expect(last).toBeLessThanOrEqual(barTop);
	});

	test('by keyboard the focus stays on the button, and Tab reaches Mokytis and Uždaryti in full view', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 640 });
		await openWith(page, oneDeck([]));
		await addAll(page).focus();
		await page.keyboard.press('Enter');
		await expect(bar(page).getByRole('status')).toHaveText('Pridėta 14 kortelių į kaladę „Gatvė ir kt.“');
		await expect(addAll(page)).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(page.getByRole('button', { name: 'Pasirinkti formas' })).toBeFocused();
		for (const target of [bar(page).getByRole('link', { name: 'Mokytis' }), bar(page).getByRole('button', { name: 'Uždaryti' })]) {
			await page.keyboard.press('Tab');
			await expect(target).toBeFocused();
			const box = (await target.boundingBox())!;
			expect(box.y).toBeGreaterThanOrEqual(0);
			expect(box.y + box.height).toBeLessThanOrEqual(640);
		}
	});

	for (const scheme of ['light', 'dark'] as const) {
		test(`the bar has no WCAG 2.2 AA violations axe can find in the ${scheme} scheme`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme });
			await openWith(page, oneDeck([]));
			await addAll(page).click();
			await expect(bar(page).getByRole('status')).not.toBeEmpty();
			const violations = (await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
			expect(violations).toEqual([]);
		});
	}
});

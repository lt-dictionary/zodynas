/**
 * The deck controls of an entry page: add every form of the stressed tables, or the forms the reader
 * checks, to the current deck that the practice app at ../practice/ keeps in local storage. Opened
 * from disk the practice app is not beside the page, so the controls stay out.
 */
import { added, allHeld, DECK_LABELS as L, deckLine, full } from './labels';
import { findWord, PHRASE_PRONOUNS, phraseCards, searchKey, type WordCells } from './phrase';
import { rangeSelect } from './range-select';
import { addCards, CARD_LIMIT, currentDeck, type Decks, type NewCard, parseDecks, STORAGE_KEY } from './store';

type Cell = { td: HTMLTableCellElement; form: NewCard; text: string };

function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	for (const name of Object.keys(attributes)) node.setAttribute(name, attributes[name]);
	for (const child of children) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
	return node;
}

const ICONS = {
	add: 'M12 5v14M5 12h14',
	select: 'M4 6l2 2 4-4M4 16l2 2 4-4M13 7h7M13 17h7',
	addSelected: 'M4 7l2 2 4-4M13 7h7M13 17h7M7 13v8M3 17h8'
};

/** A button with an icon before its text. The icon is hidden from screen readers, the text names the button. */
function iconButton(icon: keyof typeof ICONS, text: string): HTMLButtonElement {
	const svgNs = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(svgNs, 'svg');
	const attributes: Record<string, string> = { class: 'deck-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' };
	for (const name of Object.keys(attributes)) svg.setAttribute(name, attributes[name]);
	const path = document.createElementNS(svgNs, 'path');
	path.setAttribute('d', ICONS[icon]);
	svg.appendChild(path);
	return element('button', { type: 'button' }, svg, text);
}

/** Reading `window.localStorage` throws where storage is blocked, and some browsers refuse only the write. */
function workingStorage(): Storage | null {
	try {
		const storage = window.localStorage;
		storage.setItem(`${STORAGE_KEY}-test`, '1');
		storage.removeItem(`${STORAGE_KEY}-test`);
		return storage;
	} catch {
		return null;
	}
}

const today = () => new Date().toISOString().slice(0, 10);

function randomId(): string {
	const bytes = new Uint8Array(6);
	window.crypto.getRandomValues(bytes);
	let id = '';
	for (let i = 0; i < bytes.length; i++) id += (bytes[i] % 36).toString(36);
	return id;
}

/**
 * A header's text without its notes: the pronoun `aš` of `aš 1 asm. vns.`, a comparative's title without
 * its word, and a case's full name rather than its short one (`Kilmininkas`, not `K.`), since a card's
 * label is read away from the table.
 */
function headerText(node: Element | null | undefined): string {
	if (!node) return '';
	let text = '';
	for (let i = 0; i < node.childNodes.length; i++) {
		const child = node.childNodes[i];
		if (child.nodeType === Node.TEXT_NODE) text += child.textContent;
		else if (child instanceof Element && !child.classList.contains('note') && !child.classList.contains('title-word')) {
			const abbr = child.tagName === 'ABBR' ? child : child.querySelector('abbr[title]');
			text += abbr ? abbr.getAttribute('title') : child.textContent;
		}
	}
	return text.trim();
}

function cellsOf(section: HTMLElement): Cell[] {
	const entry = section.dataset.entry!;
	const baseForm = section.dataset.base!;
	const gender = section.dataset.gender;
	const cells: Cell[] = [];
	const tds = section.querySelectorAll<HTMLTableCellElement>('td[data-cell]');
	for (let i = 0; i < tds.length; i++) {
		const td = tds[i];
		const table = td.closest('table')!;
		const row = td.parentElement as HTMLTableRowElement;
		const column = table.tHead ? table.tHead.rows[0].cells[td.cellIndex] : null;
		const title = document.getElementById(table.getAttribute('aria-labelledby') || '');
		const label = `${headerText(title)}: ${headerText(row.querySelector('th'))}, ${headerText(column)}`;
		const text = (td.textContent || '').trim();
		const form: NewCard = { entry, cell: td.dataset.cell!, baseForm, label, forms: text.split(', ') };
		if (gender === 'masculine' || gender === 'feminine') form.gender = gender;
		cells.push({ td, text, form });
	}
	return cells;
}

type IndexEntry = { f: string; p: string; u: string; k: string[] };

/** The website's root, from the address the page loaded this script from. */
function siteRoot(): string {
	const script = document.querySelector<HTMLScriptElement>('script[src$="decks.js"]');
	return new URL('.', script ? script.src : location.href).href;
}

async function fetchOk(url: string): Promise<Response> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: ${response.status}`);
	return response;
}

/** The cells of another entry's stressed tables, read from its page as this page's are. */
async function wordCells(url: string): Promise<WordCells> {
	const doc = new DOMParser().parseFromString(await (await fetchOk(url)).text(), 'text/html');
	const found = doc.querySelector<HTMLElement>('section[data-entry]');
	if (!found) throw new Error(`${url}: no stressed tables`);
	const cells: Record<string, string[]> = {};
	const tds = found.querySelectorAll<HTMLTableCellElement>('td[data-cell]');
	for (let i = 0; i < tds.length; i++) cells[tds[i].dataset.cell!] = (tds[i].textContent || '').trim().split(', ');
	return { entry: found.dataset.entry!, cells };
}

function start(mount: HTMLElement, section: HTMLElement, storage: Storage): void {
	const deckList = mount.dataset.decks!;
	const cells = cellsOf(section);
	if (!cells.length) return;

	const line = element('p', { class: 'deck-line' });
	const addAll = iconButton('add', L.add);
	const select = iconButton('select', L.select);
	const actions = element('p', { class: 'deck-actions' }, addAll, ' ', select);
	const addPicked = iconButton('addSelected', L.addSelected);
	const cancel = element('button', { type: 'button' }, L.cancel);
	const picking = element('p', { class: 'deck-actions', hidden: '' }, addPicked, ' ', cancel);
	const message = element('p', { class: 'deck-message', role: 'status', 'aria-live': 'polite' });
	const barText = element('p', { class: 'deck-bar-text', role: 'status', 'aria-live': 'polite' });
	const study = element('a', { class: 'deck-bar-study' }, L.study);
	const close = element('button', { type: 'button' }, L.close);
	const bar = element('div', { class: 'deck-bar', hidden: '' }, barText, element('p', { class: 'deck-bar-actions' }, study, ' ', close));
	let barDeck: string | null = null;
	const boxes: { cell: Cell; box: HTMLInputElement }[] = [];
	rangeSelect(section, () => boxes.map(({ box }) => box));

	const read = (): Decks | 'newer' | 'unreadable' => {
		try {
			return parseDecks(storage.getItem(STORAGE_KEY));
		} catch {
			return 'unreadable';
		}
	};

	function showLine(): void {
		const state = read();
		line.textContent = '';
		actions.hidden = typeof state === 'string' || !picking.hidden || !phraseForm.hidden;
		if (typeof state === 'string') {
			line.textContent = state === 'newer' ? L.newer : L.unreadable;
			return;
		}
		const deck = currentDeck(state);
		if (deck) line.appendChild(element('a', { href: deckList }, deckLine(deck.name, deck.cards.length)));
		else line.textContent = L.noDeck;
	}

	/** The bar's height, so that the page leaves room for it below its content and below a focused element. */
	function measureBar(): void {
		document.documentElement.style.setProperty('--deck-bar-height', `${bar.offsetHeight}px`);
	}

	function showBar(deckId: string, text: string): void {
		barDeck = deckId;
		study.setAttribute('href', `${deckList}#${deckId}`);
		message.textContent = '';
		bar.hidden = false;
		document.documentElement.classList.add('deck-bar-open');
		// A screen reader may miss text written into a live region in the same moment it is shown.
		barText.textContent = '';
		window.setTimeout(() => {
			barText.textContent = text;
			measureBar();
		}, 50);
		measureBar();
	}

	function hideBar(): void {
		if (bar.hidden) return;
		const hadFocus = bar.contains(document.activeElement);
		bar.hidden = true;
		barDeck = null;
		barText.textContent = '';
		document.documentElement.classList.remove('deck-bar-open');
		if (hadFocus) addAll.focus();
	}

	function add(forms: NewCard[]): void {
		const state = read();
		if (typeof state === 'string') return showLine();
		const result = addCards(state, forms, today(), randomId);
		if (result.full) showBar(result.deck.id, full(result.deck.name, CARD_LIMIT));
		else if (!result.added) showBar(result.deck.id, allHeld(result.deck.name));
		else {
			try {
				storage.setItem(STORAGE_KEY, JSON.stringify(result.state));
				showBar(result.deck.id, added(result.added, result.deck.name));
			} catch {
				hideBar();
				message.textContent = L.saveFailed;
			}
		}
		showLine();
	}

	function stopPicking(): void {
		for (const { cell } of boxes.splice(0)) cell.td.textContent = cell.text;
		picking.hidden = true;
		showLine();
	}

	function startPicking(): void {
		const state = read();
		if (typeof state === 'string') return showLine();
		const deck = currentDeck(state);
		const held = new Set(deck ? deck.cards.map((card) => card.key) : []);
		for (const cell of cells) {
			const box = element('input', { type: 'checkbox', 'aria-label': `${cell.text}: ${cell.form.label}` });
			if (held.has(`${cell.form.entry}#${cell.form.cell}`)) {
				box.checked = true;
				box.disabled = true;
			}
			cell.td.textContent = '';
			cell.td.appendChild(element('label', { class: 'deck-pick' }, box, ' ', cell.text));
			boxes.push({ cell, box });
		}
		message.textContent = '';
		picking.hidden = false;
		actions.hidden = true;
		const first = boxes.filter(({ box }) => !box.disabled)[0];
		(first ? first.box : cancel).focus();
	}

	const gender = section.dataset.gender;
	const phraseOpen = element('button', { type: 'button' }, L.phrase);
	const pronouns = [{ entry: '', text: L.noPronoun }, ...PHRASE_PRONOUNS].map((pronoun, i) => {
		const input = element('input', { type: 'radio', name: 'deck-phrase-pronoun', value: pronoun.entry });
		input.checked = i === 0;
		return input;
	});
	const pronounChoice = element('fieldset', { class: 'deck-phrase-pronoun' }, element('legend', {}, L.pronoun));
	pronouns.forEach((input, i) => pronounChoice.append(element('label', {}, input, ' ', i ? PHRASE_PRONOUNS[i - 1].text : L.noPronoun), ' '));
	const wordInput = element('input', { id: 'deck-phrase-word', type: 'text', list: 'deck-phrase-words', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-describedby': 'deck-phrase-message' });
	const suggestions = element('datalist', { id: 'deck-phrase-words' });
	const phraseMessage = element('p', { id: 'deck-phrase-message', class: 'deck-phrase-message', role: 'status', 'aria-live': 'polite' });
	const addPhrases = element('button', { type: 'button' }, L.addPhrases);
	const cancelPhrase = element('button', { type: 'button' }, L.cancel);
	const phraseForm = element(
		'div',
		{ class: 'deck-phrase', role: 'group', 'aria-label': L.phrase, hidden: '' },
		pronounChoice,
		element('p', { class: 'deck-phrase-word' }, element('label', { for: 'deck-phrase-word' }, L.word), ' ', wordInput, suggestions),
		phraseMessage,
		element('p', { class: 'deck-actions' }, addPhrases, ' ', cancelPhrase)
	);
	const root = siteRoot();
	let index: Promise<IndexEntry[]> | null = null;
	let adding = false;

	/** The search index, loaded once; a failed load is tried again the next time. */
	function loadIndex(): Promise<IndexEntry[]> {
		if (!index)
			index = fetchOk(`${root}paieska.json`)
				.then((response) => response.json())
				.then((data: { entries: IndexEntry[] }) => data.entries)
				.catch((error) => {
					index = null;
					throw error;
				});
		return index;
	}

	function openPhrase(): void {
		message.textContent = '';
		phraseMessage.textContent = '';
		phraseForm.hidden = false;
		actions.hidden = true;
		(pronouns.filter((input) => input.checked)[0] || pronouns[0]).focus();
		if (!suggestions.childNodes.length)
			loadIndex()
				.then((entries) => {
					for (const entry of entries) if (entry.p === 'adjective' || entry.p === 'participle') suggestions.appendChild(element('option', { value: entry.f }));
				})
				.catch(() => undefined);
	}

	function closePhrase(): void {
		phraseForm.hidden = true;
		showLine();
		phraseOpen.focus();
	}

	async function addPhraseCards(): Promise<void> {
		if (adding) return;
		message.textContent = '';
		phraseMessage.textContent = '';
		const checked = pronouns.filter((input) => input.checked)[0];
		const pronoun = PHRASE_PRONOUNS.filter((p) => checked && p.entry === checked.value)[0];
		const typed = wordInput.value;
		if (!pronoun && !searchKey(typed)) {
			phraseMessage.textContent = L.phraseNothing;
			wordInput.focus();
			return;
		}
		adding = true;
		try {
			const word = searchKey(typed) ? findWord(await loadIndex(), typed) : undefined;
			if (searchKey(typed) && !word) {
				phraseMessage.textContent = L.phraseUnknown;
				wordInput.focus();
				return;
			}
			const pages = [pronoun && pronoun.page, word && word.u].filter((page): page is string => !!page);
			const words = await Promise.all(pages.map((page) => wordCells(root + page)));
			const noun = { entry: section.dataset.entry!, baseForm: section.dataset.base!, gender: gender as 'masculine' | 'feminine', cells: cells.map(({ form }) => ({ cell: form.cell, label: form.label, forms: form.forms })) };
			const cards = phraseCards(noun, words);
			if (!cards.length) {
				phraseMessage.textContent = L.phraseNoForms;
				wordInput.focus();
				return;
			}
			closePhrase();
			add(cards);
		} catch {
			message.textContent = L.phraseLoadFailed;
		} finally {
			adding = false;
		}
	}

	if (section.dataset.entry!.indexOf('noun/') === 0 && (gender === 'masculine' || gender === 'feminine')) actions.append(' ', phraseOpen);
	phraseOpen.addEventListener('click', openPhrase);
	cancelPhrase.addEventListener('click', closePhrase);
	addPhrases.addEventListener('click', () => void addPhraseCards());
	wordInput.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') void addPhraseCards();
	});

	addAll.addEventListener('click', () => add(cells.map((cell) => cell.form)));
	select.addEventListener('click', startPicking);
	cancel.addEventListener('click', () => {
		stopPicking();
		select.focus();
	});
	addPicked.addEventListener('click', () => {
		const forms = boxes.filter(({ box }) => box.checked && !box.disabled).map(({ cell }) => cell.form);
		if (!forms.length) {
			message.textContent = L.noneSelected;
			return;
		}
		stopPicking();
		add(forms);
		select.focus();
	});
	close.addEventListener('click', hideBar);
	bar.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') hideBar();
	});
	window.addEventListener('resize', () => {
		if (!bar.hidden) measureBar();
	});
	window.addEventListener('storage', (event) => {
		if (event.key !== STORAGE_KEY && event.key !== null) return;
		const state = read();
		if (barDeck && (typeof state === 'string' || !state.decks.some((deck) => deck.id === barDeck))) hideBar();
		showLine();
	});
	window.addEventListener('pageshow', (event) => {
		if (event.persisted) hideBar();
		showLine();
	});

	mount.appendChild(line);
	mount.appendChild(actions);
	mount.appendChild(picking);
	mount.appendChild(phraseForm);
	mount.appendChild(message);
	mount.appendChild(bar);
	showLine();
	mount.hidden = false;
}

const mount = document.getElementById('deck');
const section = document.querySelector<HTMLElement>('section[data-entry]');
if (mount && section && /^https?:$/.test(location.protocol)) {
	const storage = workingStorage();
	if (storage) start(mount, section, storage);
}

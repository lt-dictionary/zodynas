/**
 * The deck controls of an entry page: add every form of the stressed tables, or the forms the reader
 * checks, to the current deck that the practice app at ../practice/ keeps in local storage. Opened
 * from disk the practice app is not beside the page, so the controls stay out.
 */
import { added, allHeld, DECK_LABELS as L, deckLine, full } from './labels';
import { addCards, CARD_LIMIT, currentDeck, type Decks, type NewCard, parseDecks, STORAGE_KEY } from './store';

type Cell = { td: HTMLTableCellElement; form: NewCard; text: string };

function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	for (const name of Object.keys(attributes)) node.setAttribute(name, attributes[name]);
	for (const child of children) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
	return node;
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

/** A header's text without its notes: the pronoun `aš` of `aš 1 asm. vns.`, a comparative's title without its word. */
function headerText(node: Element | null | undefined): string {
	if (!node) return '';
	let text = '';
	for (let i = 0; i < node.childNodes.length; i++) {
		const child = node.childNodes[i];
		if (child.nodeType === Node.TEXT_NODE) text += child.textContent;
		else if (child instanceof Element && !child.classList.contains('note') && !child.classList.contains('title-word')) text += child.textContent;
	}
	return text.trim();
}

function cellsOf(section: HTMLElement): Cell[] {
	const entry = section.dataset.entry!;
	const baseForm = section.dataset.base!;
	const cells: Cell[] = [];
	const tds = section.querySelectorAll<HTMLTableCellElement>('td[data-cell]');
	for (let i = 0; i < tds.length; i++) {
		const td = tds[i];
		const table = td.closest('table')!;
		const row = td.parentElement as HTMLTableRowElement;
		const column = table.tHead ? table.tHead.rows[0].cells[td.cellIndex] : null;
		const label = `${headerText(table.caption)}: ${headerText(row.querySelector('th'))}, ${headerText(column)}`;
		const text = (td.textContent || '').trim();
		cells.push({ td, text, form: { entry, cell: td.dataset.cell!, baseForm, label, forms: text.split(', ') } });
	}
	return cells;
}

function start(mount: HTMLElement, section: HTMLElement, storage: Storage): void {
	const deckList = mount.dataset.decks!;
	const cells = cellsOf(section);
	if (!cells.length) return;

	const line = element('p', { class: 'deck-line' });
	const addAll = element('button', { type: 'button' }, L.add);
	const select = element('button', { type: 'button' }, L.select);
	const actions = element('p', { class: 'deck-actions' }, addAll, ' ', select);
	const addPicked = element('button', { type: 'button' }, L.addSelected);
	const cancel = element('button', { type: 'button' }, L.cancel);
	const picking = element('p', { class: 'deck-actions', hidden: '' }, addPicked, ' ', cancel);
	const message = element('p', { class: 'deck-message', role: 'status', 'aria-live': 'polite' });
	const barText = element('p', { class: 'deck-bar-text', role: 'status', 'aria-live': 'polite' });
	const study = element('a', { class: 'deck-bar-study' }, L.study);
	const close = element('button', { type: 'button' }, L.close);
	const bar = element('div', { class: 'deck-bar', hidden: '' }, barText, element('p', { class: 'deck-bar-actions' }, study, ' ', close));
	let barDeck: string | null = null;
	const boxes: { cell: Cell; box: HTMLInputElement }[] = [];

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
		actions.hidden = typeof state === 'string' || !picking.hidden;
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

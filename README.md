# zodynas

The static website of a Lithuanian dictionary of inflected forms, published at <https://lt-dictionary.github.io/zodynas/>. The root of the domain is the portal of the `lt-dictionary` organization, published from [lt-dictionary/lt-dictionary.github.io](https://github.com/lt-dictionary/lt-dictionary.github.io); its `robots.txt` names this site's sitemap.

Every page is plain HTML and CSS and works without JavaScript, opened from a server or from disk.

## Sentence builder

For each verb whose release entry has a frame, `sakiniai/<slug>.html` composes sentences with that verb, and `sakiniai/index.html` lists these pages. Without JavaScript a builder page lists five example sentences composed when the site is built. With JavaScript it shows controls for the subject, the tense, the time word and each word the verb takes, a button for another random sentence, and two exercises made from the sentence: fill in the verb, or fill in a noun group. The page carries its data and its script inline, so it also works opened from disk.

The sentences are composed by the sentence engine that the dictionary release carries in `data/lt-dictionary/sentence/`, from the files `data/lt-dictionary/sentences/verb/<slug>.json`. The build bundles that engine into the pages; this repository holds no copy of it.

## Data

The website builds from two data repositories:

- [lt-dictionary/lt-dictionary](https://github.com/lt-dictionary/lt-dictionary): one JSON file per entry with its paradigm tables, the sentence files of verbs with a frame, and the sentence engine.
- [lt-dictionary/lt-categories](https://github.com/lt-dictionary/lt-categories): categories of words, such as months or colours.

`data.lock.json` names the commit of each data repository that the site is built from. A change of the data changes that file, and the push builds and deploys the site.

## Building

Node.js 24 or later.

```sh
git clone https://github.com/lt-dictionary/lt-dictionary data/lt-dictionary
git clone https://github.com/lt-dictionary/lt-categories data/lt-categories
npm ci
npm run build
```

The site is written to `dist/`. Open `dist/index.html` in a browser. Set `WEBSITE_BASE_URL` to the published address to add canonical links and `sitemap.xml`. Next to the pages the build writes `paieska.json`, the search index the portal's search field reads. `WEBSITE_DICTIONARY` and `WEBSITE_CATEGORIES` point the build at other data folders.

Checks of the built site:

```sh
npm run check:static                   # page weight and script language level, inline scripts included
npx playwright install chromium
npm run check:browser                  # accessibility (axe), layout and loading budgets (Lighthouse)
```

## How this repository is made

The files are published from a private repository by a bot. Changes made here directly are overwritten by the next publication.

## Licence

The website code is under the [BSD Zero Clause licence (0BSD)](LICENSE): you may use it for any purpose without keeping a notice or giving credit. The data has its own licence, CC0 1.0, stated in each data repository.

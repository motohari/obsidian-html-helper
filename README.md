# HTML Helper

HTML Helper brings a fast, code-editor-like HTML editing experience to Obsidian's editor:

- **Emmet Abbreviation Expansion**: Expand standard HTML Emmet abbreviations (such as `div.a` or `ul>li*3`) using **Tab** or **Enter**.
- **Live Emmet Preview**: Preview expanded HTML candidates while typing. Standard words outside valid HTML tags are ignored so normal writing is never interrupted.
- **Auto-Closing Tags**: Automatically insert matching closing tags after typing an opening tag (e.g., `<div>` → `<div></div>`).
- **Auto-Closing Quotes**: Automatically pair single (`''`) and double (`""`) quotes and skip over existing closing quotes.
- **Smart Enter Between Tags**: Press **Enter** between matching opening and closing tags (`<div>|</div>`) to expand them into three lines cleanly.
- **HTML Attribute & Inline CSS Autocomplete**: Get autocomplete suggestions for HTML attributes (like `style=""`) inside opening tags, and CSS properties (like `background-color: ;`) inside `style=""`.

## Installation

### Using BRAT (Recommended)
1. Install the **BRAT** plugin from Obsidian's Community Plugins and enable it.
2. Open **Settings** > **BRAT** and click **Add Beta plugin**.
3. Enter this repository's URL (`https://github.com/motohari/obsidian-html-helper`) and click **Add Plugin**.
4. Go to **Settings** > **Community plugins** and enable **HTML Helper**.

### Manual Installation
1. Download `main.js` and `manifest.json` from the latest [Releases](https://github.com) page.
2. Create a folder named `obsidian-html-helper` inside `<YourVault>/.obsidian/plugins/`.
3. Place the downloaded files into that folder and reload Obsidian.

## Development

```bash
npm install
npm run dev
```

Run `npm run build` to create the production bundle (`main.js`).

## Credits & License

This plugin is licensed under the MIT License. It uses [Emmet](https://emmet.io) (MIT License) for abbreviation expansion.

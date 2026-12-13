import {
	CompletionContext,
	acceptCompletion,
	autocompletion,
	completionStatus,
	pickedCompletion,
	selectedCompletion,
} from '@codemirror/autocomplete';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import expandAbbreviation from 'emmet';
import { Plugin } from 'obsidian';

const CURSOR_MARKER = '\u0000EMMET_CURSOR\u0000';
const ABBREVIATION_PATTERN = /[A-Za-z.#][\w.#>+^*$@!()[\]{}:=%-]*$/;
const ALLOWED_ABBREVIATION_END_CHARS = new Set(
	'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789])}[)*+^.#_$@!%=({:-[',
);
const STANDARD_HTML_TAGS = new Set([
	'a',
	'abbr',
	'address',
	'area',
	'article',
	'aside',
	'audio',
	'b',
	'base',
	'bdi',
	'bdo',
	'blockquote',
	'body',
	'br',
	'button',
	'canvas',
	'caption',
	'cite',
	'code',
	'col',
	'colgroup',
	'data',
	'datalist',
	'dd',
	'del',
	'details',
	'dfn',
	'dialog',
	'div',
	'dl',
	'dt',
	'em',
	'embed',
	'fieldset',
	'figcaption',
	'figure',
	'footer',
	'form',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'head',
	'header',
	'hgroup',
	'hr',
	'html',
	'i',
	'iframe',
	'img',
	'input',
	'ins',
	'kbd',
	'label',
	'legend',
	'li',
	'link',
	'main',
	'map',
	'mark',
	'menu',
	'meta',
	'meter',
	'nav',
	'noscript',
	'object',
	'ol',
	'optgroup',
	'option',
	'output',
	'p',
	'param',
	'picture',
	'pre',
	'progress',
	'q',
	'rp',
	'rt',
	'ruby',
	's',
	'samp',
	'script',
	'search',
	'section',
	'select',
	'slot',
	'small',
	'source',
	'span',
	'strong',
	'style',
	'sub',
	'summary',
	'sup',
	'table',
	'tbody',
	'td',
	'template',
	'textarea',
	'tfoot',
	'th',
	'thead',
	'time',
	'title',
	'tr',
	'track',
	'u',
	'ul',
	'var',
	'video',
	'wbr',
]);
const VOID_ELEMENTS = new Set([
	'area',
	'base',
	'br',
	'col',
	'embed',
	'hr',
	'img',
	'input',
	'link',
	'meta',
	'param',
	'source',
	'track',
	'wbr',
]);
const HTML_ATTRIBUTES = [
	'style',
	'class',
	'id',
	'href',
	'src',
	'alt',
	'title',
	'type',
	'value',
	'placeholder',
	'name',
	'target',
	'rel',
	'width',
	'height',
	'data-',
];
const CSS_PROPERTIES = [
	'color',
	'background',
	'background-color',
	'font-size',
	'font-weight',
	'font-family',
	'text-align',
	'text-decoration',
	'line-height',
	'letter-spacing',
	'display',
	'flex',
	'flex-direction',
	'justify-content',
	'align-items',
	'gap',
	'grid',
	'width',
	'max-width',
	'min-width',
	'height',
	'max-height',
	'min-height',
	'margin',
	'margin-top',
	'margin-bottom',
	'margin-left',
	'margin-right',
	'padding',
	'padding-top',
	'padding-bottom',
	'padding-left',
	'padding-right',
	'border',
	'border-radius',
	'border-color',
	'border-width',
	'border-style',
	'box-shadow',
	'opacity',
	'overflow',
	'position',
	'top',
	'bottom',
	'left',
	'right',
	'z-index',
	'cursor',
];

interface EmmetExpansion {
	output: string;
	cursorOffset: number;
}

interface OpenTagContext {
	tagText: string;
	tagNameEnd: number;
	tagStart: number;
	quote: '"' | "'" | null;
	quoteStart: number;
}

function extractHtmlTagNames(html: string): string[] {
	const tagNames: string[] = [];
	let index = 0;

	while (index < html.length) {
		if (html.startsWith('<!--', index)) {
			const commentEnd = html.indexOf('-->', index + 4);
			if (commentEnd < 0) break;
			index = commentEnd + 3;
			continue;
		}
		if (html[index] !== '<') {
			index++;
			continue;
		}

		const tagStart = /^<\/?\s*([A-Za-z][\w:-]*)/.exec(
			html.slice(index),
		);
		const tagName = tagStart?.[1];
		if (!tagStart || !tagName) {
			index++;
			continue;
		}

		let quote = '';
		index += tagStart[0].length;
		let closed = false;
		while (index < html.length) {
			const character = html[index];
			if (quote) {
				if (character === quote) quote = '';
			} else if (character === '"' || character === "'") {
				quote = character;
			} else if (character === '>') {
				index++;
				closed = true;
				break;
			}
			index++;
		}

		if (closed) tagNames.push(tagName.toLowerCase());
	}

	return tagNames;
}

function getEmmetExpansion(abbreviation: string): EmmetExpansion | null {
	if (/[.#](?=$|[.#>+^*])/.test(abbreviation)) return null;

	let expanded: string;
	try {
		expanded = expandAbbreviation(abbreviation, {
			options: {
				'output.indent': '',
				'output.field': (_index, placeholder) =>
					placeholder || CURSOR_MARKER,
			},
		});
	} catch {
		return null;
	}

	const tagNames = extractHtmlTagNames(expanded);
	if (
		!expanded ||
		expanded === abbreviation ||
		tagNames.length === 0 ||
		tagNames.some((tagName) => !STANDARD_HTML_TAGS.has(tagName))
	) {
		return null;
	}

	const markerPosition = expanded.indexOf(CURSOR_MARKER);
	const output = expanded.split(CURSOR_MARKER).join('');
	const firstTagEnd = output.indexOf('>');
	return {
		output,
		cursorOffset:
			markerPosition < 0 ? Math.max(firstTagEnd + 1, 0) : markerPosition,
	};
}

function getAbbreviationAtCursor(
	state: EditorState,
	position: number,
): { abbreviation: string; from: number } | null {
	if (isInsideHtmlTag(state, position)) return null;

	const line = state.doc.lineAt(position);
	const linePrefix = state.doc.sliceString(line.from, position);
	const lastCharacter = linePrefix.at(-1);
	if (
		!lastCharacter ||
		!ALLOWED_ABBREVIATION_END_CHARS.has(lastCharacter)
	) {
		return null;
	}

	const match = ABBREVIATION_PATTERN.exec(linePrefix);
	if (!match) return null;

	const abbreviation = match[0];
	const offset = linePrefix.length - abbreviation.length;
	const boundaryCharacter = linePrefix[offset - 1];
	if (
		boundaryCharacter !== undefined &&
		boundaryCharacter !== ' ' &&
		boundaryCharacter !== '\t' &&
		boundaryCharacter !== '>'
	) {
		return null;
	}

	return { abbreviation, from: position - abbreviation.length };
}

function isInsideHtmlTag(state: EditorState, position: number): boolean {
	return getOpenTagContext(state, position) !== null;
}

function getOpenTagContext(
	state: EditorState,
	position: number,
): OpenTagContext | null {
	const line = state.doc.lineAt(position);
	const linePrefix = state.doc.sliceString(line.from, position);
	const openingBracket = linePrefix.lastIndexOf('<');
	if (openingBracket < 0) return null;

	const tagText = linePrefix.slice(openingBracket);
	const tagNameMatch = /^<([A-Za-z][\w:-]*)/.exec(tagText);
	if (!tagNameMatch) return null;

	let quote: '"' | "'" | null = null;
	let quoteStart = -1;
	for (let index = tagNameMatch[0].length; index < tagText.length; index++) {
		const character = tagText[index];
		if (quote) {
			if (character === quote) {
				quote = null;
				quoteStart = -1;
			}
		} else if (character === '"' || character === "'") {
			quote = character;
			quoteStart = index;
		} else if (character === '>') {
			return null;
		}
	}

	return {
		tagText,
		tagNameEnd: tagNameMatch[0].length,
		tagStart: line.from + openingBracket,
		quote,
		quoteStart,
	};
}

function replaceWithExpansion(
	view: EditorView,
	from: number,
	to: number,
	abbreviation: string,
	completion?: Parameters<typeof pickedCompletion.of>[0],
): boolean {
	const cursorMatch = getAbbreviationAtCursor(
		view.state,
		view.state.selection.main.head,
	);
	if (
		!cursorMatch ||
		cursorMatch.from !== from ||
		cursorMatch.abbreviation !== abbreviation
	) {
		return false;
	}

	const expansion = getEmmetExpansion(abbreviation);
	if (!expansion) return false;

	const annotations = completion
		? pickedCompletion.of(completion)
		: undefined;
	view.dispatch({
		changes: {
			from,
			to,
			insert: expansion.output,
		},
		selection: { anchor: from + expansion.cursorOffset },
		userEvent: 'input.complete',
		...(annotations ? { annotations } : {}),
	});
	return true;
}

function expandEmmetAtCursor(view: EditorView): boolean {
	const { main } = view.state.selection;
	if (!main.empty) return false;

	const match = getAbbreviationAtCursor(view.state, main.head);
	return match
		? replaceWithExpansion(
				view,
				match.from,
				main.head,
				match.abbreviation,
			)
		: false;
}

function emmetCompletionSource(context: CompletionContext) {
	const match = getAbbreviationAtCursor(context.state, context.pos);
	if (!match) return null;

	const expansion = getEmmetExpansion(match.abbreviation);
	if (!expansion) return null;

	return {
		from: match.from,
		filter: false,
		options: [
			{
				label: expansion.output.replace(/\s+/g, ' ').trim(),
				type: 'emmet',
				apply: (
					view: EditorView,
					completion: { label: string },
					from: number,
					to: number,
				) => {
					replaceWithExpansion(
						view,
						from,
						to,
						match.abbreviation,
						completion,
					);
				},
			},
		],
	};
}

function htmlAttributeCompletionSource(context: CompletionContext) {
	const tagContext = getOpenTagContext(context.state, context.pos);
	if (!tagContext || tagContext.quote) return null;

	const attributes = tagContext.tagText.slice(tagContext.tagNameEnd);
	const match = /(?:^|\s)([A-Za-z_:][\w:.-]*)$/.exec(attributes);
	if (!match) return null;
	const typedAttribute = match[1];
	if (!typedAttribute) return null;

	const prefix = typedAttribute.toLowerCase();
	const options = HTML_ATTRIBUTES.filter((attribute) =>
		attribute.startsWith(prefix),
	).map((attribute) => ({
		label: attribute,
		type: 'html-attribute',
		apply: (
			view: EditorView,
			completion: { label: string },
			from: number,
			to: number,
		) => {
			const currentTag = getOpenTagContext(
				view.state,
				view.state.selection.main.head,
			);
			if (!currentTag || currentTag.quote) return;

			view.dispatch({
				changes: { from, to, insert: `${completion.label}=""` },
				selection: { anchor: from + completion.label.length + 2 },
				annotations: pickedCompletion.of(completion),
				userEvent: 'input.complete',
			});
		},
	}));
	if (options.length === 0) return null;

	return {
		from: context.pos - typedAttribute.length,
		filter: false,
		options,
	};
}

function isStyleAttributeQuote(
	tagContext: OpenTagContext,
): tagContext is OpenTagContext & { quote: '"' | "'" } {
	if (!tagContext.quote || tagContext.quoteStart < 0) return false;
	const attributes = tagContext.tagText.slice(
		tagContext.tagNameEnd,
		tagContext.quoteStart,
	);
	return /(?:^|\s)style\s*=\s*$/i.test(attributes);
}

function cssPropertyCompletionSource(context: CompletionContext) {
	const tagContext = getOpenTagContext(context.state, context.pos);
	if (!tagContext || !isStyleAttributeQuote(tagContext)) return null;

	const valueStart = tagContext.tagStart + tagContext.quoteStart + 1;
	const valuePrefix = context.state.doc.sliceString(valueStart, context.pos);
	const match = /(?:^|;)\s*([A-Za-z-]+)$/.exec(valuePrefix);
	if (!match) return null;
	const typedProperty = match[1];
	if (!typedProperty) return null;

	const prefix = typedProperty.toLowerCase();
	const options = CSS_PROPERTIES.filter((property) =>
		property.startsWith(prefix),
	).map((property) => ({
		label: property,
		type: 'css-property',
		apply: (
			view: EditorView,
			completion: { label: string },
			from: number,
			to: number,
		) => {
			const currentTag = getOpenTagContext(
				view.state,
				view.state.selection.main.head,
			);
			if (!currentTag || !isStyleAttributeQuote(currentTag)) return;

			const line = view.state.doc.lineAt(to);
			const afterCursor = view.state.doc.sliceString(to, line.to);
			const quoteOffset = afterCursor.indexOf(currentTag.quote);
			const styleRemainder =
				quoteOffset < 0 ? afterCursor : afterCursor.slice(0, quoteOffset);
			const hasFollowingSemicolon = /^\s*;/.test(styleRemainder);
			const insertion = `${completion.label}: ${hasFollowingSemicolon ? '' : ';'}`;

			view.dispatch({
				changes: { from, to, insert: insertion },
				selection: { anchor: from + completion.label.length + 2 },
				annotations: pickedCompletion.of(completion),
				userEvent: 'input.complete',
			});
		},
	}));
	if (options.length === 0) return null;

	return {
		from: context.pos - typedProperty.length,
		filter: false,
		options,
	};
}

function acceptOrExpandEmmet(view: EditorView): boolean {
	const { main } = view.state.selection;
	if (!main.empty) return false;

	if (completionStatus(view.state) === 'active') {
		const completionType = selectedCompletion(view.state)?.type;
		if (
			completionType === 'emmet' ||
			completionType === 'html-attribute' ||
			completionType === 'css-property'
		) {
			return acceptCompletion(view);
		}
		return false;
	}
	return expandEmmetAtCursor(view);
}

function expandTagsOnEnter(view: EditorView): boolean {
	if (completionStatus(view.state) === 'active') {
		return acceptOrExpandEmmet(view);
	}
	if (expandEmmetAtCursor(view)) return true;
	return insertLineBetweenTags(view);
}

function insertLineBetweenTags(view: EditorView): boolean {
	const { main } = view.state.selection;
	if (!main.empty) return false;

	const line = view.state.doc.lineAt(main.head);
	const beforeCursor = view.state.doc.sliceString(line.from, main.head);
	const afterCursor = view.state.doc.sliceString(main.head, line.to);
	const openingMatch = /<([A-Za-z][\w:-]*)(?:\s[^<>]*)?>$/.exec(
		beforeCursor,
	);
	const closingMatch = /^<\/([A-Za-z][\w:-]*)\s*>/.exec(afterCursor);
	const openingTagName = openingMatch?.[1];
	const closingTagName = closingMatch?.[1];
	if (
		!openingMatch ||
		!closingMatch ||
		!openingTagName ||
		!closingTagName ||
		openingTagName.toLowerCase() !== closingTagName.toLowerCase() ||
		VOID_ELEMENTS.has(openingTagName.toLowerCase()) ||
		isSelfClosingTag(openingMatch[0].slice(0, -1))
	) {
		return false;
	}

	view.dispatch({
		changes: { from: main.head, insert: '\n\n' },
		selection: { anchor: main.head + 1 },
		userEvent: 'input',
	});
	return true;
}

function isSelfClosingTag(value: string): boolean {
	let quote = '';
	let lastUnquotedCharacter = '';
	for (const character of value) {
		if (quote) {
			if (character === quote) quote = '';
		} else if (character === '"' || character === "'") {
			quote = character;
		} else if (!/\s/.test(character)) {
			lastUnquotedCharacter = character;
		}
	}
	return !quote && lastUnquotedCharacter === '/';
}

function hasUnclosedQuote(value: string): boolean {
	let quote = '';
	for (const character of value) {
		if (quote) {
			if (character === quote) quote = '';
		} else if (character === '"' || character === "'") {
			quote = character;
		}
	}
	return Boolean(quote);
}

function handleTypedInput(
	view: EditorView,
	from: number,
	to: number,
	text: string,
): boolean {
	if (from !== to) return false;

	if (text === '"' || text === "'") {
		const nextCharacter = view.state.doc.sliceString(from, from + 1);
		if (nextCharacter === text) {
			view.dispatch({ selection: { anchor: from + 1 } });
			return true;
		}

		view.dispatch({
			changes: { from, insert: text + text },
			selection: { anchor: from + 1 },
			userEvent: 'input.type',
		});
		return true;
	}

	if (text !== '>') return false;

	const line = view.state.doc.lineAt(from);
	const beforeCursor = view.state.doc.sliceString(line.from, from);
	const tagStart = beforeCursor.lastIndexOf('<');
	if (tagStart < 0 || beforeCursor.lastIndexOf('>') > tagStart) return false;

	const openingTag = beforeCursor.slice(tagStart);
	const match = /^<([A-Za-z][\w:-]*)(?:\s[^<>]*)?$/.exec(openingTag);
	const tagName = match?.[1];
	if (
		!tagName ||
		hasUnclosedQuote(openingTag) ||
		isSelfClosingTag(openingTag) ||
		VOID_ELEMENTS.has(tagName.toLowerCase())
	) {
		return false;
	}

	view.dispatch({
		changes: { from, insert: `></${tagName}>` },
		selection: { anchor: from + 1 },
		userEvent: 'input.type',
	});
	return true;
}

const htmlHelperExtension = [
	EditorState.languageData.of(() => [
		{ autocomplete: emmetCompletionSource },
		{ autocomplete: htmlAttributeCompletionSource },
		{ autocomplete: cssPropertyCompletionSource },
	]),
	autocompletion({ activateOnTyping: true }),
	Prec.highest(
		keymap.of([
			{
				key: 'Tab',
				run: acceptOrExpandEmmet,
			},
			{
				key: 'Enter',
				run: expandTagsOnEnter,
			},
		]),
	),
	Prec.highest(EditorView.inputHandler.of(handleTypedInput)),
];

export default class HTMLHelperPlugin extends Plugin {
	onload(): void {
		this.registerEditorExtension(htmlHelperExtension);
	}
}

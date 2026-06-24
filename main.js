/*
 * Callout Autocomplete — Obsidian Plugin v1.2.0
 * Uses Obsidian's native EditorSuggest API — no CodeMirror internals needed.
 *
 * Automatically discovers callouts from enabled CSS snippets + built-in types.
 * Works at any blockquote nesting depth: >, >>, >>>, etc.
 */

'use strict';

const { Plugin, EditorSuggest } = require('obsidian');

// ─── Built-in Obsidian callouts ───────────────────────────────────────────────
const BUILTIN_CALLOUTS = [
  { name: "note",      rgb: "68,138,255",  label: "Note" },
  { name: "abstract",  rgb: "0,176,255",   label: "Abstract" },
  { name: "summary",   rgb: "0,176,255",   label: "Summary" },
  { name: "tldr",      rgb: "0,176,255",   label: "TL;DR" },
  { name: "info",      rgb: "0,184,212",   label: "Info" },
  { name: "todo",      rgb: "0,184,212",   label: "Todo" },
  { name: "tip",       rgb: "0,191,165",   label: "Tip" },
  { name: "hint",      rgb: "0,191,165",   label: "Hint" },
  { name: "important", rgb: "0,191,165",   label: "Important" },
  { name: "success",   rgb: "0,200,83",    label: "Success" },
  { name: "check",     rgb: "0,200,83",    label: "Check" },
  { name: "done",      rgb: "0,200,83",    label: "Done" },
  { name: "question",  rgb: "100,221,23",  label: "Question" },
  { name: "help",      rgb: "100,221,23",  label: "Help" },
  { name: "faq",       rgb: "100,221,23",  label: "FAQ" },
  { name: "warning",   rgb: "255,145,0",   label: "Warning" },
  { name: "caution",   rgb: "255,145,0",   label: "Caution" },
  { name: "attention", rgb: "255,145,0",   label: "Attention" },
  { name: "failure",   rgb: "255,82,82",   label: "Failure" },
  { name: "fail",      rgb: "255,82,82",   label: "Fail" },
  { name: "missing",   rgb: "255,82,82",   label: "Missing" },
  { name: "danger",    rgb: "255,23,68",   label: "Danger" },
  { name: "error",     rgb: "255,23,68",   label: "Error" },
  { name: "bug",       rgb: "245,0,87",    label: "Bug" },
  { name: "example",   rgb: "124,77,255",  label: "Example" },
  { name: "quote",     rgb: "158,158,158", label: "Quote" },
  { name: "cite",      rgb: "158,158,158", label: "Cite" },
];

// ─── CSS snippet parser ───────────────────────────────────────────────────────
function parseSnippetCSS(css) {
  const results = [];
  const blockRegex = /\.callout\[data-callout="([^"]+)"\]\s*\{([^}]+)\}/g;
  let match;
  while ((match = blockRegex.exec(css)) !== null) {
    const name = match[1];
    const body = match[2];
    const colorMatch = body.match(/--callout-color\s*:\s*(\d+),\s*(\d+),\s*(\d+)/);
    const rgb = colorMatch ? `${colorMatch[1]},${colorMatch[2]},${colorMatch[3]}` : "158,158,158";
    const parts = name.split('-');
    const label = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' · ');
    results.push({ name, rgb, label });
  }
  return results;
}

// ─── EditorSuggest subclass ───────────────────────────────────────────────────
class CalloutSuggest extends EditorSuggest {
  constructor(app, callouts) {
    super(app);
    this.callouts = callouts;
  }

  // Called on every keypress — return a context object if we should show suggestions,
  // or null to stay hidden.
  onTrigger(cursor, editor, file) {
    const line = editor.getLine(cursor.line);
    const textUpToCursor = line.slice(0, cursor.ch);

    // Match any nesting depth of > followed by [! and optional partial name
    // Cursor must be right after [! or right after the partial name (before ] or +/-)
    const match = textUpToCursor.match(/^>+(?:\s*>)*\s*\[!([a-zA-Z0-9-]*)$/);
    if (!match) return null;

    const typed = match[1];
    const start = cursor.ch - typed.length;

    return {
      start: { line: cursor.line, ch: start },
      end:   { line: cursor.line, ch: cursor.ch },
      query: typed,
    };
  }

  // Return filtered list of callouts based on what's been typed
  getSuggestions(context) {
    const query = context.query.toLowerCase();
    if (!query) return this.callouts;

    const prefix = this.callouts.filter(c => c.name.startsWith(query));
    const sub    = this.callouts.filter(c => !c.name.startsWith(query) && c.name.includes(query));
    return [...prefix, ...sub];
  }

  // Render each row in the suggestion dropdown
  renderSuggestion(callout, el) {
    el.addClass('callout-ac-item');
    el.innerHTML = `
      <span class="callout-ac-swatch" style="background:rgb(${callout.rgb})"></span>
      <span class="callout-ac-name">${callout.name}</span>
      <span class="callout-ac-badge">${callout.source === 'custom' ? 'custom' : 'built-in'}</span>
      <span class="callout-ac-label">${callout.label}</span>
    `;
  }

  // Insert the selected callout name when user picks one
  selectSuggestion(callout, evt) {
    const { start, end } = this.context;
    this.context.editor.replaceRange(callout.name, start, end);
  }
}

// ─── Plugin ───────────────────────────────────────────────────────────────────
class CalloutAutocompletePlugin extends Plugin {

  async onload() {
    // Inject styles
    this.styleEl = document.createElement('style');
    this.styleEl.textContent = `
      .callout-ac-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 2px 4px;
      }
      .callout-ac-swatch {
        width: 12px;
        height: 12px;
        border-radius: 3px;
        flex-shrink: 0;
        border: 1px solid rgba(0,0,0,0.15);
      }
      .callout-ac-name {
        font-family: var(--font-monospace);
        font-size: 13px;
        color: var(--text-normal);
      }
      .callout-ac-badge {
        font-size: 10px;
        color: var(--text-faint);
        background: var(--background-modifier-hover);
        border-radius: 3px;
        padding: 1px 5px;
      }
      .callout-ac-label {
        font-size: 12px;
        color: var(--text-muted);
        margin-left: auto;
        padding-left: 12px;
      }
    `;
    document.head.appendChild(this.styleEl);

    // Discover callouts then register the suggester
    const callouts = await this.discoverCallouts();
    this.registerEditorSuggest(new CalloutSuggest(this.app, callouts));

    console.log(`[Callout Autocomplete] Loaded — ${callouts.length} callouts (${callouts.filter(c => c.source === 'custom').length} custom, ${callouts.filter(c => c.source === 'builtin').length} built-in)`);
  }

  onunload() {
    if (this.styleEl) this.styleEl.remove();
  }

  async discoverCallouts() {
    const callouts = [];
    const seen = new Set();

    // 1. Parse enabled CSS snippets
    try {
      const snippetsFolder = `${this.app.vault.configDir}/snippets`;
      const files = await this.app.vault.adapter.list(snippetsFolder);

      const enabledSnippets = new Set(
        Object.entries(this.app.customCss?.enabledSnippets ?? {})
          .filter(([, enabled]) => enabled)
          .map(([name]) => name)
      );

      for (const filePath of (files.files || [])) {
        if (!filePath.endsWith('.css')) continue;
        const snippetName = filePath.split('/').pop().replace('.css', '');
        if (enabledSnippets.size > 0 && !enabledSnippets.has(snippetName)) continue;

        try {
          const css = await this.app.vault.adapter.read(filePath);
          for (const c of parseSnippetCSS(css)) {
            if (!seen.has(c.name)) {
              seen.add(c.name);
              callouts.push({ ...c, source: 'custom' });
            }
          }
        } catch (e) { /* skip unreadable files */ }
      }
    } catch (e) {
      console.warn('[Callout Autocomplete] Could not read snippets:', e);
    }

    // 2. Add built-ins
    for (const c of BUILTIN_CALLOUTS) {
      if (!seen.has(c.name)) {
        seen.add(c.name);
        callouts.push({ ...c, source: 'builtin' });
      }
    }

    return callouts;
  }
}

module.exports = CalloutAutocompletePlugin;
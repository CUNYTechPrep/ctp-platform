"use client";

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { useEffect, useId, useRef } from "react";

import { RUNNER_LANGUAGE_LABELS, RUNNER_LANGUAGES, type RunnerLanguage } from "@/lib/runner/protocol";
import { cn } from "@/lib/utils";

// Syntax colours come from tokens that already pass contrast on the page background in both themes.
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword], color: "var(--primary)", fontWeight: "600" },
  { tag: [t.string, t.special(t.string)], color: "var(--success)" },
  { tag: [t.number, t.bool, t.null, t.typeName, t.className], color: "var(--info)" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--muted-foreground)", fontStyle: "italic" },
]);

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--background)", color: "var(--foreground)", fontSize: "14px" },
  ".cm-scroller": { fontFamily: "var(--font-mono-stack)", lineHeight: "20px" },
  ".cm-content": { caretColor: "var(--foreground)", padding: "8px 0" },
  ".cm-gutters": { backgroundColor: "var(--muted)", color: "var(--muted-foreground)", border: "none", borderRight: "1px solid var(--border)" },
  ".cm-activeLine": { backgroundColor: "transparent" },
  ".cm-activeLineGutter": { backgroundColor: "var(--secondary)", color: "var(--secondary-foreground)", fontWeight: "600" },
  "&.cm-focused": { outline: "2px solid var(--ring)", outlineOffset: "-2px" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "color-mix(in srgb, var(--primary) 25%, transparent) !important" },
  ".cm-matchingBracket": { backgroundColor: "color-mix(in srgb, var(--success) 25%, transparent)", outline: "1px solid var(--success)" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
});

const languageExtensions: Record<RunnerLanguage, Extension> = {
  typescript: [javascript({ typescript: true }), indentUnit.of("  ")],
  python: [python(), indentUnit.of("    ")],
};

/** CodeMirror scrolls by itself, and doesn't know when a note covers the bottom of the page (save-note.tsx). */
function keepClear(view: EditorView) {
  const covered = parseFloat(document.documentElement.style.scrollPaddingBottom);
  if (!covered || !view.hasFocus) return;
  // After its own scrolling, which waits for the next frame too.
  requestAnimationFrame(() => {
    const over = (view.coordsAtPos(view.state.selection.main.head)?.bottom ?? 0) - (window.innerHeight - covered);
    if (over > 0) window.scrollBy(0, over);
  });
}

/** Turning it in late closes the box while it's open, so this part can change. */
const canType = new Compartment();

export type CodeDrafts = Record<RunnerLanguage, string>;

export type CodeEditorProps = {
  /** One draft per language, so switching never erases work. Read when the editor is made; after that the editor owns the text. */
  initialDrafts: CodeDrafts;
  language: RunnerLanguage;
  onLanguageChange?: (language: RunnerLanguage) => void;
  onChange?: (code: string, language: RunnerLanguage) => void;
  /** Both, unless the question is in one of them. */
  languages?: readonly RunnerLanguage[];
  readOnly?: boolean;
  label?: string;
  className?: string;
};

/** The code box: CodeMirror on CTP tokens, with TypeScript and Python side by side above it. */
export function CodeEditor({ initialDrafts, language, onLanguageChange, onChange, languages = RUNNER_LANGUAGES, readOnly = false, label = "Your code", className }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Each language keeps its whole editor state, so undo and the cursor come back too.
  const states = useRef<Partial<Record<RunnerLanguage, EditorState>>>({});
  const shown = useRef(language);
  const changed = useRef(onChange);
  const labelId = useId();
  const helpId = useId();

  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const makeState = (forLanguage: RunnerLanguage) =>
      EditorState.create({
        doc: initialDrafts[forLanguage],
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightActiveLine(),
          syntaxHighlighting(highlight),
          // Tab indents. CodeMirror lets the next Tab leave the box after Escape.
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          languageExtensions[forLanguage],
          theme,
          canType.of(EditorState.readOnly.of(readOnly)),
          EditorView.contentAttributes.of({ tabindex: "0", "aria-labelledby": labelId, "aria-describedby": helpId }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changed.current?.(update.state.doc.toString(), forLanguage);
            if (update.docChanged || update.selectionSet) keepClear(update.view);
          }),
        ],
      });
    for (const each of RUNNER_LANGUAGES) states.current[each] = makeState(each);
    const editor = new EditorView({ parent: host.current!, state: states.current[shown.current] });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
    // The editor owns its text once it is made. To load other drafts, give it a new key.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!view.current || shown.current === language) return;
    states.current[shown.current] = view.current.state;
    shown.current = language;
    view.current.setState(states.current[language]!);
  }, [language]);

  useEffect(() => {
    const effects = canType.reconfigure(EditorState.readOnly.of(readOnly));
    for (const each of RUNNER_LANGUAGES) if (each !== shown.current) states.current[each] = states.current[each]!.update({ effects }).state;
    view.current?.dispatch({ effects });
  }, [readOnly]);

  return (
    <div className={cn("grid min-w-0 gap-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={labelId} className="text-sm font-semibold">
          {label}
        </span>
        {languages.length === 1 && <span className="text-sm text-muted-foreground">{RUNNER_LANGUAGE_LABELS[languages[0]!]}</span>}
        <div role="group" aria-label="Language" className={cn("inline-flex rounded-md bg-muted p-1", languages.length === 1 && "hidden")}>
          {languages.map((each) => (
            <button
              key={each}
              type="button"
              data-language={each}
              aria-pressed={language === each}
              onClick={() => onLanguageChange?.(each)}
              className={cn(
                "rounded-sm px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                language === each ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {RUNNER_LANGUAGE_LABELS[each]}
            </button>
          ))}
        </div>
      </div>
      <div ref={host} className="overflow-hidden rounded-lg border [&_.cm-editor]:min-h-48 [&_.cm-scroller]:max-h-[32rem]" />
      <p id={helpId} className="text-xs text-muted-foreground">
        {readOnly ? "This code can be read and run, but not changed." : `${languages.length > 1 ? "Either language is fine. " : ""}Tab indents, so press Esc and then Tab to leave the code box.`}
      </p>
    </div>
  );
}

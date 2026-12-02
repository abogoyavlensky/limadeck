import { useEffect, useRef } from "react";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { type Diagnostic, lintGutter, setDiagnostics } from "@codemirror/lint";
import { EditorState } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { yamlErrorPosition } from "@/lib/format";

const highlight = HighlightStyle.define([
  { tag: tags.comment, color: "#8A8A93", fontStyle: "italic" },
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: "#1D4E89" },
  { tag: [tags.string, tags.special(tags.string)], color: "#2E6F1E" },
  { tag: [tags.number, tags.bool, tags.null], color: "#9A3412" },
  { tag: [tags.keyword, tags.meta], color: "#5B5B63" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "12.5px", backgroundColor: "#FFFFFF" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.65" },
  ".cm-gutters": { backgroundColor: "#FAFAFA", borderRight: "1px solid #EFEFF1", color: "#8A8A93" },
  ".cm-activeLine": { backgroundColor: "#F7F7F8" },
  "&.cm-focused": { outline: "none" },
  ".cm-content": { caretColor: "#18181B" },
});

export function YamlEditor({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightActiveLine(),
          yaml(),
          syntaxHighlighting(highlight),
          lintGutter(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorState.tabSize.of(2),
          theme,
          EditorView.contentAttributes.of({ "aria-label": "lima.yaml" }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // The editor owns its document after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const diagnostics: Diagnostic[] = [];
    if (error) {
      const pos = yamlErrorPosition(error);
      const lineNo = Math.min(Math.max(pos?.line ?? 1, 1), v.state.doc.lines);
      const line = v.state.doc.line(lineNo);
      diagnostics.push({ from: line.from, to: Math.max(line.to, line.from), severity: "error", message: error });
    }
    v.dispatch(setDiagnostics(v.state, diagnostics));
  }, [error]);

  return <div ref={host} className="selectable h-full min-h-0 overflow-hidden" />;
}

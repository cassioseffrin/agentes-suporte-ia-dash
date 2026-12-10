"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  EditNote as NotesIcon,
  Edit as EditIcon,
  Add as AddIcon,
  FormatBold as BoldIcon,
  FormatItalic as ItalicIcon,
  StrikethroughS as StrikeIcon,
  Title as HeadingIcon,
  FormatListBulleted as BulletIcon,
  FormatListNumbered as NumberedIcon,
  CheckBoxOutlined as CheckIcon,
  FormatQuote as QuoteIcon,
  Code as CodeIcon,
  Link as LinkIcon,
  HorizontalRule as RuleIcon,
} from "@mui/icons-material";
import type { SvgIconComponent } from "@mui/icons-material";
import { useI18n, type TranslationKey } from "../i18n/I18nContext";
import { useAuditor } from "../context/AuditorContext";

const API = process.env.NEXT_PUBLIC_API_URL || "https://assistant.arpasistemas.com.br";
const API_KEY = process.env.NEXT_PUBLIC_BACKEND_API_KEY || "";

type Tool =
  | { kind: "wrap"; before: string; after: string; placeholder: string }
  | { kind: "line"; prefix: string | ((i: number) => string) }
  | { kind: "block"; text: string };

const TOOLS: { key: string; icon: SvgIconComponent; tool: Tool; shortcut?: string }[] = [
  { key: "bold", icon: BoldIcon, tool: { kind: "wrap", before: "**", after: "**", placeholder: "texto" }, shortcut: "b" },
  { key: "italic", icon: ItalicIcon, tool: { kind: "wrap", before: "_", after: "_", placeholder: "texto" }, shortcut: "i" },
  { key: "strike", icon: StrikeIcon, tool: { kind: "wrap", before: "~~", after: "~~", placeholder: "texto" } },
  { key: "heading", icon: HeadingIcon, tool: { kind: "line", prefix: "### " } },
  { key: "bullet", icon: BulletIcon, tool: { kind: "line", prefix: "- " } },
  { key: "numbered", icon: NumberedIcon, tool: { kind: "line", prefix: (i) => `${i + 1}. ` } },
  { key: "checklist", icon: CheckIcon, tool: { kind: "line", prefix: "- [ ] " } },
  { key: "quote", icon: QuoteIcon, tool: { kind: "line", prefix: "> " } },
  { key: "code", icon: CodeIcon, tool: { kind: "wrap", before: "`", after: "`", placeholder: "código" } },
  { key: "link", icon: LinkIcon, tool: { kind: "wrap", before: "[", after: "](https://)", placeholder: "link" }, shortcut: "k" },
  { key: "rule", icon: RuleIcon, tool: { kind: "block", text: "\n---\n" } },
];

interface Props {
  oportunidadeId: number;
  notas: string | null;
  /** Texto pronto do "editado por / quando" (vazio quando nunca houve nota) */
  meta: string;
  onSaved: (op: Record<string, unknown>) => void;
}

export default function OpportunityNotes({ oportunidadeId, notas, meta, onSaved }: Props) {
  const { t } = useI18n();
  const { auditor } = useAuditor();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [draft, setDraft] = useState(notas || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Fora da edição, acompanha as notas que chegam pelo SSE (outros vendedores)
  useEffect(() => {
    if (!editing) setDraft(notas || "");
  }, [notas, editing]);

  useEffect(() => {
    if (editing && tab === "write") taRef.current?.focus();
  }, [editing, tab]);

  const dirty = draft.trim() !== (notas || "").trim();

  const start = () => {
    setDraft(notas || "");
    setTab("write");
    setError("");
    setEditing(true);
  };

  const cancel = () => {
    if (dirty && !window.confirm(t("commercial.notes.discardConfirm"))) return;
    setEditing(false);
    setDraft(notas || "");
    setError("");
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API}/comercial/oportunidades/${oportunidadeId}/notas`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ notas: draft, auditor_id: auditor?.id ?? null }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      onSaved(data.oportunidade);
      setEditing(false);
    } catch (e) {
      console.error("[Comercial] erro ao salvar notas:", e);
      setError(t("commercial.notes.saveError"));
    } finally {
      setSaving(false);
    }
  };

  /** Substitui a seleção mantendo o desfazer (Ctrl+Z) nativo quando possível. */
  const replaceRange = (ta: HTMLTextAreaElement, start: number, end: number, text: string, selStart: number, selEnd: number) => {
    ta.focus();
    ta.setSelectionRange(start, end);
    const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
    if (!ok) {
      const v = ta.value;
      setDraft(v.slice(0, start) + text + v.slice(end));
    }
    requestAnimationFrame(() => ta.setSelectionRange(selStart, selEnd));
  };

  const apply = (tool: Tool) => {
    const ta = taRef.current;
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e, value: v } = ta;
    if (tool.kind === "wrap") {
      const sel = v.slice(s, e) || tool.placeholder;
      const text = tool.before + sel + tool.after;
      replaceRange(ta, s, e, text, s + tool.before.length, s + tool.before.length + sel.length);
    } else if (tool.kind === "line") {
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const nl = v.indexOf("\n", e);
      const lineEnd = nl === -1 ? v.length : nl;
      const lines = v.slice(lineStart, lineEnd).split("\n");
      const text = lines.map((l, i) => (typeof tool.prefix === "function" ? tool.prefix(i) : tool.prefix) + l).join("\n");
      replaceRange(ta, lineStart, lineEnd, text, lineStart + text.length, lineStart + text.length);
    } else {
      replaceRange(ta, s, e, tool.text, s + tool.text.length, s + tool.text.length);
    }
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === "s") {
      ev.preventDefault();
      save();
      return;
    }
    if (mod && ev.key === "Enter") {
      ev.preventDefault();
      save();
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      cancel();
      return;
    }
    if (mod) {
      const tool = TOOLS.find((x) => x.shortcut === ev.key.toLowerCase());
      if (tool) {
        ev.preventDefault();
        apply(tool.tool);
        return;
      }
    }
    // Enter numa linha de lista continua a lista
    if (ev.key === "Enter" && !ev.shiftKey && !mod) {
      const ta = ev.currentTarget;
      const { selectionStart: s, selectionEnd: e, value: v } = ta;
      if (s !== e) return;
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const line = v.slice(lineStart, s);
      const m = line.match(/^(\s*)(- \[[ xX]\] |[-*] |(\d+)\. |> )(.*)$/);
      if (!m) return;
      ev.preventDefault();
      if (!m[4].trim()) {
        // Item vazio: encerra a lista
        replaceRange(ta, lineStart, s, "", lineStart, lineStart);
        return;
      }
      const marker = m[3] ? `${Number(m[3]) + 1}. ` : m[2].startsWith("- [") ? "- [ ] " : m[2];
      const text = "\n" + m[1] + marker;
      replaceRange(ta, s, s, text, s + text.length, s + text.length);
    }
  };

  // ── Visualização (fora da edição) ──
  if (!editing) {
    if (!notas) {
      return (
        <button
          onClick={start}
          style={{
            display: "flex", alignItems: "center", gap: 6, width: "100%", marginBottom: 14, padding: "10px 12px",
            background: "transparent", border: "1px dashed var(--border-light)", borderRadius: "var(--radius-sm)",
            color: "var(--text-muted)", fontSize: 13, cursor: "pointer", fontFamily: "Inter, sans-serif", textAlign: "left",
          }}
        >
          <AddIcon sx={{ fontSize: 16 }} /> {t("commercial.notes.add")}
        </button>
      );
    }
    return (
      <div style={{ marginBottom: 14, border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", background: "rgba(255,255,255,0.02)" }}>
        <NotesHeader meta={meta}>
          <button onClick={start} style={ghostBtn} title={t("commercial.notes.edit")}>
            <EditIcon sx={{ fontSize: 14 }} /> {t("commercial.notes.edit")}
          </button>
        </NotesHeader>
        <div
          className="md-notes"
          onDoubleClick={start}
          style={{ padding: "10px 14px", maxHeight: 320, overflowY: "auto" }}
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{notas}</ReactMarkdown>
        </div>
      </div>
    );
  }

  // ── Edição ──
  return (
    <div style={{ marginBottom: 14, border: "1px solid var(--accent)", borderRadius: "var(--radius-sm)", background: "var(--bg-base)", boxShadow: "0 0 0 3px var(--accent-light)" }}>
      <NotesHeader meta={dirty ? t("commercial.notes.unsaved") : meta}>
        {(["write", "preview"] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            style={{ ...ghostBtn, background: tab === k ? "var(--bg-hover)" : "transparent", color: tab === k ? "var(--text-primary)" : "var(--text-muted)" }}
          >
            {t(`commercial.notes.${k}` as TranslationKey)}
          </button>
        ))}
      </NotesHeader>

      {tab === "write" ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 2, padding: "4px 8px", borderBottom: "1px solid var(--border)" }}>
            {TOOLS.map(({ key, icon: Icon, tool, shortcut }) => (
              <button
                key={key}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => apply(tool)}
                title={t(`commercial.notes.tools.${key}` as TranslationKey) + (shortcut ? ` (Ctrl+${shortcut.toUpperCase()})` : "")}
                style={{
                  width: 30, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
                  background: "transparent", border: "none", borderRadius: 6, color: "var(--text-secondary)", cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <Icon sx={{ fontSize: 18 }} />
              </button>
            ))}
          </div>
          <textarea
            ref={taRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("commercial.notes.placeholder")}
            spellCheck
            style={{
              display: "block", width: "100%", minHeight: 220, resize: "vertical", padding: "12px 14px",
              background: "transparent", border: "none", outline: "none", color: "var(--text-primary)",
              fontSize: 13, lineHeight: 1.6, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          />
        </>
      ) : (
        <div className="md-notes" style={{ minHeight: 220, maxHeight: 480, overflowY: "auto", padding: "12px 14px" }}>
          {draft.trim()
            ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{draft}</ReactMarkdown>
            : <span style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("commercial.notes.emptyPreview")}</span>}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, color: error ? "#fca5a5" : "var(--text-muted)" }}>{error || t("commercial.notes.hint")}</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button onClick={cancel} disabled={saving} style={{ ...actionBtn, background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            {t("commercial.notes.cancel")}
          </button>
          <button
            onClick={save}
            disabled={saving || !dirty}
            style={{ ...actionBtn, background: "var(--accent)", color: "#fff", border: "1px solid var(--accent)", opacity: saving || !dirty ? 0.5 : 1, cursor: saving ? "wait" : !dirty ? "default" : "pointer" }}
          >
            {saving ? t("commercial.notes.saving") : t("commercial.notes.save")}
          </button>
        </div>
      </div>
    </div>
  );
}

function NotesHeader({ meta, children }: { meta: string; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
      <NotesIcon sx={{ fontSize: 18, color: "var(--text-muted)" }} />
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>{t("commercial.notes.title")}</span>
      {meta && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>· {meta}</span>}
      <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>{children}</div>
    </div>
  );
}

const ghostBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 6, fontSize: 12,
  background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", fontFamily: "Inter, sans-serif",
};

const actionBtn: React.CSSProperties = {
  padding: "6px 14px", borderRadius: "var(--radius-sm)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "Inter, sans-serif",
};

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Search as SearchIcon,
  TrendingUp as TrendingIcon,
  OpenInNew as OpenIcon,
  Forum as ForumIcon,
  Refresh as RefreshIcon,
  Person as PersonIcon,
  SmartToy as AgentIcon,
  FormatQuote as QuoteIcon,
  Lightbulb as IdeaIcon,
  Circle as CircleIcon,
} from "@mui/icons-material";
import { useI18n, type TranslationKey } from "../../i18n/I18nContext";
import { useAuditor, podeVerComercial } from "../../context/AuditorContext";
import { useNotification } from "../../context/NotificationContext";
import OpportunityNotes from "../../components/OpportunityNotes";

const API = process.env.NEXT_PUBLIC_API_URL || "https://assistant.arpasistemas.com.br";
const API_KEY = process.env.NEXT_PUBLIC_BACKEND_API_KEY || "";

const SINAL_KEYS = ["dor_relatada", "interesse_compra", "pedido_recurso_ausente"];

type Status = "nova" | "em_atendimento" | "convertida" | "descartada";
const STATUSES: Status[] = ["nova", "em_atendimento", "convertida", "descartada"];

const STATUS_COLOR: Record<Status, string> = {
  nova: "#f59e0b",
  em_atendimento: "#3b82f6",
  convertida: "#10b981",
  descartada: "#94a3b8",
};

interface Oportunidade {
  id: number;
  thread_id: string;
  produto_id: string;
  produto_nome: string | null;
  produto_url: string | null;
  motivo: string | null;
  trecho: string | null;
  confianca: number | null;
  /** dor_relatada | interesse_compra | pedido_recurso_ausente (null nas oportunidades antigas) */
  sinal: string | null;
  status: Status;
  auditor_id: number | null;
  auditor_name: string | null;
  auditor_nickname: string | null;
  created_at: string | null;
  updated_at: string | null;
  subject: string | null;
  user_name: string | null;
  user_email: string | null;
  razao_social: string | null;
  agent_title: string | null;
  /** Notas do vendedor em Markdown */
  notas: string | null;
  notas_updated_at: string | null;
  notas_auditor_name: string | null;
}

interface ListResponse {
  oportunidades: Oportunidade[];
  total: number;
  page: number;
  pages: number;
  contagem: Partial<Record<Status, number>>;
}

type I18n = ReturnType<typeof useI18n>;

function timeAgo(iso: string | null, t: I18n["t"]): string {
  if (!iso) return "—";
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  const diffH = Math.floor(diffMin / 60);
  const diffD = Math.floor(diffH / 24);
  if (diffD > 0) return t("common.timeAgo.days", { n: diffD });
  if (diffH > 0) return t("common.timeAgo.hours", { n: diffH });
  if (diffMin > 0) return t("common.timeAgo.minutes", { n: diffMin });
  return t("common.timeAgo.now");
}

export default function ComercialPage() {
  const { t, formatDateTime } = useI18n();
  const { auditor } = useAuditor();
  const { subscribeOpportunities, clearUnseenOpportunities } = useNotification();

  const [items, setItems] = useState<Oportunidade[]>([]);
  const [contagem, setContagem] = useState<Partial<Record<Status, number>>>({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status | "">("nova");
  const [search, setSearch] = useState("");
  const [highlight, setHighlight] = useState<Set<number>>(new Set());
  const [busyId, setBusyId] = useState<number | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Filtros atuais acessíveis no handler do SSE
  const filterRef = useRef({ statusFilter, search, page });
  const itemsRef = useRef<Oportunidade[]>([]);
  useEffect(() => {
    filterRef.current = { statusFilter, search, page };
    itemsRef.current = items;
  }, [statusFilter, search, page, items]);

  const fetchList = useCallback(async (p: number, st: Status | "", q: string) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(p), limit: "20" });
      if (st) params.set("status", st);
      if (q.trim()) params.set("search", q.trim());
      const res = await fetch(`${API}/comercial/oportunidades?${params}`, {
        headers: { Authorization: `Bearer ${API_KEY}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ListResponse = await res.json();
      setItems(data.oportunidades);
      setTotal(data.total);
      setPages(data.pages);
      setPage(data.page);
      setContagem(data.contagem || {});
    } catch (e) {
      console.error("[Comercial] erro ao listar:", e);
      setError(t("commercial.loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    clearUnseenOpportunities();
    fetchList(1, statusFilter, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  // Eventos SSE: nova oportunidade entra no topo; atualizações substituem o card
  useEffect(() => subscribeOpportunities((ev) => {
    const op = ev.oportunidade as unknown as Oportunidade;
    const { statusFilter: st, search: q, page: p } = filterRef.current;

    if (ev.type === "new_opportunity") {
      clearUnseenOpportunities();
      setContagem((c) => ({ ...c, nova: (c.nova || 0) + 1 }));
      const matches = (!st || st === "nova") && !q.trim() && p === 1;
      if (!matches) return;
      setItems((prev) => (prev.some((i) => i.id === op.id) ? prev : [op, ...prev].slice(0, 20)));
      setTotal((n) => n + 1);
      setHighlight((h) => new Set(h).add(op.id));
      setTimeout(() => setHighlight((h) => {
        const n = new Set(h);
        n.delete(op.id);
        return n;
      }), 8000);
    } else {
      const old = itemsRef.current.find((i) => i.id === op.id);
      if (!old) {
        // Card fora da página atual: recarrega só as contagens/lista
        fetchList(p, st, q);
        return;
      }
      if (old.status !== op.status) {
        setContagem((c) => ({
          ...c,
          [old.status]: Math.max(0, (c[old.status] || 0) - 1),
          [op.status]: (c[op.status] || 0) + 1,
        }));
      }
      setItems((prev) =>
        st && op.status !== st
          ? prev.filter((i) => i.id !== op.id)
          : prev.map((i) => (i.id === op.id ? { ...i, ...op } : i))
      );
    }
  }), [subscribeOpportunities, clearUnseenOpportunities, fetchList]);

  const handleSearch = (v: string) => {
    setSearch(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => fetchList(1, statusFilter, v), 400);
  };

  const updateStatus = async (op: Oportunidade, status: Status) => {
    setBusyId(op.id);
    try {
      const res = await fetch(`${API}/comercial/oportunidades/${op.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status, auditor_id: status === "em_atendimento" ? auditor?.id ?? null : null }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // A lista é atualizada pelo evento SSE opportunity_updated (também para os outros vendedores)
    } catch (e) {
      console.error("[Comercial] erro ao atualizar:", e);
      alertError();
    } finally {
      setBusyId(null);
    }
  };

  const alertError = () => setError(t("commercial.updateError"));

  if (auditor && !podeVerComercial(auditor)) {
    return (
      <div style={{ maxWidth: 700, padding: 24, border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg-surface)" }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{t("commercial.title")}</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>{t("commercial.noAccess")}</p>
      </div>
    );
  }

  const totalAll = STATUSES.reduce((s, k) => s + (contagem[k] || 0), 0);

  return (
    <div style={{ animation: "fadeIn 0.3s ease", maxWidth: 1000 }}>
      {/* Header */}
      <div style={{ marginBottom: 24, display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 4, display: "flex", alignItems: "center", gap: 10 }}>
            <TrendingIcon sx={{ color: "var(--accent)" }} />
            {t("commercial.title")}
            <span
              style={{
                fontSize: 11, fontWeight: 600, color: "var(--success)", display: "inline-flex", alignItems: "center", gap: 5,
                padding: "3px 8px", borderRadius: 999, background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.25)",
              }}
            >
              <CircleIcon sx={{ fontSize: 8, animation: "pulse-glow 2s infinite", borderRadius: "50%" }} />
              {t("commercial.live")}
            </span>
          </h1>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>{t("commercial.subtitle")}</p>
        </div>
        <button
          onClick={() => fetchList(page, statusFilter, search)}
          title={t("common.refresh")}
          style={{
            background: "var(--bg-surface)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)",
            color: "var(--text-secondary)", padding: 8, cursor: "pointer", display: "flex",
          }}
        >
          <RefreshIcon sx={{ fontSize: 18 }} />
        </button>
      </div>

      {/* Status tabs com contagem */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {([
          ...STATUSES.map((s) => [s, t(`commercial.status.${s}` as TranslationKey), contagem[s] || 0, STATUS_COLOR[s]] as const),
          ["", t("commercial.all"), totalAll, "var(--accent)"] as const,
        ]).map(([key, label, count, color]) => {
          const active = statusFilter === key;
          return (
            <button
              key={key || "all"}
              onClick={() => setStatusFilter(key as Status | "")}
              style={{
                display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderRadius: "var(--radius-sm)",
                cursor: "pointer", fontSize: 13, fontWeight: 600, fontFamily: "Inter, sans-serif",
                background: active ? `${color}22` : "var(--bg-surface)",
                border: `1px solid ${active ? color : "var(--border)"}`,
                color: active ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
              {label}
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Busca */}
      <div
        style={{
          display: "flex", alignItems: "center", gap: 8, background: "var(--bg-surface)", border: "1px solid var(--border)",
          borderRadius: "var(--radius-sm)", padding: "8px 12px", marginBottom: 20,
        }}
      >
        <SearchIcon sx={{ fontSize: 18, color: "var(--text-muted)" }} />
        <input
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder={t("commercial.searchPlaceholder")}
          style={{ background: "none", border: "none", outline: "none", color: "var(--text-primary)", fontSize: 13, width: "100%", fontFamily: "Inter, sans-serif" }}
        />
      </div>

      {error && (
        <div style={{ marginBottom: 16, padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#fca5a5", fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Lista */}
      {loading && items.length === 0 ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><div className="spinner" /></div>
      ) : items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 24px", border: "1px dashed var(--border)", borderRadius: "var(--radius)", color: "var(--text-muted)" }}>
          <IdeaIcon sx={{ fontSize: 36, mb: 1, color: "var(--text-muted)" }} />
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-secondary)" }}>{t("commercial.empty")}</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{t("commercial.emptyHint")}</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {items.map((op) => (
            <OpportunityCard
              key={op.id}
              op={op}
              highlighted={highlight.has(op.id)}
              busy={busyId === op.id}
              onStatus={(s) => updateStatus(op, s)}
              onNotesSaved={(saved) => setItems((prev) => prev.map((i) => (i.id === saved.id ? { ...i, ...saved } : i)))}
              t={t}
              formatDateTime={formatDateTime}
            />
          ))}
        </div>
      )}

      {/* Paginação */}
      {pages > 1 && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, marginTop: 20, fontSize: 13, color: "var(--text-secondary)" }}>
          <PageButton disabled={page <= 1} onClick={() => fetchList(page - 1, statusFilter, search)}>‹</PageButton>
          {t("common.pageOf", { page, pages })} · {total}
          <PageButton disabled={page >= pages} onClick={() => fetchList(page + 1, statusFilter, search)}>›</PageButton>
        </div>
      )}
    </div>
  );
}

function PageButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 32, height: 32, borderRadius: "var(--radius-sm)", border: "1px solid var(--border)", background: "var(--bg-surface)",
        color: "var(--text-primary)", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.4 : 1, fontSize: 16,
      }}
    >
      {children}
    </button>
  );
}

function OpportunityCard({
  op, highlighted, busy, onStatus, onNotesSaved, t, formatDateTime,
}: {
  op: Oportunidade;
  highlighted: boolean;
  busy: boolean;
  onStatus: (s: Status) => void;
  onNotesSaved: (op: Oportunidade) => void;
  t: I18n["t"];
  formatDateTime: I18n["formatDateTime"];
}) {
  const color = STATUS_COLOR[op.status] || "#94a3b8";
  const cliente = op.razao_social || op.user_name || op.user_email || "—";
  const owner = op.auditor_nickname || op.auditor_name;
  const conf = op.confianca != null ? Math.round(op.confianca * 100) : null;
  const notesMeta = op.notas_updated_at
    ? op.notas_auditor_name
      ? t("commercial.notes.updatedBy", { name: op.notas_auditor_name, when: timeAgo(op.notas_updated_at, t) })
      : t("commercial.notes.updated", { when: timeAgo(op.notas_updated_at, t) })
    : "";

  const actions: { status: Status; label: string; color: string }[] =
    op.status === "nova"
      ? [{ status: "em_atendimento", label: t("commercial.take"), color: STATUS_COLOR.em_atendimento },
         { status: "descartada", label: t("commercial.discard"), color: STATUS_COLOR.descartada }]
      : op.status === "em_atendimento"
        ? [{ status: "convertida", label: t("commercial.markConverted"), color: STATUS_COLOR.convertida },
           { status: "descartada", label: t("commercial.discard"), color: STATUS_COLOR.descartada }]
        : [{ status: "nova", label: t("commercial.reopen"), color: STATUS_COLOR.nova }];

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        border: `1px solid ${highlighted ? "var(--accent)" : "var(--border)"}`,
        borderLeft: `4px solid ${color}`,
        borderRadius: "var(--radius)",
        padding: "16px 18px",
        boxShadow: highlighted ? "0 0 0 3px var(--accent-light)" : "none",
        transition: "box-shadow 0.4s ease, border-color 0.4s ease",
        animation: highlighted ? "fadeIn 0.4s ease" : undefined,
      }}
    >
      {/* Linha 1: produto, status, confiança, tempo */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{op.produto_nome || op.produto_id}</span>
        {highlighted && (
          <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", padding: "2px 6px", borderRadius: 4, background: "var(--accent)", color: "#fff" }}>
            {t("commercial.newBadge")}
          </span>
        )}
        <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: `${color}22`, color, border: `1px solid ${color}55` }}>
          {t(`commercial.status.${op.status}` as TranslationKey)}
        </span>
        {op.sinal && SINAL_KEYS.includes(op.sinal) && (
          <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: "rgba(239,68,68,0.12)", color: "#fca5a5", border: "1px solid rgba(239,68,68,0.35)" }}>
            {t(`commercial.signal.${op.sinal}` as TranslationKey)}
          </span>
        )}
        {conf != null && (
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("commercial.confidence", { n: conf })}</span>
        )}
        <span
          style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-muted)" }}
          title={op.created_at ? formatDateTime(op.created_at) : ""}
        >
          {timeAgo(op.created_at, t)}
        </span>
      </div>

      {/* Linha 2: cliente, agente, assunto */}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--text-secondary)", marginBottom: 12 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <PersonIcon sx={{ fontSize: 14 }} /> <strong>{t("commercial.client")}:</strong> {cliente}
          {op.user_email && op.user_email !== cliente && <span style={{ color: "var(--text-muted)" }}>({op.user_email})</span>}
        </span>
        {op.agent_title && (
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <AgentIcon sx={{ fontSize: 14 }} /> <strong>{t("commercial.agent")}:</strong> {op.agent_title}
          </span>
        )}
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <ForumIcon sx={{ fontSize: 14 }} /> <strong>{t("commercial.subject")}:</strong> {op.subject || t("common.noSubject")}
        </span>
      </div>

      {/* Trecho do cliente */}
      {op.trecho && (
        <div
          style={{
            display: "flex", gap: 8, fontSize: 13, fontStyle: "italic", color: "var(--text-primary)",
            background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)",
            padding: "8px 12px", marginBottom: 10,
          }}
          title={t("commercial.excerpt")}
        >
          <QuoteIcon sx={{ fontSize: 16, color: "var(--text-muted)", flexShrink: 0 }} />
          <span>{op.trecho}</span>
        </div>
      )}

      {/* Motivo */}
      {op.motivo && (
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14, display: "flex", gap: 8 }}>
          <IdeaIcon sx={{ fontSize: 16, color: "#f59e0b", flexShrink: 0, mt: "1px" }} />
          <span><strong style={{ color: "var(--text-primary)" }}>{t("commercial.reason")}:</strong> {op.motivo}</span>
        </div>
      )}

      {/* Notas do vendedor (Markdown) */}
      <OpportunityNotes
        oportunidadeId={op.id}
        notas={op.notas}
        meta={notesMeta}
        onSaved={(saved) => onNotesSaved(saved as unknown as Oportunidade)}
      />

      {/* Ações */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Link
          href={`/testar-agentes?thread=${encodeURIComponent(op.thread_id)}`}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: "var(--radius-sm)",
            background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600, textDecoration: "none",
          }}
        >
          <ForumIcon sx={{ fontSize: 16 }} /> {t("commercial.openChat")}
        </Link>
        {op.produto_url && (
          <a
            href={op.produto_url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border)", color: "var(--text-secondary)", fontSize: 13, textDecoration: "none",
            }}
            title={op.produto_url}
          >
            <OpenIcon sx={{ fontSize: 15 }} /> {t("commercial.productPage")}
          </a>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {owner && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("commercial.owner", { name: owner })}</span>}
          {actions.map((a) => (
            <button
              key={a.status}
              disabled={busy}
              onClick={() => onStatus(a.status)}
              style={{
                padding: "6px 12px", borderRadius: "var(--radius-sm)", fontSize: 12, fontWeight: 600, cursor: busy ? "wait" : "pointer",
                background: `${a.color}1f`, color: a.color, border: `1px solid ${a.color}66`, fontFamily: "Inter, sans-serif",
                opacity: busy ? 0.6 : 1,
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

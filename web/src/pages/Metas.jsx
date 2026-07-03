import { useEffect, useState } from "react";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc = (v) => fmt.format(Number(v) || 0);

const PERIODOS = [
  { value: "mensal",        label: "Mensal" },
  { value: "semanal",       label: "Semanal" },
  { value: "diario",        label: "Diário" },
  { value: "anual",         label: "Anual" },
  { value: "personalizado", label: "Personalizado" },
];

export default function Metas() {
  const [metas, setMetas]           = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [saving, setSaving]       = useState(false);
  const [editId, setEditId]       = useState(null);
  const [form, setForm] = useState({
    titulo: "", valor_meta: "", categoria_id: "",
    tipo_periodo: "mensal",
    data_inicio: new Date().toISOString().slice(0, 10),
    data_fim: "",
  });

  async function load() {
    setLoading(true);
    const [mr, cr] = await Promise.all([
      fetch("/api/metas", { credentials: "include" }),
      fetch("/api/categorias", { credentials: "include" }),
    ]);
    if (mr.ok)  setMetas(await mr.json());
    if (cr.ok)  setCategorias(await cr.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.titulo.trim()) { setError("Título obrigatório."); return; }
    if (!form.valor_meta || Number(form.valor_meta) <= 0) { setError("Valor inválido."); return; }
    if (!form.data_inicio) { setError("Data de início obrigatória."); return; }
    setSaving(true);
    setError("");
    try {
      const url    = editId ? `/api/metas/${editId}` : "/api/metas";
      const method = editId ? "PUT" : "POST";
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          titulo:       form.titulo.trim(),
          valor_meta:   Number(form.valor_meta),
          categoria_id: form.categoria_id ? Number(form.categoria_id) : null,
          tipo_periodo: form.tipo_periodo,
          data_inicio:  form.data_inicio,
          data_fim:     form.data_fim || null,
        }),
      });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao salvar.");
      setForm({ titulo: "", valor_meta: "", categoria_id: "", tipo_periodo: "mensal",
        data_inicio: new Date().toISOString().slice(0, 10), data_fim: "" });
      setEditId(null);
      load();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!window.confirm("Excluir esta meta?")) return;
    try {
      await fetch(`/api/metas/${id}`, { method: "DELETE", credentials: "include" });
      load();
    } catch (err) { setError(err.message); }
  }

  function startEdit(m) {
    setEditId(m.id);
    setForm({
      titulo:       m.titulo,
      valor_meta:   String(m.valor_meta),
      categoria_id: m.categoria_id ? String(m.categoria_id) : "",
      tipo_periodo: m.tipo_periodo || "mensal",
      data_inicio:  m.data_inicio?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      data_fim:     m.data_fim?.slice(0, 10) || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Metas</h1>
          <p className="page-subtitle">Defina limites e acompanhe seus objetivos financeiros</p>
        </div>
      </div>

      {/* ─── Form ─── */}
      <div className="panel" style={{ maxWidth: 720, marginBottom: 20 }}>
        <h2 className="panel__title">{editId ? "Editar meta" : "Nova meta"}</h2>
        {error && <div className="alert alert--error">{error}</div>}
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-group form-group--full">
            <label className="form-label">Título *</label>
            <input className="form-input" placeholder="Ex: Limite de alimentação, Economia mensal..."
              value={form.titulo} onChange={(e) => set("titulo", e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Valor limite (R$) *</label>
            <input className="form-input" type="number" min="0.01" step="0.01" placeholder="0,00"
              value={form.valor_meta} onChange={(e) => set("valor_meta", e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Categoria vinculada</label>
            <select className="form-input" value={form.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}>
              <option value="">Geral (todas)</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Período</label>
            <select className="form-input" value={form.tipo_periodo} onChange={(e) => set("tipo_periodo", e.target.value)}>
              {PERIODOS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Data de início *</label>
            <input className="form-input" type="date" value={form.data_inicio}
              onChange={(e) => set("data_inicio", e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Data de fim</label>
            <input className="form-input" type="date" value={form.data_fim}
              onChange={(e) => set("data_fim", e.target.value)} />
          </div>
          <div className="form-group form-group--full form-actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? "Salvando..." : (editId ? "Salvar alterações" : "Criar meta")}
            </button>
            {editId && (
              <button type="button" className="btn btn--ghost"
                onClick={() => { setEditId(null); setForm({ titulo: "", valor_meta: "", categoria_id: "",
                  tipo_periodo: "mensal", data_inicio: new Date().toISOString().slice(0, 10), data_fim: "" }); }}>
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      {/* ─── Lista de metas ─── */}
      <div className="panel">
        <h2 className="panel__title">{loading ? "Carregando..." : `${metas.length} metas cadastradas`}</h2>
        {metas.length === 0 ? (
          <p className="empty-msg">Nenhuma meta cadastrada. Crie uma acima!</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 8 }}>
            {metas.map((m) => {
              const gasto = Number(m.gasto_atual) || 0;
              const pct   = Math.min(100, (gasto / m.valor_meta) * 100);
              const cor   = pct > 90 ? "#dc2626" : pct > 70 ? "#d97706" : "#4f46e5";
              return (
                <div key={m.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "16px 20px" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{m.titulo}</div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {m.categoria_nome || "Geral"} · {PERIODOS.find((p) => p.value === m.tipo_periodo)?.label || m.tipo_periodo}
                        {m.data_fim && ` · até ${new Date(m.data_fim).toLocaleDateString("pt-BR")}`}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => startEdit(m)}>Editar</button>
                      <button type="button" className="btn btn--danger btn--sm" onClick={() => handleDelete(m.id)}>Excluir</button>
                    </div>
                  </div>
                  <div className="progress-bar" style={{ height: 8 }}>
                    <div className="progress-bar__fill" style={{ width: `${pct}%`, background: cor }} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 13 }}>
                    <span style={{ color: cor, fontWeight: 600 }}>{pct.toFixed(0)}% utilizado</span>
                    <span style={{ color: "#64748b" }}>
                      {fc(gasto)} de {fc(m.valor_meta)} · restam {fc(Math.max(0, m.valor_meta - gasto))}
                    </span>
                  </div>
                  {pct > 90 && (
                    <div style={{ marginTop: 8, fontSize: 12, color: "#dc2626", background: "#fff1f2", padding: "4px 10px", borderRadius: 6 }}>
                      ⚠️ {pct >= 100 ? "Limite atingido!" : `Você já utilizou ${pct.toFixed(0)}% desta meta.`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";

const TIPOS = [
  { value: "debito",   label: "Débito" },
  { value: "credito",  label: "Crédito" },
  { value: "pix",      label: "PIX" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "outros",   label: "Outros" },
];

const TIPO_ICONS = { debito: "💳", credito: "💳", pix: "⚡", dinheiro: "💵", outros: "📄" };

export default function FormasPagamento() {
  const [formas, setFormas]     = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState("");
  const [saving, setSaving]     = useState(false);
  const [editId, setEditId]     = useState(null);
  const [form, setForm] = useState({ nome: "", tipo: "outros", dia_fechamento: "", dia_vencimento: "" });

  async function load() {
    setLoading(true);
    const r = await fetch("/api/formas-pagamento", { credentials: "include" });
    if (r.ok) setFormas(await r.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.nome.trim()) { setError("Nome obrigatório."); return; }
    setSaving(true);
    setError("");
    try {
      const url    = editId ? `/api/formas-pagamento/${editId}` : "/api/formas-pagamento";
      const method = editId ? "PUT" : "POST";
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          nome: form.nome.trim(),
          tipo: form.tipo,
          dia_fechamento:  form.dia_fechamento  ? Number(form.dia_fechamento)  : null,
          dia_vencimento:  form.dia_vencimento  ? Number(form.dia_vencimento)  : null,
        }),
      });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao salvar.");
      setForm({ nome: "", tipo: "outros", dia_fechamento: "", dia_vencimento: "" });
      setEditId(null);
      load();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!window.confirm("Excluir esta forma de pagamento?")) return;
    setError("");
    try {
      const r = await fetch(`/api/formas-pagamento/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao excluir.");
      load();
    } catch (err) { setError(err.message); }
  }

  function startEdit(fp) {
    setEditId(fp.id);
    setForm({
      nome: fp.nome,
      tipo: fp.tipo || "outros",
      dia_fechamento: fp.dia_fechamento != null ? String(fp.dia_fechamento) : "",
      dia_vencimento: fp.dia_vencimento != null ? String(fp.dia_vencimento) : "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Formas de Pagamento</h1>
          <p className="page-subtitle">Cartões, PIX, dinheiro e outros meios</p>
        </div>
      </div>

      {/* ─── Form ─── */}
      <div className="panel" style={{ maxWidth: 680, marginBottom: 20 }}>
        <h2 className="panel__title">{editId ? "Editar forma de pagamento" : "Nova forma de pagamento"}</h2>
        {error && <div className="alert alert--error">{error}</div>}
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Nome *</label>
            <input className="form-input" placeholder="Ex: Nubank, Pix pessoal, Dinheiro..."
              value={form.nome} onChange={(e) => set("nome", e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Tipo</label>
            <select className="form-input" value={form.tipo} onChange={(e) => set("tipo", e.target.value)}>
              {TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {(form.tipo === "credito") && (
            <>
              <div className="form-group">
                <label className="form-label">Dia de fechamento</label>
                <input className="form-input" type="number" min="1" max="31" placeholder="Ex: 15"
                  value={form.dia_fechamento} onChange={(e) => set("dia_fechamento", e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Dia de vencimento</label>
                <input className="form-input" type="number" min="1" max="31" placeholder="Ex: 25"
                  value={form.dia_vencimento} onChange={(e) => set("dia_vencimento", e.target.value)} />
              </div>
            </>
          )}
          <div className="form-group form-group--full form-actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? "..." : (editId ? "Salvar alterações" : "Adicionar")}
            </button>
            {editId && (
              <button type="button" className="btn btn--ghost"
                onClick={() => { setEditId(null); setForm({ nome: "", tipo: "outros", dia_fechamento: "", dia_vencimento: "" }); }}>
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      {/* ─── Lista ─── */}
      <div className="panel">
        <h2 className="panel__title">{loading ? "Formas de pagamento" : `${formas.length} formas de pagamento`}</h2>
        <div className="item-list">
          {formas.map((fp) => (
            <div key={fp.id} className="item-row">
              <span style={{ fontSize: 20 }}>{TIPO_ICONS[fp.tipo] || "📄"}</span>
              <span className="item-row__name">{fp.nome}</span>
              <span className="tag">{TIPOS.find((t) => t.value === fp.tipo)?.label || fp.tipo}</span>
              {fp.dia_fechamento && (
                <span className="item-row__meta">Fecha dia {fp.dia_fechamento} · Vence dia {fp.dia_vencimento}</span>
              )}
              <div className="item-row__actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => startEdit(fp)}>Editar</button>
                <button type="button" className="btn btn--danger btn--sm" onClick={() => handleDelete(fp.id)}>Excluir</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

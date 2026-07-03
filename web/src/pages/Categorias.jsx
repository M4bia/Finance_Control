import { useEffect, useState } from "react";

const CORES = ["#4f46e5","#0ea5e9","#16a34a","#f59e0b","#dc2626","#9333ea","#64748b","#f97316","#ec4899","#14b8a6"];

export default function Categorias() {
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState("");
  const [form, setForm]     = useState({ nome: "", cor: "#4f46e5" });
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState(null);

  async function load() {
    setLoading(true);
    const r = await fetch("/api/categorias", { credentials: "include" });
    if (r.ok) setCategorias(await r.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.nome.trim()) { setError("Nome obrigatório."); return; }
    setSaving(true);
    setError("");
    try {
      const url    = editId ? `/api/categorias/${editId}` : "/api/categorias";
      const method = editId ? "PUT" : "POST";
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ nome: form.nome.trim(), cor: form.cor }),
      });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao salvar.");
      setForm({ nome: "", cor: "#4f46e5" });
      setEditId(null);
      load();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!window.confirm("Excluir esta categoria? As despesas vinculadas ficarão sem categoria.")) return;
    setError("");
    try {
      const r = await fetch(`/api/categorias/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao excluir.");
      load();
    } catch (err) { setError(err.message); }
  }

  function startEdit(c) {
    setEditId(c.id);
    setForm({ nome: c.nome, cor: c.cor || "#4f46e5" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditId(null);
    setForm({ nome: "", cor: "#4f46e5" });
    setError("");
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Categorias</h1>
          <p className="page-subtitle">Organize seus gastos por tipo</p>
        </div>
      </div>

      {/* ─── Form ─── */}
      <div className="panel" style={{ maxWidth: 600, marginBottom: 20 }}>
        <h2 className="panel__title">{editId ? "Editar categoria" : "Nova categoria"}</h2>
        {error && <div className="alert alert--error">{error}</div>}
        <form onSubmit={handleSubmit} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="form-group" style={{ flex: "1 1 200px" }}>
            <label className="form-label">Nome *</label>
            <input className="form-input" placeholder="Ex: Academia, Pets, Assinaturas..."
              value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} required />
          </div>
          <div className="form-group" style={{ flex: "0 0 auto" }}>
            <label className="form-label">Cor</label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {CORES.map((c) => (
                <button key={c} type="button"
                  style={{
                    width: 26, height: 26, borderRadius: "50%", background: c,
                    border: form.cor === c ? "3px solid #1e293b" : "2px solid transparent",
                    cursor: "pointer"
                  }}
                  onClick={() => setForm((f) => ({ ...f, cor: c }))} />
              ))}
            </div>
          </div>
          <div className="form-actions" style={{ flex: "0 0 auto" }}>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? "..." : (editId ? "Salvar" : "Adicionar")}
            </button>
            {editId && (
              <button type="button" className="btn btn--ghost" onClick={cancelEdit}>Cancelar</button>
            )}
          </div>
        </form>
      </div>

      {/* ─── Lista ─── */}
      <div className="panel">
        <h2 className="panel__title">{loading ? "Carregando..." : `${categorias.length} categorias`}</h2>
        <div className="item-list">
          {categorias.map((c) => (
            <div key={c.id} className="item-row">
              <div className="item-row__color" style={{ background: c.cor || "#64748b" }} />
              <span className="item-row__name">{c.nome}</span>
              {c.padrao && <span className="item-row__badge">Padrão</span>}
              <div className="item-row__actions">
                <button type="button" className="btn btn--ghost btn--sm"
                  onClick={() => startEdit(c)}>Editar</button>
                {!c.padrao && (
                  <button type="button" className="btn btn--danger btn--sm"
                    onClick={() => handleDelete(c.id)}>Excluir</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

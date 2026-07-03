import { useEffect, useMemo, useState } from "react";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc = (v) => fmt.format(Number(v) || 0);

function toInputDT(v) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function Despesas() {
  const [despesas, setDespesas]   = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [formas, setFormas]       = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [saving, setSaving]       = useState(false);
  const [editing, setEditing]     = useState(null);

  const [filtros, setFiltros] = useState({
    descricao: "", categoria_id: "", forma_id: "", startDate: "", endDate: "",
  });
  const [sortBy, setSortBy]   = useState("data_ocorrencia");
  const [sortDir, setSortDir] = useState("desc");

  async function loadAll() {
    setLoading(true);
    const params = new URLSearchParams({ limit: "500" });
    if (filtros.categoria_id) params.set("categoria_id", filtros.categoria_id);
    if (filtros.startDate)    params.set("startDate", filtros.startDate);
    if (filtros.endDate)      params.set("endDate", filtros.endDate);
    try {
      const [dr, cr, fr] = await Promise.all([
        fetch(`/api/despesas?${params}`, { credentials: "include" }),
        fetch("/api/categorias", { credentials: "include" }),
        fetch("/api/formas-pagamento", { credentials: "include" }),
      ]);
      if (dr.ok) setDespesas(await dr.json());
      if (cr.ok) setCategorias(await cr.json());
      if (fr.ok) setFormas(await fr.json());
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadAll(); }, [filtros.categoria_id, filtros.startDate, filtros.endDate]);

  const displayed = useMemo(() => {
    let list = [...despesas];
    if (filtros.descricao) {
      const q = filtros.descricao.toLowerCase();
      list = list.filter((d) => d.descricao?.toLowerCase().includes(q));
    }
    if (filtros.forma_id) {
      list = list.filter((d) => String(d.forma_pagamento_id) === filtros.forma_id);
    }
    list.sort((a, b) => {
      let va = a[sortBy], vb = b[sortBy];
      if (sortBy === "valor") { va = Number(va); vb = Number(vb); }
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [despesas, filtros.descricao, filtros.forma_id, sortBy, sortDir]);

  const totalFiltrado = useMemo(() => displayed.reduce((s, d) => s + Number(d.valor), 0), [displayed]);
  const mediaFiltrada = displayed.length ? totalFiltrado / displayed.length : 0;

  function toggleSort(col) {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortBy(col); setSortDir("asc"); }
  }

  function thSort(col, label) {
    const arrow = sortBy === col ? (sortDir === "asc" ? " ↑" : " ↓") : "";
    return (
      <th onClick={() => toggleSort(col)} className="sortable">{label}{arrow}</th>
    );
  }

  async function handleDelete(id) {
    if (!window.confirm("Excluir esta despesa?")) return;
    try {
      const r = await fetch(`/api/despesas/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error("Erro ao excluir.");
      setDespesas((prev) => prev.filter((d) => d.id !== id));
    } catch (e) { setError(e.message); }
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const url    = editing.id ? `/api/despesas/${editing.id}` : "/api/despesas";
    const method = editing.id ? "PUT" : "POST";
    try {
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          descricao:          editing.descricao,
          valor:              Number(editing.valor),
          categoria_id:       editing.categoria_id ? Number(editing.categoria_id) : null,
          forma_pagamento_id: editing.forma_pagamento_id ? Number(editing.forma_pagamento_id) : null,
          data_ocorrencia:    new Date(editing.data_ocorrencia).toISOString(),
          status:             editing.status,
          observacoes:        editing.observacoes || null,
        }),
      });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao salvar.");
      setEditing(null);
      loadAll();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }

  const setFiltro = (k, v) => setFiltros((f) => ({ ...f, [k]: v }));
  const setEd = (k, v) => setEditing((e) => ({ ...e, [k]: v }));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Despesas</h1>
          <p className="page-subtitle">Histórico completo de lançamentos</p>
        </div>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {/* ─── Filtros ─── */}
      <div className="panel filters-bar">
        <div className="filters-row">
          <input className="form-input" placeholder="Buscar por descrição..."
            value={filtros.descricao} onChange={(e) => setFiltro("descricao", e.target.value)} />
          <select className="form-input" value={filtros.categoria_id} onChange={(e) => setFiltro("categoria_id", e.target.value)}>
            <option value="">Todas categorias</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <select className="form-input" value={filtros.forma_id} onChange={(e) => setFiltro("forma_id", e.target.value)}>
            <option value="">Todas formas</option>
            {formas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <input className="form-input" type="date" placeholder="Data inicial"
            value={filtros.startDate} onChange={(e) => setFiltro("startDate", e.target.value)} />
          <input className="form-input" type="date" placeholder="Data final"
            value={filtros.endDate} onChange={(e) => setFiltro("endDate", e.target.value)} />
          <button type="button" className="btn btn--ghost btn--sm"
            onClick={() => setFiltros({ descricao: "", categoria_id: "", forma_id: "", startDate: "", endDate: "" })}>
            Limpar
          </button>
        </div>
        <div className="summary-bar">
          <span><strong>{displayed.length}</strong> despesas encontradas</span>
          <span>Total: <strong>{fc(totalFiltrado)}</strong></span>
          <span>Média: <strong>{fc(mediaFiltrada)}</strong></span>
        </div>
      </div>

      {/* ─── Tabela ─── */}
      <div className="panel">
        {loading ? <p className="empty-msg">Carregando...</p> : displayed.length === 0 ? (
          <p className="empty-msg">Nenhuma despesa encontrada.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {thSort("data_ocorrencia", "Data")}
                  <th>Descrição</th>
                  <th>Categoria</th>
                  {thSort("valor", "Valor")}
                  <th>Pagamento</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((d) => (
                  <tr key={d.id}>
                    <td data-label="Data">{new Date(d.data_ocorrencia).toLocaleDateString("pt-BR")}</td>
                    <td data-label="Descrição">{d.descricao}</td>
                    <td data-label="Categoria">{d.categoria_nome}</td>
                    <td data-label="Valor" className="td-value">{fc(d.valor)}</td>
                    <td data-label="Pagamento">{d.forma_pagamento_nome || "—"}</td>
                    <td data-label="Status"><span className={`badge badge--${d.status}`}>{d.status}</span></td>
                    <td data-label="Ações" className="td-actions">
                      <button type="button" className="btn-icon" title="Editar"
                        onClick={() => setEditing({ ...d, data_ocorrencia: toInputDT(d.data_ocorrencia) })}>✏️</button>
                      <button type="button" className="btn-icon" title="Duplicar"
                        onClick={() => setEditing({ ...d, id: null, data_ocorrencia: new Date().toISOString().slice(0, 16) })}>📋</button>
                      <button type="button" className="btn-icon btn-icon--danger" title="Excluir"
                        onClick={() => handleDelete(d.id)}>🗑️</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── Modal editar/duplicar ─── */}
      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal__header">
              <h2>{editing.id ? "Editar despesa" : "Duplicar despesa"}</h2>
              <button type="button" className="modal__close" onClick={() => setEditing(null)}>✕</button>
            </div>
            <form className="form-grid" onSubmit={handleSave}>
              <div className="form-group form-group--full">
                <label className="form-label">Descrição</label>
                <input className="form-input" value={editing.descricao || ""}
                  onChange={(e) => setEd("descricao", e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label">Valor</label>
                <input className="form-input" type="number" step="0.01" value={editing.valor || ""}
                  onChange={(e) => setEd("valor", e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label">Categoria</label>
                <select className="form-input" value={editing.categoria_id || ""}
                  onChange={(e) => setEd("categoria_id", e.target.value)}>
                  <option value="">Outros</option>
                  {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Forma de pagamento</label>
                <select className="form-input" value={editing.forma_pagamento_id || ""}
                  onChange={(e) => setEd("forma_pagamento_id", e.target.value)}>
                  <option value="">Não informado</option>
                  {formas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Data e hora</label>
                <input className="form-input" type="datetime-local" value={editing.data_ocorrencia || ""}
                  onChange={(e) => setEd("data_ocorrencia", e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-input" value={editing.status || "pago"}
                  onChange={(e) => setEd("status", e.target.value)}>
                  <option value="pago">Pago</option>
                  <option value="pendente">Pendente</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </div>
              <div className="form-group form-group--full">
                <label className="form-label">Observações</label>
                <textarea className="form-input form-textarea" value={editing.observacoes || ""}
                  onChange={(e) => setEd("observacoes", e.target.value)} />
              </div>
              <div className="form-group form-group--full form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? "Salvando..." : "Salvar"}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setEditing(null)}>Cancelar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

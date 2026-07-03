import { useEffect, useState } from "react";

export default function LancarGasto({ navigate }) {
  const [categorias, setCategorias] = useState([]);
  const [formas, setFormas] = useState([]);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    descricao: "",
    valor: "",
    categoria_id: "",
    forma_pagamento_id: "",
    data_ocorrencia: new Date().toISOString().slice(0, 16),
    status: "pago",
    observacoes: "",
  });

  useEffect(() => {
    Promise.all([
      fetch("/api/categorias", { credentials: "include" }).then((r) => r.json()),
      fetch("/api/formas-pagamento", { credentials: "include" }).then((r) => r.json()),
    ]).then(([cats, fps]) => {
      setCategorias(Array.isArray(cats) ? cats : []);
      setFormas(Array.isArray(fps) ? fps : []);
      const padrao = Array.isArray(cats) && cats.find((c) => c.padrao);
      if (padrao) setForm((f) => ({ ...f, categoria_id: String(padrao.id) }));
    });
  }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!form.descricao.trim()) { setError("Descrição é obrigatória."); return; }
    if (!form.valor || Number(form.valor) <= 0) { setError("Informe um valor válido."); return; }
    if (!form.categoria_id) { setError("Selecione uma categoria."); return; }
    if (!form.data_ocorrencia) { setError("Informe a data."); return; }

    setSaving(true);
    try {
      const res = await fetch("/api/despesas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          descricao: form.descricao.trim(),
          valor: Number(form.valor),
          categoria_id: Number(form.categoria_id),
          forma_pagamento_id: form.forma_pagamento_id ? Number(form.forma_pagamento_id) : null,
          data_ocorrencia: new Date(form.data_ocorrencia).toISOString(),
          status: form.status,
          observacoes: form.observacoes.trim() || null,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).message || "Erro ao salvar.");
      setSuccess(true);
      setForm((f) => ({
        descricao: "",
        valor: "",
        categoria_id: f.categoria_id,
        forma_pagamento_id: f.forma_pagamento_id,
        data_ocorrencia: new Date().toISOString().slice(0, 16),
        status: "pago",
        observacoes: "",
      }));
      setTimeout(() => setSuccess(false), 4000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Lançar Gasto</h1>
          <p className="page-subtitle">Registre uma nova despesa rapidamente</p>
        </div>
      </div>

      <div className="form-container">
        {success && <div className="alert alert--success">✓ Gasto registrado com sucesso!</div>}
        {error   && <div className="alert alert--error">{error}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-group form-group--full">
            <label className="form-label">Descrição *</label>
            <input className="form-input" placeholder="Ex: almoço, gasolina, farmácia, aluguel..."
              value={form.descricao} onChange={(e) => set("descricao", e.target.value)} required />
          </div>

          <div className="form-group">
            <label className="form-label">Valor (R$) *</label>
            <input className="form-input" type="number" min="0.01" step="0.01" placeholder="0,00"
              value={form.valor} onChange={(e) => set("valor", e.target.value)} required />
          </div>

          <div className="form-group">
            <label className="form-label">Categoria *</label>
            <select className="form-input" value={form.categoria_id}
              onChange={(e) => set("categoria_id", e.target.value)} required>
              <option value="">Selecione uma categoria...</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Forma de pagamento</label>
            <select className="form-input" value={form.forma_pagamento_id}
              onChange={(e) => set("forma_pagamento_id", e.target.value)}>
              <option value="">Não informado</option>
              {formas.map((f) => (
                <option key={f.id} value={f.id}>{f.nome}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Data e hora *</label>
            <input className="form-input" type="datetime-local"
              value={form.data_ocorrencia} onChange={(e) => set("data_ocorrencia", e.target.value)} required />
          </div>

          <div className="form-group">
            <label className="form-label">Status</label>
            <select className="form-input" value={form.status} onChange={(e) => set("status", e.target.value)}>
              <option value="pago">Pago</option>
              <option value="pendente">Pendente</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>

          <div className="form-group form-group--full">
            <label className="form-label">Observações (opcional)</label>
            <textarea className="form-input form-textarea"
              placeholder="Anotações adicionais..."
              value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} />
          </div>

          <div className="form-group form-group--full form-actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? "Salvando..." : "Registrar gasto"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate("despesas")}>
              Ver histórico
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

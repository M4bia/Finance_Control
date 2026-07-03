import { useEffect, useState, useMemo } from "react";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc = (v) => fmt.format(Number(v) || 0);

const MESES_LABEL = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho",
                     "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const MESES_CURTO = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const DIAS_SEMANA = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const TODOS_MESES = [1,2,3,4,5,6,7,8,9,10,11,12];

function isOverdue(dateStr) { return new Date(dateStr + "T23:59:59") < new Date(); }

function getWeekStart(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().slice(0, 10);
}
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export default function Contas() {
  const [view, setView]           = useState("lista");
  const [contas, setContas]       = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showForm, setShowForm]   = useState(false);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState("");
  const [expandedIds, setExpandedIds] = useState(new Set());

  // Calendar state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [calView, setCalView]       = useState("mes");   // semana | mes | ano
  const [calMes, setCalMes]         = useState(new Date().getMonth() + 1);
  const [calAno, setCalAno]         = useState(new Date().getFullYear());
  const [weekStart, setWeekStart]   = useState(getWeekStart(todayStr));
  const [calParcelas, setCalParcelas] = useState([]);
  const [selectedDay, setSelectedDay] = useState(null);
  const [showGastos, setShowGastos] = useState(false);
  const [calGastos, setCalGastos]   = useState([]);

  const emptyForm = {
    descricao: "", valor: "", categoria_id: "", tipo: "parcelada",
    total_parcelas: "12",
    data_inicio: todayStr,
    dia_vencimento: String(new Date().getDate()),
    meses_ativos: [...TODOS_MESES],
    data_fim: "",
  };
  const [form, setForm] = useState(emptyForm);

  // ── Data loading ──────────────────────────────────────────────────────────
  async function loadContas() {
    setLoading(true);
    const [cr, cat] = await Promise.all([
      fetch("/api/contas", { credentials: "include" }),
      fetch("/api/categorias", { credentials: "include" }),
    ]);
    if (cr.ok)  setContas(await cr.json());
    if (cat.ok) setCategorias(await cat.json());
    setLoading(false);
  }

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  }, [weekStart]);

  async function loadCalendarioPeriod() {
    if (calView === "semana") {
      const r = await fetch(
        `/api/contas/calendario?startDate=${weekDays[0]}&endDate=${weekDays[6]}`,
        { credentials: "include" },
      );
      if (r.ok) setCalParcelas(await r.json());
    } else if (calView === "mes") {
      const r = await fetch(
        `/api/contas/calendario?mes=${calMes}&ano=${calAno}`,
        { credentials: "include" },
      );
      if (r.ok) setCalParcelas(await r.json());
    }
    // ano view: compute from contas directly
  }

  async function loadGastos() {
    let startDate, endDate;
    if (calView === "semana") { startDate = weekDays[0]; endDate = weekDays[6]; }
    else if (calView === "mes") {
      const maxDay = new Date(calAno, calMes, 0).getDate();
      startDate = `${calAno}-${String(calMes).padStart(2,"0")}-01`;
      endDate   = `${calAno}-${String(calMes).padStart(2,"0")}-${maxDay}`;
    } else {
      startDate = `${calAno}-01-01`; endDate = `${calAno}-12-31`;
    }
    const r = await fetch(`/api/despesas?startDate=${startDate}&endDate=${endDate}&limit=500`, { credentials: "include" });
    if (r.ok) setCalGastos(await r.json());
    else setCalGastos([]);
  }

  useEffect(() => { loadContas(); }, []);
  useEffect(() => {
    if (view !== "calendario") return;
    loadCalendarioPeriod();
  }, [view, calView, calMes, calAno, weekStart]);
  useEffect(() => {
    if (view !== "calendario") return;
    if (showGastos) loadGastos(); else setCalGastos([]);
  }, [showGastos, view, calView, calMes, calAno, weekStart]);

  // ── Form helpers ──────────────────────────────────────────────────────────
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  function toggleMes(m) {
    setForm((f) => ({
      ...f,
      meses_ativos: f.meses_ativos.includes(m)
        ? f.meses_ativos.filter((x) => x !== m)
        : [...f.meses_ativos, m].sort((a, b) => a - b),
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.descricao.trim()) { setError("Descrição obrigatória."); return; }
    if (!form.valor || Number(form.valor) <= 0) { setError("Valor inválido."); return; }
    if (form.tipo === "parcelada" && Number(form.total_parcelas) < 1) { setError("Informe o número de parcelas."); return; }
    if (form.tipo === "recorrente" && Number(form.dia_vencimento) < 1) { setError("Informe o dia do vencimento."); return; }
    if (form.tipo === "recorrente" && form.meses_ativos.length === 0) { setError("Selecione ao menos um mês."); return; }
    setSaving(true); setError("");
    try {
      const r = await fetch("/api/contas", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          descricao: form.descricao.trim(), valor: Number(form.valor),
          categoria_id: form.categoria_id ? Number(form.categoria_id) : null,
          tipo: form.tipo, total_parcelas: Number(form.total_parcelas),
          data_inicio: form.data_inicio, dia_vencimento: Number(form.dia_vencimento),
          meses_ativos: form.tipo === "recorrente" ? form.meses_ativos : null,
          data_fim: form.data_fim || null,
        }),
      });
      if (!r.ok) throw new Error((await r.json()).message || "Erro ao salvar.");
      setShowForm(false); setForm(emptyForm); loadContas();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id) {
    if (!window.confirm("Excluir esta conta e todas as suas parcelas?")) return;
    await fetch(`/api/contas/${id}`, { method: "DELETE", credentials: "include" });
    loadContas();
  }

  async function togglePago(parcela) {
    const novoPago = !parcela.pago;
    const r = await fetch(`/api/contas/parcelas/${parcela.id}/pagar`, {
      method: "PUT", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pago: novoPago }),
    });
    if (r.ok) {
      const upd = (p) => p.id === parcela.id
        ? { ...p, pago: novoPago, pago_em: novoPago ? new Date().toISOString() : null } : p;
      setContas((prev) => prev.map((c) => ({ ...c, parcelas: c.parcelas?.map(upd) })));
      setCalParcelas((prev) => prev.map(upd));
    }
  }

  function toggleExpand(id) {
    setExpandedIds((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  // ── Calendar helpers ──────────────────────────────────────────────────────
  const isToday = (dateStr) => dateStr === todayStr;

  // Month grid cells
  const calCells = useMemo(() => {
    const firstDow  = new Date(calAno, calMes - 1, 1).getDay();
    const totalDays = new Date(calAno, calMes, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++)
      cells.push(`${calAno}-${String(calMes).padStart(2,"0")}-${String(d).padStart(2,"0")}`);
    return cells;
  }, [calMes, calAno]);

  // Group parcelas and gastos by date string
  const byDate = useMemo(() => {
    const map = {};
    calParcelas.forEach((p) => {
      const k = p.data_vencimento;
      if (!map[k]) map[k] = { parcelas: [], gastos: [] };
      map[k].parcelas.push(p);
    });
    calGastos.forEach((g) => {
      const k = g.data_ocorrencia?.slice(0, 10);
      if (!k) return;
      if (!map[k]) map[k] = { parcelas: [], gastos: [] };
      map[k].gastos.push(g);
    });
    return map;
  }, [calParcelas, calGastos]);

  // ── Year view stats (computed from contas, no extra API call) ─────────────
  const anoStats = useMemo(() => {
    return TODOS_MESES.map((m) => {
      const parc = [];
      contas.forEach((c) => {
        c.parcelas?.forEach((p) => {
          const [py, pm] = p.data_vencimento.split("-").map(Number);
          if (py === calAno && pm === m) parc.push(p);
        });
      });
      return {
        mes: m,
        total:    parc.reduce((s, p) => s + Number(p.valor), 0),
        pagas:    parc.filter((p) => p.pago).length,
        pendentes: parc.filter((p) => !p.pago && !isOverdue(p.data_vencimento)).length,
        vencidas: parc.filter((p) => !p.pago && isOverdue(p.data_vencimento)).length,
        count:    parc.length,
      };
    });
  }, [contas, calAno]);

  // ── Totals for current calendar period ───────────────────────────────────
  const periodTotals = useMemo(() => {
    const pagas    = calParcelas.filter((p) => p.pago).reduce((s, p) => s + Number(p.valor), 0);
    const vencidas = calParcelas.filter((p) => !p.pago && isOverdue(p.data_vencimento)).reduce((s, p) => s + Number(p.valor), 0);
    const pendentes = calParcelas.filter((p) => !p.pago && !isOverdue(p.data_vencimento)).reduce((s, p) => s + Number(p.valor), 0);
    const gastos   = calGastos.reduce((s, g) => s + Number(g.valor), 0);
    return { pagas, vencidas, pendentes, gastos };
  }, [calParcelas, calGastos]);

  // ── Navigation ────────────────────────────────────────────────────────────
  function navPrev() {
    if (calView === "semana") { setWeekStart((w) => addDays(w, -7)); setSelectedDay(null); }
    else if (calView === "mes") {
      if (calMes === 1) { setCalMes(12); setCalAno((y) => y - 1); }
      else setCalMes((m) => m - 1);
      setSelectedDay(null);
    } else { setCalAno((y) => y - 1); }
  }
  function navNext() {
    if (calView === "semana") { setWeekStart((w) => addDays(w, 7)); setSelectedDay(null); }
    else if (calView === "mes") {
      if (calMes === 12) { setCalMes(1); setCalAno((y) => y + 1); }
      else setCalMes((m) => m + 1);
      setSelectedDay(null);
    } else { setCalAno((y) => y + 1); }
  }
  function goToday() {
    const n = new Date();
    setCalMes(n.getMonth() + 1); setCalAno(n.getFullYear());
    setWeekStart(getWeekStart(todayStr)); setSelectedDay(null);
  }

  function periodLabel() {
    if (calView === "semana") {
      const [ws, we] = [weekDays[0], weekDays[6]];
      const fs = new Date(ws + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
      const fe = new Date(we + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
      return `${fs} – ${fe}`;
    }
    if (calView === "mes") return `${MESES_LABEL[calMes - 1]} ${calAno}`;
    return `${calAno}`;
  }

  // ── Calendar cell render ──────────────────────────────────────────────────
  function CalCell({ dateStr, isWide }) {
    const data = byDate[dateStr] || { parcelas: [], gastos: [] };
    const selected = selectedDay === dateStr;
    const overdue  = data.parcelas.some((p) => !p.pago && isOverdue(p.data_vencimento));
    const dayNum   = Number(dateStr.slice(8, 10));
    const dayMon   = Number(dateStr.slice(5, 7));

    return (
      <div onClick={() => setSelectedDay(selected ? null : dateStr)}
        style={{
          minHeight: isWide ? 90 : 76, borderRadius: 8, padding: "5px 4px",
          background: selected ? "#f0f0ff" : "#fff",
          border: `${selected ? 2 : 1}px solid ${selected ? "#4f46e5" : isToday(dateStr) ? "#4f46e5" : "#e2e8f0"}`,
          cursor: "pointer",
        }}>
        {isWide ? (
          <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "center", marginBottom: 2 }}>
            {DIAS_SEMANA[new Date(dateStr + "T12:00:00").getDay()]}
          </div>
        ) : null}
        <div style={{
          fontWeight: isToday(dateStr) ? 700 : 400, fontSize: 13, textAlign: "center",
          color: isToday(dateStr) ? "#4f46e5" : "#1e293b", marginBottom: 3,
        }}>
          {isWide ? `${dayNum}/${dayMon}` : dayNum}
        </div>
        {data.parcelas.slice(0, 2).map((p) => (
          <div key={p.id} style={{
            fontSize: 9, padding: "2px 3px", borderRadius: 3, marginBottom: 2, fontWeight: 500,
            background: p.pago ? "#dcfce7" : overdue ? "#fee2e2" : "#dbeafe",
            color: p.pago ? "#16a34a" : overdue ? "#dc2626" : "#1d4ed8",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {p.pago ? "✓ " : ""}{p.conta_descricao}
          </div>
        ))}
        {showGastos && data.gastos.slice(0, 2).map((g) => (
          <div key={g.id} style={{
            fontSize: 9, padding: "2px 3px", borderRadius: 3, marginBottom: 2, fontWeight: 500,
            background: "#fff7ed", color: "#c2410c",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            💸 {g.descricao?.substring(0, 12)}
          </div>
        ))}
        {(data.parcelas.length + (showGastos ? data.gastos.length : 0)) > 4 && (
          <div style={{ fontSize: 9, color: "#94a3b8", textAlign: "center" }}>
            +{data.parcelas.length + data.gastos.length - 4}
          </div>
        )}
      </div>
    );
  }

  // ── Painel do dia selecionado ─────────────────────────────────────────────
  function SelectedDayPanel() {
    if (!selectedDay) return null;
    const data = byDate[selectedDay] || { parcelas: [], gastos: [] };
    const dateFormatted = new Date(selectedDay + "T12:00:00").toLocaleDateString("pt-BR", {
      weekday: "long", day: "2-digit", month: "long",
    });
    return (
      <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 18, marginTop: 4 }}>
        <h3 style={{ margin: "0 0 14px", fontSize: 15, textTransform: "capitalize" }}>{dateFormatted}</h3>
        {data.parcelas.length === 0 && data.gastos.length === 0 && (
          <p style={{ color: "#94a3b8", fontSize: 14 }}>Nenhum item neste dia.</p>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {data.parcelas.map((p) => (
            <div key={p.id} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 14px", borderRadius: 8,
              background: p.pago ? "#f0fdf4" : isOverdue(p.data_vencimento) ? "#fff1f2" : "#f8fafc",
              border: `1px solid ${p.pago ? "#bbf7d0" : isOverdue(p.data_vencimento) ? "#fecaca" : "#e2e8f0"}`,
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{p.conta_descricao}</div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 1 }}>
                  {p.tipo === "parcelada"
                    ? `Parcela ${p.numero_parcela}${p.total_parcelas ? ` de ${p.total_parcelas}` : ""}`
                    : `Recorrente #${p.numero_parcela}`}
                  {p.categoria_nome && ` · ${p.categoria_nome}`}
                  {!p.pago && isOverdue(p.data_vencimento) && (
                    <span style={{ color: "#dc2626", fontWeight: 600, marginLeft: 6 }}>⚠ Vencida</span>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontWeight: 700, fontSize: 16 }}>{fc(p.valor)}</span>
                <button className={`btn btn--sm ${p.pago ? "btn--ghost" : "btn--primary"}`}
                  onClick={(e) => { e.stopPropagation(); togglePago(p); }}>
                  {p.pago ? "Desfazer" : "Marcar pago"}
                </button>
              </div>
            </div>
          ))}
          {showGastos && data.gastos.map((g) => (
            <div key={g.id} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 14px", borderRadius: 8,
              background: "#fff7ed", border: "1px solid #fed7aa",
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>💸 {g.descricao}</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>Gasto · {g.categoria_nome || "Sem categoria"}</div>
              </div>
              <span style={{ fontWeight: 700, fontSize: 15, color: "#c2410c" }}>{fc(g.valor)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── Resumo totais ──────────────────────────────────────────────────────────
  const resumoLista = useMemo(() => {
    let totalP = 0, pagas = 0, vencidas = 0;
    contas.forEach((c) => {
      c.parcelas?.forEach((p) => {
        totalP += Number(p.valor);
        if (p.pago) pagas += Number(p.valor);
        else if (isOverdue(p.data_vencimento)) vencidas += Number(p.valor);
      });
    });
    return { totalP, pagas, vencidas, pendentes: totalP - pagas };
  }, [contas]);

  return (
    <div className="page">
      {/* ─── Header ─── */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Contas e Assinaturas</h1>
          <p className="page-subtitle">Gerencie parcelas e cobranças recorrentes</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div className="period-tabs">
            <button className={`period-tab${view === "lista" ? " period-tab--active" : ""}`}
              onClick={() => setView("lista")}>Lista</button>
            <button className={`period-tab${view === "calendario" ? " period-tab--active" : ""}`}
              onClick={() => setView("calendario")}>Calendário</button>
          </div>
          <button className="btn btn--primary" onClick={() => { setShowForm((s) => !s); setError(""); setForm(emptyForm); }}>
            {showForm ? "Cancelar" : "+ Nova Conta"}
          </button>
        </div>
      </div>

      {/* ─── Formulário ─── */}
      {showForm && (
        <div className="panel" style={{ maxWidth: 780, marginBottom: 24 }}>
          <h2 className="panel__title">Nova conta ou assinatura</h2>
          {error && <div className="alert alert--error">{error}</div>}
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="form-group form-group--full">
              <label className="form-label">Descrição *</label>
              <input className="form-input" placeholder="Netflix, Financiamento, Academia..."
                value={form.descricao} onChange={(e) => set("descricao", e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Valor (R$) *</label>
              <input className="form-input" type="number" min="0.01" step="0.01" placeholder="0,00"
                value={form.valor} onChange={(e) => set("valor", e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Categoria</label>
              <select className="form-input" value={form.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}>
                <option value="">Sem categoria</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="form-group form-group--full">
              <label className="form-label">Tipo *</label>
              <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                {[
                  { value: "parcelada",  label: "Parcelada",  desc: "Número fixo de parcelas (12×, 24×...)" },
                  { value: "recorrente", label: "Recorrente", desc: "Mensal contínua — assinatura, aluguel" },
                ].map((opt) => (
                  <label key={opt.value} style={{
                    display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer", flex: 1,
                    border: `2px solid ${form.tipo === opt.value ? "#4f46e5" : "#e2e8f0"}`,
                    borderRadius: 8, padding: "10px 14px",
                    background: form.tipo === opt.value ? "#f0f0ff" : "#fff",
                  }}>
                    <input type="radio" name="tipo" value={opt.value} checked={form.tipo === opt.value}
                      onChange={() => set("tipo", opt.value)} style={{ marginTop: 2 }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{opt.label}</div>
                      <div style={{ fontSize: 12, color: "#64748b" }}>{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            {form.tipo === "parcelada" ? (
              <>
                <div className="form-group">
                  <label className="form-label">Total de parcelas *</label>
                  <input className="form-input" type="number" min="1" max="120" placeholder="12"
                    value={form.total_parcelas} onChange={(e) => set("total_parcelas", e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Data da 1ª parcela *</label>
                  <input className="form-input" type="date" value={form.data_inicio}
                    onChange={(e) => set("data_inicio", e.target.value)} />
                </div>
              </>
            ) : (
              <>
                <div className="form-group">
                  <label className="form-label">Dia do vencimento *</label>
                  <input className="form-input" type="number" min="1" max="31" placeholder="10"
                    value={form.dia_vencimento} onChange={(e) => set("dia_vencimento", e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Início *</label>
                  <input className="form-input" type="date" value={form.data_inicio}
                    onChange={(e) => set("data_inicio", e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Fim (opcional)</label>
                  <input className="form-input" type="date" value={form.data_fim}
                    onChange={(e) => set("data_fim", e.target.value)} />
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Em branco = gera 12 meses</span>
                </div>
                <div className="form-group form-group--full">
                  <label className="form-label">Meses ativos *</label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    <button type="button" className="btn btn--ghost btn--sm" style={{ fontSize: 11 }}
                      onClick={() => set("meses_ativos", form.meses_ativos.length === 12 ? [] : [...TODOS_MESES])}>
                      {form.meses_ativos.length === 12 ? "Desmarcar todos" : "Ano todo"}
                    </button>
                    {TODOS_MESES.map((m) => (
                      <button key={m} type="button" onClick={() => toggleMes(m)}
                        style={{
                          padding: "4px 10px", borderRadius: 20, fontSize: 12, cursor: "pointer", fontWeight: 500,
                          border: `1px solid ${form.meses_ativos.includes(m) ? "#4f46e5" : "#e2e8f0"}`,
                          background: form.meses_ativos.includes(m) ? "#4f46e5" : "#fff",
                          color: form.meses_ativos.includes(m) ? "#fff" : "#64748b",
                        }}>
                        {MESES_CURTO[m - 1]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="form-group form-group--full form-actions">
              <button type="submit" className="btn btn--primary" disabled={saving}>
                {saving ? "Salvando..." : "Criar conta"}
              </button>
              <button type="button" className="btn btn--ghost"
                onClick={() => { setShowForm(false); setError(""); setForm(emptyForm); }}>
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── LISTA VIEW ─── */}
      {view === "lista" && (
        <>
          {/* Resumo cards */}
          {!showForm && (
            <div className="cards-grid" style={{ gridTemplateColumns: "repeat(3,1fr)", marginBottom: 20 }}>
              <div className="card">
                <span className="card__label">Vencidas</span>
                <span className="card__value" style={{ color: "#dc2626" }}>{fc(resumoLista.vencidas)}</span>
                <span className="card__sub">em atraso</span>
              </div>
              <div className="card">
                <span className="card__label">Pendentes</span>
                <span className="card__value" style={{ color: "#d97706" }}>{fc(resumoLista.pendentes - resumoLista.vencidas)}</span>
                <span className="card__sub">a pagar</span>
              </div>
              <div className="card">
                <span className="card__label">Pagas</span>
                <span className="card__value" style={{ color: "#16a34a" }}>{fc(resumoLista.pagas)}</span>
                <span className="card__sub">quitadas</span>
              </div>
            </div>
          )}
          <div className="panel">
            {loading ? <p className="empty-msg">Carregando...</p> : contas.length === 0 ? (
              <p className="empty-msg">Nenhuma conta cadastrada. Clique em "+ Nova Conta" para começar.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {contas.map((c) => {
                  const totalP  = c.parcelas?.length || 0;
                  const pagas   = c.parcelas?.filter((p) => p.pago).length || 0;
                  const pct     = totalP > 0 ? (pagas / totalP) * 100 : 0;
                  const proxima = c.parcelas?.find((p) => !p.pago);
                  const vencidas = c.parcelas?.filter((p) => !p.pago && isOverdue(p.data_vencimento)).length || 0;
                  const expanded = expandedIds.has(c.id);
                  return (
                    <div key={c.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden" }}>
                      <div style={{ padding: "14px 18px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 15 }}>{c.descricao}</div>
                            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                              {c.tipo === "parcelada"
                                ? `Parcelada ${c.total_parcelas}× · ${fc(c.valor)}/parcela`
                                : `Mensal · ${fc(c.valor)}/mês`}
                              {c.categoria_nome && ` · ${c.categoria_nome}`}
                              {vencidas > 0 && (
                                <span style={{ marginLeft: 8, color: "#dc2626", fontWeight: 600 }}>
                                  ⚠ {vencidas} vencida{vencidas > 1 ? "s" : ""}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="btn btn--ghost btn--sm" onClick={() => toggleExpand(c.id)}>
                              {expanded ? "Ocultar" : "Ver parcelas"}
                            </button>
                            <button className="btn btn--danger btn--sm" onClick={() => handleDelete(c.id)}>Excluir</button>
                          </div>
                        </div>
                        <div style={{ marginTop: 12 }}>
                          <div className="progress-bar" style={{ height: 6 }}>
                            <div className="progress-bar__fill" style={{
                              width: `${pct}%`, background: pct === 100 ? "#16a34a" : "#4f46e5",
                            }} />
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 4, color: "#64748b" }}>
                            <span>{pagas} de {totalP} pagas</span>
                            {proxima ? (
                              <span style={{ color: isOverdue(proxima.data_vencimento) ? "#dc2626" : "#64748b" }}>
                                Próxima: {new Date(proxima.data_vencimento + "T12:00:00").toLocaleDateString("pt-BR")}
                              </span>
                            ) : pct === 100 ? <span style={{ color: "#16a34a" }}>✓ Todas pagas</span> : null}
                          </div>
                        </div>
                      </div>
                      {expanded && (
                        <div style={{ borderTop: "1px solid #e2e8f0", padding: "10px 18px", background: "#f8fafc",
                          maxHeight: 320, overflowY: "auto" }}>
                          {c.parcelas?.map((p) => (
                            <div key={p.id} style={{
                              display: "flex", justifyContent: "space-between", alignItems: "center",
                              padding: "7px 10px", borderRadius: 6, marginBottom: 5,
                              background: p.pago ? "#f0fdf4" : isOverdue(p.data_vencimento) ? "#fff1f2" : "#fff",
                              border: `1px solid ${p.pago ? "#bbf7d0" : isOverdue(p.data_vencimento) ? "#fecaca" : "#e2e8f0"}`,
                            }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ fontSize: 11, color: "#94a3b8", minWidth: 32 }}>
                                  #{p.numero_parcela}{c.total_parcelas ? `/${c.total_parcelas}` : ""}
                                </span>
                                <span style={{ fontSize: 13 }}>
                                  {new Date(p.data_vencimento + "T12:00:00").toLocaleDateString("pt-BR")}
                                </span>
                                {p.pago
                                  ? <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 600 }}>✓ Pago</span>
                                  : isOverdue(p.data_vencimento)
                                    ? <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>Vencida</span>
                                    : null}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ fontWeight: 600, fontSize: 13 }}>{fc(p.valor)}</span>
                                <button className={`btn btn--sm ${p.pago ? "btn--ghost" : "btn--primary"}`}
                                  style={{ padding: "3px 10px", fontSize: 11 }}
                                  onClick={() => togglePago(p)}>
                                  {p.pago ? "Desfazer" : "Pagar"}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── CALENDÁRIO VIEW ─── */}
      {view === "calendario" && (
        <div className="panel">
          {/* Controls */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
            {/* View selector */}
            <div className="period-tabs">
              {[["semana","Semana"],["mes","Mês"],["ano","Ano"]].map(([v, l]) => (
                <button key={v} className={`period-tab${calView === v ? " period-tab--active" : ""}`}
                  onClick={() => { setCalView(v); setSelectedDay(null); }}>
                  {l}
                </button>
              ))}
            </div>
            {/* Nav */}
            <button className="btn btn--ghost" onClick={navPrev}>◀</button>
            <span style={{ fontWeight: 600, fontSize: 15, minWidth: 200, textAlign: "center" }}>{periodLabel()}</span>
            <button className="btn btn--ghost" onClick={navNext}>▶</button>
            <button className="btn btn--ghost btn--sm" onClick={goToday}>Hoje</button>
            {/* Gastos toggle */}
            <label style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}>
              <input type="checkbox" checked={showGastos} onChange={(e) => setShowGastos(e.target.checked)} />
              Mostrar gastos
            </label>
          </div>

          {/* Legenda */}
          <div style={{ display: "flex", gap: 14, marginBottom: 14, fontSize: 11, flexWrap: "wrap" }}>
            {[
              { bg: "#dbeafe", col: "#1d4ed8", label: "A pagar" },
              { bg: "#fee2e2", col: "#dc2626", label: "Vencida" },
              { bg: "#dcfce7", col: "#16a34a", label: "Paga" },
              ...(showGastos ? [{ bg: "#fff7ed", col: "#c2410c", label: "Gasto" }] : []),
            ].map((l) => (
              <span key={l.label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: l.bg, border: `1px solid ${l.col}`, display: "inline-block" }} />
                <span style={{ color: "#64748b" }}>{l.label}</span>
              </span>
            ))}
          </div>

          {/* ── Semana view ── */}
          {calView === "semana" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 20 }}>
              {weekDays.map((d) => <CalCell key={d} dateStr={d} isWide={true} />)}
            </div>
          )}

          {/* ── Mês view ── */}
          {calView === "mes" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginBottom: 20 }}>
              {DIAS_SEMANA.map((d) => (
                <div key={d} style={{ textAlign: "center", fontWeight: 600, fontSize: 11, color: "#64748b", padding: "4px 0" }}>{d}</div>
              ))}
              {calCells.map((dateStr, idx) =>
                dateStr
                  ? <CalCell key={dateStr} dateStr={dateStr} isWide={false} />
                  : <div key={`e-${idx}`} />
              )}
            </div>
          )}

          {/* ── Ano view ── */}
          {calView === "ano" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
              {anoStats.map((s) => (
                <div key={s.mes}
                  onClick={() => { setCalView("mes"); setCalMes(s.mes); setSelectedDay(null); }}
                  style={{
                    border: s.vencidas > 0 ? "1px solid #fecaca" : s.pendentes > 0 ? "1px solid #e2e8f0" : "1px solid #bbf7d0",
                    background: s.vencidas > 0 ? "#fff1f2" : s.pendentes > 0 ? "#fff" : "#f0fdf4",
                    borderRadius: 8, padding: "12px 14px", cursor: "pointer",
                  }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, color: "#1e293b" }}>
                    {MESES_CURTO[s.mes - 1]}
                  </div>
                  {s.count === 0 ? (
                    <div style={{ fontSize: 11, color: "#94a3b8" }}>Sem contas</div>
                  ) : (
                    <>
                      {s.vencidas > 0 && (
                        <div style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>⚠ {s.vencidas} vencida{s.vencidas > 1 ? "s" : ""}</div>
                      )}
                      {s.pendentes > 0 && (
                        <div style={{ fontSize: 11, color: "#d97706" }}>{s.pendentes} a pagar</div>
                      )}
                      {s.pagas > 0 && (
                        <div style={{ fontSize: 11, color: "#16a34a" }}>✓ {s.pagas} paga{s.pagas > 1 ? "s" : ""}</div>
                      )}
                      <div style={{ fontWeight: 700, fontSize: 13, marginTop: 6 }}>{fc(s.total)}</div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── Totais do período (semana/mês only) ── */}
          {calView !== "ano" && (
            <div style={{
              display: "grid",
              gridTemplateColumns: showGastos ? "repeat(4,1fr)" : "repeat(3,1fr)",
              gap: 10, marginBottom: 20,
              background: "#f8fafc", borderRadius: 8, padding: "12px 16px",
            }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#64748b" }}>Vencidas</div>
                <div style={{ fontWeight: 700, color: "#dc2626", fontSize: 15 }}>{fc(periodTotals.vencidas)}</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#64748b" }}>A pagar</div>
                <div style={{ fontWeight: 700, color: "#d97706", fontSize: 15 }}>{fc(periodTotals.pendentes)}</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#64748b" }}>Pagas</div>
                <div style={{ fontWeight: 700, color: "#16a34a", fontSize: 15 }}>{fc(periodTotals.pagas)}</div>
              </div>
              {showGastos && (
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 11, color: "#64748b" }}>Gastos</div>
                  <div style={{ fontWeight: 700, color: "#c2410c", fontSize: 15 }}>{fc(periodTotals.gastos)}</div>
                </div>
              )}
            </div>
          )}

          {/* ── Painel do dia selecionado ── */}
          <SelectedDayPanel />
        </div>
      )}
    </div>
  );
}
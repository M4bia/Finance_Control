import { useEffect, useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc = (v) => fmt.format(Number(v) || 0);
const COLORS = ["#8b5cf6","#a78bfa","#c084fc","#e879f9","#f472b6","#34d399","#60a5fa","#f9a825"];

const PERIODOS = [
  { id: "hoje",      label: "Hoje" },
  { id: "semana",    label: "Semana" },
  { id: "mes",       label: "Mês" },
  { id: "trimestre", label: "Trimestre" },
  { id: "ano",       label: "Ano" },
];

function getDateRange(periodo) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (periodo === "hoje") return { startDate: today, endDate: today };
  if (periodo === "semana") {
    const d = new Date(now); d.setDate(d.getDate() - 7);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }
  if (periodo === "mes") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: first.toISOString().slice(0, 10), endDate: today };
  }
  if (periodo === "trimestre") {
    const d = new Date(now); d.setMonth(d.getMonth() - 3);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }
  return { startDate: `${now.getFullYear()}-01-01`, endDate: today };
}

export default function Dashboard({ navigate }) {
  const [periodo, setPeriodo] = useState("mes");
  const [despesas, setDespesas] = useState([]);
  const [porCategoria, setPorCategoria] = useState([]);
  const [evolucao, setEvolucao] = useState([]);
  const [metas, setMetas]       = useState([]);
  const [contasBills, setContasBills] = useState([]);
  const [loading, setLoading] = useState(true);

  const { startDate, endDate } = useMemo(() => getDateRange(periodo), [periodo]);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({ startDate, endDate, limit: "15" }).toString();
    const qsCat = new URLSearchParams({ startDate, endDate }).toString();
    Promise.all([
      fetch(`/api/despesas?${qs}`, { credentials: "include" }).then((r) => r.json()),
      fetch(`/api/despesas/por-categoria?${qsCat}`, { credentials: "include" }).then((r) => r.json()),
      fetch("/api/despesas/evolucao-mensal", { credentials: "include" }).then((r) => r.json()),
      fetch("/api/metas", { credentials: "include" }).then((r) => r.json()),
      fetch("/api/contas", { credentials: "include" }).then((r) => r.json()),
    ])
      .then(([d, c, e, m, cb]) => {
        setDespesas(Array.isArray(d) ? d : []);
        setPorCategoria(Array.isArray(c) ? c : []);
        setEvolucao(Array.isArray(e) ? e : []);
        setMetas(Array.isArray(m) ? m : []);
        setContasBills(Array.isArray(cb) ? cb : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate]);

  // Usa porCategoria (sem limite de registros) para o total correto
  const total = useMemo(() => porCategoria.reduce((s, c) => s + Number(c.total), 0), [porCategoria]);
  const diasPeriodo = useMemo(() => {
    const diff = new Date(endDate) - new Date(startDate);
    return Math.max(1, Math.round(diff / 86400000) + 1);
  }, [startDate, endDate]);
  const mediaDiaria = total / diasPeriodo;
  const maiorGasto = useMemo(
    () => despesas.reduce((m, d) => (!m || Number(d.valor) > Number(m.valor) ? d : m), null),
    [despesas],
  );

  const contasStats = useMemo(() => {
    const today = new Date();
    const in7   = new Date(today.getTime() + 7 * 86400000);
    const m = today.getMonth(), y = today.getFullYear();
    const vencidas = [], proximas = [], pagas = [];
    contasBills.forEach((c) => {
      c.parcelas?.forEach((p) => {
        const due = new Date(p.data_vencimento + "T23:59:59");
        if (p.pago) {
          const paidAt = p.pago_em ? new Date(p.pago_em) : null;
          if (paidAt && paidAt.getMonth() === m && paidAt.getFullYear() === y)
            pagas.push({ ...p, descricao: c.descricao });
        } else if (due < today) {
          vencidas.push({ ...p, descricao: c.descricao });
        } else if (due <= in7) {
          proximas.push({ ...p, descricao: c.descricao });
        }
      });
    });
    const sum = (arr) => arr.reduce((s, p) => s + Number(p.valor), 0);
    return {
      vencidas: { items: vencidas, total: sum(vencidas), count: vencidas.length },
      proximas: { items: proximas, total: sum(proximas), count: proximas.length },
      pagas:    { items: pagas,    total: sum(pagas),    count: pagas.length    },
    };
  }, [contasBills]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Visão geral da sua situação financeira</p>
        </div>
        <div className="period-tabs">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button"
              className={`period-tab${periodo === p.id ? " period-tab--active" : ""}`}
              onClick={() => setPeriodo(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Cards ─── */}
      <div className="cards-grid">
        <div className="card">
          <span className="card__label">Total de gastos</span>
          <span className="card__value">{fc(total)}</span>
          <span className="card__sub">{despesas.length} lançamentos</span>
        </div>
        <div className="card">
          <span className="card__label">Média diária</span>
          <span className="card__value">{fc(mediaDiaria)}</span>
          <span className="card__sub">no período</span>
        </div>
        <div className="card">
          <span className="card__label">Maior gasto</span>
          <span className="card__value">{fc(maiorGasto?.valor)}</span>
          <span className="card__sub">{maiorGasto?.descricao?.substring(0, 28) || "—"}</span>
        </div>
        <div className="card">
          <span className="card__label">Categorias ativas</span>
          <span className="card__value card__value--neutral">{porCategoria.length}</span>
          <span className="card__sub">com lançamentos</span>
        </div>
      </div>

      {/* ─── Charts ─── */}
      <div className="charts-grid">
        <div className="panel">
          <h2 className="panel__title">Gastos por categoria</h2>
          {porCategoria.length === 0 ? (
            <p className="empty-msg">Nenhum dado no período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={porCategoria} dataKey="total" nameKey="categoria"
                  cx="50%" cy="50%" outerRadius={95}
                  label={({ categoria, percent }) => `${categoria} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false}>
                  {porCategoria.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => fc(v)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="panel">
          <h2 className="panel__title">Evolução mensal (6 meses)</h2>
          {evolucao.length === 0 ? (
            <p className="empty-msg">Nenhum dado disponível.</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={evolucao} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="mes" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => fc(v)} />
                <Bar dataKey="total" fill="#4f46e5" radius={[6, 6, 0, 0]} name="Total" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* ─── Recent + Goals ─── */}
      <div className="bottom-grid">
        <div className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Últimos lançamentos</h2>
            <button type="button" className="link-btn" onClick={() => navigate("despesas")}>Ver todos →</button>
          </div>
          {loading ? <p className="empty-msg">Carregando...</p> : despesas.length === 0 ? (
            <p className="empty-msg">Nenhuma despesa no período.</p>
          ) : (
            <div className="recent-list">
              {despesas.slice(0, 8).map((d) => (
                <div key={d.id} className="recent-item">
                  <div className="recent-item__info">
                    <span className="recent-item__desc">{d.descricao}</span>
                    <span className="recent-item__cat">{d.categoria_nome}</span>
                  </div>
                  <div className="recent-item__right">
                    <span className="recent-item__value">{fc(d.valor)}</span>
                    <span className="recent-item__date">
                      {new Date(d.data_ocorrencia).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Contas</h2>
            <button type="button" className="link-btn" onClick={() => navigate("contas")}>Ver todas →</button>
          </div>
          {contasBills.length === 0 ? (
            <p className="empty-msg">Nenhuma conta cadastrada.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Vencidas */}
              {contasStats.vencidas.count > 0 && (
                <div style={{ background: "#fff1f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: "#dc2626", fontSize: 13 }}>⚠ Vencidas</span>
                    <span style={{ fontWeight: 700, color: "#dc2626", fontSize: 14 }}>{fc(contasStats.vencidas.total)}</span>
                  </div>
                  {contasStats.vencidas.items.slice(0, 3).map((p, i) => (
                    <div key={i} style={{ fontSize: 12, color: "#7f1d1d", display: "flex", justifyContent: "space-between" }}>
                      <span>• {p.descricao}</span>
                      <span>{fc(p.valor)}</span>
                    </div>
                  ))}
                  {contasStats.vencidas.count > 3 && (
                    <div style={{ fontSize: 11, color: "#dc2626", marginTop: 2 }}>+{contasStats.vencidas.count - 3} mais</div>
                  )}
                </div>
              )}
              {/* Próximas (7 dias) */}
              {contasStats.proximas.count > 0 && (
                <div style={{ background: "#fffbeb", border: "1px solid #fed7aa", borderRadius: 8, padding: "10px 14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: "#d97706", fontSize: 13 }}>🕐 Próximas (7 dias)</span>
                    <span style={{ fontWeight: 700, color: "#d97706", fontSize: 14 }}>{fc(contasStats.proximas.total)}</span>
                  </div>
                  {contasStats.proximas.items.slice(0, 3).map((p, i) => (
                    <div key={i} style={{ fontSize: 12, color: "#78350f", display: "flex", justifyContent: "space-between" }}>
                      <span>• {p.descricao}</span>
                      <span>{new Date(p.data_vencimento + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
                    </div>
                  ))}
                </div>
              )}
              {/* Pagas este mês */}
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 700, color: "#16a34a", fontSize: 13 }}>✓ Pagas este mês</span>
                  <span style={{ fontWeight: 700, color: "#16a34a", fontSize: 14 }}>{fc(contasStats.pagas.total)}</span>
                </div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                  {contasStats.pagas.count} parcela{contasStats.pagas.count !== 1 ? "s" : ""} quitada{contasStats.pagas.count !== 1 ? "s" : ""}
                </div>
              </div>
              {contasStats.vencidas.count === 0 && contasStats.proximas.count === 0 && (
                <p style={{ fontSize: 13, color: "#64748b", textAlign: "center" }}>Nenhuma conta pendente.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

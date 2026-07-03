import { useEffect, useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc  = (v) => fmt.format(Number(v) || 0);
const COLORS = ["#8b5cf6","#a78bfa","#c084fc","#e879f9","#f472b6","#34d399","#60a5fa","#f9a825","#fb923c"];
const tickK  = (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Number(v.toFixed(0)));

function isOverdue(dateStr) { return new Date(dateStr + "T23:59:59") < new Date(); }

export default function Relatorios() {
  const [despesas, setDespesas]         = useState([]);
  const [porCategoria, setPorCategoria] = useState([]);
  const [parcelas, setParcelas]         = useState([]);
  const [loading, setLoading]           = useState(true);
  const [fonte, setFonte]               = useState("gastos"); // gastos | contas | ambos

  const firstOfMonth = () => {
    const d = new Date(); d.setDate(1);
    return d.toISOString().slice(0, 10);
  };
  const [startDate, setStartDate] = useState(firstOfMonth);
  const [endDate,   setEndDate]   = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    setLoading(true);
    const qs  = new URLSearchParams({ startDate, endDate, limit: "500" }).toString();
    const qsc = new URLSearchParams({ startDate, endDate }).toString();
    Promise.all([
      fetch(`/api/despesas?${qs}`,                            { credentials: "include" }).then((r) => r.json()),
      fetch(`/api/despesas/por-categoria?${qsc}`,             { credentials: "include" }).then((r) => r.json()),
      fetch(`/api/contas/calendario?startDate=${startDate}&endDate=${endDate}`, { credentials: "include" }).then((r) => r.json()),
    ])
      .then(([d, c, p]) => {
        setDespesas(Array.isArray(d) ? d : []);
        setPorCategoria(Array.isArray(c) ? c : []);
        setParcelas(Array.isArray(p) ? p : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate]);

  // ── Gastos computados ────────────────────────────────────────────────────
  // porCategoria (SUM no banco, sem limit) garante totalGastos correto
  const totalGastos = useMemo(
    () => porCategoria.reduce((s, c) => s + Number(c.total), 0),
    [porCategoria],
  );
  const maioresGastos = useMemo(
    () => [...despesas].sort((a, b) => Number(b.valor) - Number(a.valor)).slice(0, 10),
    [despesas],
  );
  const porForma = useMemo(() => {
    const map = {};
    despesas.forEach((d) => {
      const k = d.forma_pagamento_nome || "Não informado";
      map[k] = (map[k] || 0) + Number(d.valor);
    });
    return Object.entries(map)
      .map(([forma, total]) => ({ forma, total: Number(total.toFixed(2)) }))
      .sort((a, b) => b.total - a.total);
  }, [despesas]);


  // ── Contas computadas ─────────────────────────────────────────────────────
  const contasStats = useMemo(() => {
    let total = 0, pagas = 0, pendentes = 0, vencidas = 0;
    parcelas.forEach((p) => {
      const v = Number(p.valor);
      total += v;
      if (p.pago) pagas += v;
      else if (isOverdue(p.data_vencimento)) vencidas += v;
      else pendentes += v;
    });
    return { total, pagas, pendentes, vencidas };
  }, [parcelas]);

  // Stacked bar por conta (pago / pendente / vencido)
  const contasPorNome = useMemo(() => {
    const map = {};
    parcelas.forEach((p) => {
      const k = p.conta_descricao;
      if (!map[k]) map[k] = { name: k, pago: 0, pendente: 0, vencido: 0 };
      const v = Number(p.valor);
      if (p.pago) map[k].pago += v;
      else if (isOverdue(p.data_vencimento)) map[k].vencido += v;
      else map[k].pendente += v;
    });
    return Object.values(map)
      .sort((a, b) => (b.pago + b.pendente + b.vencido) - (a.pago + a.pendente + a.vencido))
      .slice(0, 8);
  }, [parcelas]);

  // Pie de status das contas
  const contasStatusPie = useMemo(() => {
    const s = contasStats;
    const result = [];
    if (s.pagas    > 0) result.push({ name: "Pagas",     value: Number(s.pagas.toFixed(2)),    fill: "#16a34a" });
    if (s.pendentes > 0) result.push({ name: "A pagar",  value: Number(s.pendentes.toFixed(2)), fill: "#4f46e5" });
    if (s.vencidas > 0) result.push({ name: "Vencidas",  value: Number(s.vencidas.toFixed(2)),  fill: "#dc2626" });
    return result;
  }, [contasStats]);


  const showGastos = fonte === "gastos" || fonte === "ambos";
  const showContas = fonte === "contas" || fonte === "ambos";

  return (
    <div className="page">
      {/* ─── Header ─── */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Relatórios</h1>
          <p className="page-subtitle">Análise detalhada dos seus gastos e contas</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input className="form-input" type="date" value={startDate}
            onChange={(e) => setStartDate(e.target.value)} style={{ width: 150 }} />
          <span style={{ color: "#94a3b8" }}>até</span>
          <input className="form-input" type="date" value={endDate}
            onChange={(e) => setEndDate(e.target.value)} style={{ width: 150 }} />
        </div>
      </div>

      {/* ─── Fonte tabs ─── */}
      <div style={{ display: "flex", marginBottom: 24 }}>
        <div className="period-tabs">
          {[["gastos","💸 Gastos"],["contas","📅 Contas"],["ambos","📊 Ambos"]].map(([v, l]) => (
            <button key={v} className={`period-tab${fonte === v ? " period-tab--active" : ""}`}
              style={{ minWidth: 110 }} onClick={() => setFonte(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="empty-msg">Carregando relatórios...</p>}

      {/* ─── Cards ─── */}
      <div className="cards-grid" style={{ marginBottom: 20 }}>

        {/* ── Gastos cards ── */}
        {fonte === "gastos" && (<>
          <div className="card">
            <span className="card__label">Total de gastos</span>
            <span className="card__value">{fc(totalGastos)}</span>
            <span className="card__sub">{despesas.length} lançamentos</span>
          </div>
          <div className="card">
            <span className="card__label">Maior gasto único</span>
            <span className="card__value">{fc(maioresGastos[0]?.valor)}</span>
            <span className="card__sub">{maioresGastos[0]?.descricao?.substring(0, 24) || "—"}</span>
          </div>
          <div className="card">
            <span className="card__label">Média por lançamento</span>
            <span className="card__value">
              {fc(despesas.length ? totalGastos / despesas.length : 0)}
            </span>
            <span className="card__sub">no período</span>
          </div>
        </>)}

        {/* ── Contas cards ── */}
        {fonte === "contas" && (<>
          <div className="card">
            <span className="card__label">Total contas</span>
            <span className="card__value">{fc(contasStats.total)}</span>
            <span className="card__sub">{parcelas.length} parcelas no período</span>
          </div>
          <div className="card">
            <span className="card__label">Pagas</span>
            <span className="card__value" style={{ color: "#16a34a" }}>{fc(contasStats.pagas)}</span>
            <span className="card__sub">{parcelas.filter((p) => p.pago).length} parcelas</span>
          </div>
          <div className="card">
            <span className="card__label">A pagar</span>
            <span className="card__value" style={{ color: "#d97706" }}>{fc(contasStats.pendentes)}</span>
            <span className="card__sub">
              {parcelas.filter((p) => !p.pago && !isOverdue(p.data_vencimento)).length} parcelas
            </span>
          </div>
          <div className="card"
            style={contasStats.vencidas > 0 ? { borderColor: "#fecaca", background: "#fff1f2" } : {}}>
            <span className="card__label">Vencidas</span>
            <span className="card__value" style={{ color: "#dc2626" }}>{fc(contasStats.vencidas)}</span>
            <span className="card__sub">
              {parcelas.filter((p) => !p.pago && isOverdue(p.data_vencimento)).length} parcelas em atraso
            </span>
          </div>
        </>)}

        {/* ── Ambos cards ── */}
        {fonte === "ambos" && (<>
          <div className="card">
            <span className="card__label">Total geral</span>
            <span className="card__value">{fc(totalGastos + contasStats.total)}</span>
            <span className="card__sub">gastos + contas no período</span>
          </div>
          <div className="card">
            <span className="card__label">Total de gastos</span>
            <span className="card__value">{fc(totalGastos)}</span>
            <span className="card__sub">{despesas.length} lançamentos</span>
          </div>
          <div className="card">
            <span className="card__label">Contas pagas</span>
            <span className="card__value" style={{ color: "#16a34a" }}>{fc(contasStats.pagas)}</span>
            <span className="card__sub">{parcelas.filter((p) => p.pago).length} parcelas</span>
          </div>
          <div className="card"
            style={contasStats.vencidas > 0 ? { borderColor: "#fecaca" } : {}}>
            <span className="card__label">Contas pendentes</span>
            <span className="card__value"
              style={{ color: contasStats.vencidas > 0 ? "#dc2626" : "#d97706" }}>
              {fc(contasStats.pendentes + contasStats.vencidas)}
            </span>
            <span className="card__sub">
              {contasStats.vencidas > 0 ? `incl. ${fc(contasStats.vencidas)} vencidas` : "a pagar"}
            </span>
          </div>
        </>)}
      </div>

      {/* ─── Gráficos linha 1: pizza ─── */}
      <div className={showGastos && showContas ? "charts-grid" : ""} style={{ marginBottom: 20 }}>
        {showGastos && (
          <div className="panel">
            <h2 className="panel__title">Gastos por categoria</h2>
            {porCategoria.length === 0 ? <p className="empty-msg">Sem dados no período.</p> : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={porCategoria} dataKey="total" nameKey="categoria"
                    cx="50%" cy="50%" outerRadius={95}
                    label={({ name, percent }) => percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : ""}
                    labelLine={false}>
                    {porCategoria.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fc(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        )}

        {showContas && (
          <div className="panel">
            <h2 className="panel__title">
              {fonte === "ambos" ? "Contas — distribuição por status" : "Distribuição das contas"}
            </h2>
            {parcelas.length === 0 ? <p className="empty-msg">Sem dados no período.</p> : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={contasStatusPie} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" outerRadius={95}
                    label={({ name, percent }) => percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : ""}
                    labelLine={false}>
                    {contasStatusPie.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fc(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        )}
      </div>

      {/* ─── Gráficos linha 2: barras ─── */}
      <div className={showGastos && showContas ? "charts-grid" : ""} style={{ marginBottom: 20 }}>
        {showGastos && (
          <div className="panel">
            <h2 className="panel__title">Gastos por forma de pagamento</h2>
            {porForma.length === 0 ? <p className="empty-msg">Sem dados.</p> : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={porForma} layout="vertical" margin={{ left: 85, right: 20, top: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tickFormatter={tickK} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="forma" tick={{ fontSize: 11 }} width={80} />
                  <Tooltip formatter={(v) => fc(v)} />
                  <Bar dataKey="total" fill="#8b5cf6" radius={[0, 6, 6, 0]} name="Total" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        )}

        {showContas && (
          <div className="panel">
            <h2 className="panel__title">Contas — pago vs pendente</h2>
            {contasPorNome.length === 0 ? <p className="empty-msg">Sem dados.</p> : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={contasPorNome} layout="vertical" margin={{ left: 95, right: 20, top: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tickFormatter={tickK} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={90} />
                  <Tooltip formatter={(v) => fc(v)} />
                  <Bar dataKey="pago"     fill="#16a34a" stackId="s" name="Pago" />
                  <Bar dataKey="pendente" fill="#4f46e5" stackId="s" name="Pendente" />
                  <Bar dataKey="vencido"  fill="#dc2626" stackId="s" name="Vencido" radius={[0, 6, 6, 0]} />
                  <Legend />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        )}
      </div>

      {/* ─── Tabelas ─── */}
      {showGastos && (
        <div className="panel" style={{ marginBottom: showContas ? 20 : 0 }}>
          <h2 className="panel__title">Top 10 maiores gastos</h2>
          {maioresGastos.length === 0 ? <p className="empty-msg">Sem dados.</p> : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>#</th><th>Descrição</th><th>Categoria</th><th>Data</th><th>Valor</th></tr>
                </thead>
                <tbody>
                  {maioresGastos.map((d, i) => (
                    <tr key={d.id}>
                      <td data-label="#">{i + 1}</td>
                      <td data-label="Descrição">{d.descricao}</td>
                      <td data-label="Categoria">{d.categoria_nome || "—"}</td>
                      <td data-label="Data">{new Date(d.data_ocorrencia).toLocaleDateString("pt-BR")}</td>
                      <td data-label="Valor" className="td-value">{fc(d.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showContas && (
        <div className="panel">
          <h2 className="panel__title">Detalhamento das contas no período</h2>
          {parcelas.length === 0 ? <p className="empty-msg">Sem dados.</p> : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th>Parcela</th>
                    <th>Categoria</th>
                    <th>Vencimento</th>
                    <th>Valor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...parcelas]
                    .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
                    .map((p) => {
                      const vencida  = !p.pago && isOverdue(p.data_vencimento);
                      const statusTxt = p.pago ? "Pago" : vencida ? "Vencida" : "Pendente";
                      const statusBg  = p.pago ? "#dcfce7" : vencida ? "#fee2e2" : "#dbeafe";
                      const statusCol = p.pago ? "#16a34a" : vencida ? "#dc2626" : "#1d4ed8";
                      return (
                        <tr key={p.id}>
                          <td data-label="Conta">{p.conta_descricao}</td>
                          <td data-label="Parcela">
                            {p.tipo === "parcelada"
                              ? `${p.numero_parcela}${p.total_parcelas ? `/${p.total_parcelas}` : ""}`
                              : `Rec. #${p.numero_parcela}`}
                          </td>
                          <td data-label="Categoria">{p.categoria_nome || "—"}</td>
                          <td data-label="Vencimento">
                            {new Date(p.data_vencimento + "T12:00:00").toLocaleDateString("pt-BR")}
                          </td>
                          <td data-label="Valor" className="td-value">{fc(p.valor)}</td>
                          <td data-label="Status">
                            <span style={{
                              padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 600,
                              background: statusBg, color: statusCol,
                            }}>
                              {statusTxt}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
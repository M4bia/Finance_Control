import { useEffect, useState } from "react";

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fc  = (v) => fmt.format(Number(v) || 0);

export default function Perfil({ user }) {
  const [resumo, setResumo] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/perfil/resumo", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setResumo(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const inicial = (user.name || "U").charAt(0).toUpperCase();

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Meu Perfil</h1>
          <p className="page-subtitle">Suas informações e estatísticas de uso</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 20, alignItems: "start" }}>
        {/* ─── Card identidade ─── */}
        <div className="panel" style={{ textAlign: "center" }}>
          <div style={{
            width: 80, height: 80, borderRadius: "50%", background: "#4f46e5",
            color: "#fff", fontSize: 32, fontWeight: 700,
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 16px",
          }}>
            {inicial}
          </div>
          <div style={{ fontWeight: 700, fontSize: 20 }}>{user.name}</div>
          <div style={{ color: "#64748b", fontSize: 14, marginTop: 4 }}>{user.email}</div>
          <div style={{ color: "#64748b", fontSize: 13, marginTop: 6 }}>
            📱 {user.phone || "Sem WhatsApp"}
          </div>
          {resumo?.membro_desde && (
            <div style={{ marginTop: 14, padding: "8px 0", borderTop: "1px solid #e2e8f0", fontSize: 12, color: "#94a3b8" }}>
              Membro desde {new Date(resumo.membro_desde).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
            </div>
          )}
        </div>

        {/* ─── Estatísticas ─── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="cards-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div className="card">
              <span className="card__label">Total lançado</span>
              <span className="card__value" style={{ fontSize: 22 }}>
                {loading ? "..." : resumo?.total_lancamentos ?? 0}
              </span>
              <span className="card__sub">despesas registradas</span>
            </div>
            <div className="card">
              <span className="card__label">Gasto acumulado</span>
              <span className="card__value" style={{ fontSize: 22 }}>
                {loading ? "..." : fc(resumo?.total_gasto)}
              </span>
              <span className="card__sub">em todos os períodos</span>
            </div>
            <div className="card">
              <span className="card__label">Média por gasto</span>
              <span className="card__value" style={{ fontSize: 22 }}>
                {loading ? "..." : fc(resumo?.media_valor)}
              </span>
              <span className="card__sub">valor médio</span>
            </div>
            <div className="card">
              <span className="card__label">Categoria mais usada</span>
              <span className="card__value card__value--neutral" style={{ fontSize: 18 }}>
                {loading ? "..." : (resumo?.categoria_mais_usada || "—")}
              </span>
              <span className="card__sub">em volume de gastos</span>
            </div>
          </div>

          {/* WhatsApp integration info */}
          <div className="panel">
            <h2 className="panel__title">Integração WhatsApp</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{
                width: 48, height: 48, borderRadius: "50%", background: "#dcfce7",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22,
              }}>
                📱
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {user.phone ? "Conectado" : "Não configurado"}
                </div>
                <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
                  {user.phone
                    ? `Número: ${user.phone} — gastos via WhatsApp ativos`
                    : "Nenhum número de WhatsApp vinculado"}
                </div>
              </div>
              {user.phone && (
                <span style={{
                  marginLeft: "auto", background: "#dcfce7", color: "#16a34a",
                  padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600,
                }}>
                  Ativo
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

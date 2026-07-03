export default function Configuracoes({ user }) {
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Configurações</h1>
          <p className="page-subtitle">Personalize o sistema</p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 700 }}>
        {/* Conta */}
        <div className="panel">
          <h2 className="panel__title">Conta</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div className="form-group">
              <label className="form-label">Nome</label>
              <input className="form-input" value={user.name} readOnly style={{ background: "#f8fafc", color: "#64748b" }} />
            </div>
            <div className="form-group">
              <label className="form-label">E-mail</label>
              <input className="form-input" value={user.email || "—"} readOnly style={{ background: "#f8fafc", color: "#64748b" }} />
            </div>
            <div className="form-group">
              <label className="form-label">WhatsApp</label>
              <input className="form-input" value={user.phone || "Não informado"} readOnly style={{ background: "#f8fafc", color: "#64748b" }} />
            </div>
          </div>
          <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 10 }}>
            Para alterar senha ou e-mail, utilize a tela de login com a opção "Esqueci minha senha".
          </p>
        </div>

        {/* Sistema */}
        <div className="panel">
          <h2 className="panel__title">Sistema</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>Moeda padrão</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>Usada em todos os lançamentos</div>
              </div>
              <span style={{ fontWeight: 600, color: "#4f46e5" }}>BRL (R$)</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>Formato de data</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>Padrão regional</div>
              </div>
              <span style={{ fontWeight: 600, color: "#4f46e5" }}>DD/MM/AAAA</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0" }}>
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>Idioma</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>Idioma da interface</div>
              </div>
              <span style={{ fontWeight: 600, color: "#4f46e5" }}>Português (BR)</span>
            </div>
          </div>
        </div>

        {/* Integração WhatsApp */}
        <div className="panel">
          <h2 className="panel__title">Integração WhatsApp</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}>
            <p style={{ color: "#475569" }}>
              Seus gastos são registrados automaticamente via WhatsApp. Envie mensagens como:
            </p>
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "12px 14px" }}>
              <code style={{ fontSize: 13, color: "#1e293b" }}>
                "gastei 50 reais no mercado"<br />
                "paguei 120 de uber"<br />
                "200 de aluguel"<br />
                "resumo" (ver total do mês)<br />
                "excluir" (remove o último gasto)
              </code>
            </div>
            <p style={{ fontSize: 12, color: "#94a3b8" }}>
              O número de WhatsApp associado à sua conta é: <strong>{user.phone || "não configurado"}</strong>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

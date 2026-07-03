import { useCallback, useEffect, useState } from "react";
import { authClient } from "./lib/authClient";
import LoginPage from "./LoginPage";
import Dashboard from "./pages/Dashboard";
import LancarGasto from "./pages/LancarGasto";
import Despesas from "./pages/Despesas";
import Categorias from "./pages/Categorias";
import FormasPagamento from "./pages/FormasPagamento";
import Relatorios from "./pages/Relatorios";
import Metas from "./pages/Metas";
import Contas from "./pages/Contas";
import Configuracoes from "./pages/Configuracoes";
import Perfil from "./pages/Perfil";
import "./App.css";

const NAV_ITEMS = [
  { id: "dashboard",  label: "Dashboard",           icon: "⊞" },
  { id: "lancar",     label: "Lançar Gasto",         icon: "＋" },
  { id: "despesas",   label: "Despesas",             icon: "≡" },
  { id: "categorias", label: "Categorias",           icon: "◈" },
  { id: "pagamento",  label: "Formas de Pagamento",  icon: "💳" },
  { id: "relatorios", label: "Relatórios",           icon: "📊" },
  { id: "contas",     label: "Contas",                icon: "📅" },
  { id: "metas",      label: "Metas",                icon: "🎯" },
  { id: "config",     label: "Configurações",        icon: "⚙" },
  { id: "perfil",     label: "Meu Perfil",           icon: "👤" },
];

const PAGES = {
  dashboard:  Dashboard,
  lancar:     LancarGasto,
  despesas:   Despesas,
  categorias: Categorias,
  pagamento:  FormasPagamento,
  relatorios: Relatorios,
  contas:     Contas,
  metas:      Metas,
  config:     Configuracoes,
  perfil:     Perfil,
};

function getPageFromHash() {
  const hash = window.location.hash.replace("#", "");
  return PAGES[hash] ? hash : "dashboard";
}

function MainLayout({ user, onLogout }) {
  const [page, setPage] = useState(getPageFromHash);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navigate = useCallback((id) => {
    window.location.hash = id;
    setPage(id);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    function onHashChange() {
      setPage(getPageFromHash());
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const Page = PAGES[page];
  const pageLabel = NAV_ITEMS.find((i) => i.id === page)?.label || "";

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      <nav className={`sidebar${sidebarOpen ? " sidebar--open" : ""}`}>
        <div className="sidebar__brand">
          <span className="sidebar__brand-icon">💸</span>
          <span className="sidebar__brand-name">FinanceControl</span>
        </div>

        <ul className="sidebar__nav">
          {NAV_ITEMS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`sidebar__item${page === item.id ? " sidebar__item--active" : ""}`}
                onClick={() => navigate(item.id)}
              >
                <span className="sidebar__icon">{item.icon}</span>
                <span className="sidebar__label">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="sidebar__footer">
          <div className="sidebar__user-info">
            <span className="sidebar__user-name">{user.name}</span>
            <span className="sidebar__user-phone">{user.phone || user.email}</span>
          </div>
          <button type="button" className="sidebar__logout" onClick={onLogout} title="Sair">
            ⏻
          </button>
        </div>
      </nav>

      <div className="app-content">
        <header className="mobile-header">
          <button type="button" className="hamburger" onClick={() => setSidebarOpen(true)}>
            ☰
          </button>
          <span className="mobile-header__title">{pageLabel}</span>
        </header>

        <Page user={user} onLogout={onLogout} navigate={navigate} />
      </div>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authClient.getSession()
      .then(({ data }) => setSession(data))
      .catch(() => setSession(null))
      .finally(() => setLoading(false));
  }, []);

  async function handleLogout() {
    await authClient.signOut().catch(() => {});
    setSession(null);
  }

  if (loading) return <div className="auth-loading"><p>Carregando...</p></div>;
  if (!session?.user) return <LoginPage onLogin={(data) => setSession(data)} />;
  return <MainLayout user={session.user} onLogout={handleLogout} />;
}

export default App;

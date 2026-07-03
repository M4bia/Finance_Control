import { useState } from "react";
import { authClient } from "./lib/authClient";

function normalizePhone(value) {
  let digits = value.replace(/\D/g, "");
  // Se o numero tem ate 11 digitos e nao começa com 55, assume Brasil e adiciona o DDI
  if (digits.length <= 11 && !digits.startsWith("55")) {
    digits = "55" + digits;
  }
  return digits;
}

export default function LoginPage({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function switchMode(next) {
    setMode(next);
    setError("");
    setPassword("");
    setConfirmPassword("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone.length < 12 || normalizedPhone.length > 13) {
      setError("Número inválido. Ex: 5534999999999 (DDI 55 + DDD + número) ou 34999999999 (sem DDI).");
      return;
    }

    if (mode === "register" && password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    if (password.length < 8) {
      setError("A senha deve ter pelo menos 8 caracteres.");
      return;
    }

    const email = `${normalizedPhone}@wa.internal`;
    setLoading(true);

    try {
      if (mode === "register") {
        const { data, error: authError } = await authClient.signUp.email({
          email,
          password,
          name: name.trim() || normalizedPhone,
          phone: normalizedPhone,
        });
        if (authError) throw new Error(authError.message || "Erro ao criar conta.");
        onLogin(data);
      } else {
        const { data, error: authError } = await authClient.signIn.email({
          email,
          password,
        });
        if (authError) throw new Error(authError.message || "Telefone ou senha incorretos.");
        onLogin(data);
      }
    } catch (err) {
      setError(err.message || "Ocorreu um erro. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <span className="login-icon">💬</span>
          <h1>Controle Financeiro</h1>
          <p className="login-subtitle">Registre seus gastos via WhatsApp</p>
        </div>

        <div className="login-tabs">
          <button
            type="button"
            className={`login-tab${mode === "login" ? " active" : ""}`}
            onClick={() => switchMode("login")}
          >
            Entrar
          </button>
          <button
            type="button"
            className={`login-tab${mode === "register" ? " active" : ""}`}
            onClick={() => switchMode("register")}
          >
            Cadastrar
          </button>
        </div>

        {error && <p className="login-error">{error}</p>}

        <form className="login-form" onSubmit={handleSubmit}>
          {mode === "register" && (
            <label className="login-field">
              Nome
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                required
                autoComplete="name"
              />
            </label>
          )}

          <label className="login-field">
            Seu número de WhatsApp
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="5534999999999"
              required
              autoComplete="tel"
            />
            <span className="login-hint">
              O número do <strong>seu celular</strong> (DDI + DDD + número). É com esse número que
              você enviará mensagens ao bot — não é o número do bot.
            </span>
          </label>

          <label className="login-field">
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              required
              minLength={8}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
            />
          </label>

          {mode === "register" && (
            <label className="login-field">
              Confirmar senha
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a senha"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </label>
          )}

          <button type="submit" className="login-submit" disabled={loading}>
            {loading
              ? "Aguarde..."
              : mode === "login"
              ? "Entrar"
              : "Criar conta"}
          </button>
        </form>

        {mode === "register" && (
          <p className="login-info">
            Após o cadastro, envie mensagens <strong>do número{" "}
            {normalizePhone(phone) || "cadastrado"}</strong> para o número do bot no
            WhatsApp. Cada mensagem enviada ficará vinculada à sua conta.
          </p>
        )}
      </div>
    </div>
  );
}

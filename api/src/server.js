import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import pg from "pg";
import { betterAuth } from "better-auth";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";

dotenv.config();

const { Pool } = pg;
const app = express();

const PORT = Number(process.env.PORT || 3001);
const AUTH_DATABASE_URL =
  process.env.AUTH_DATABASE_URL || "postgresql://n8n:n8n123@localhost:5432/auth_db";
const BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET || "segredo-desenvolvimento-local-trocar-em-producao";
const BETTER_AUTH_URL =
  process.env.BETTER_AUTH_URL || "http://localhost:5173";
const EVOLUTION_API_URL = (process.env.EVOLUTION_API_URL || "").trim();
const EVOLUTION_API_KEY = (process.env.EVOLUTION_API_KEY || "").trim();
const EVOLUTION_INSTANCE = (process.env.EVOLUTION_INSTANCE || "").trim();

const authPool = new Pool({ connectionString: AUTH_DATABASE_URL });

// ─── Better Auth ────────────────────────────────────────────────────────────

const auth = betterAuth({
  database: authPool,
  emailAndPassword: { enabled: true },
  user: {
    modelName: "usuario",
    additionalFields: {
      phone: {
        type: "string",
        required: true,
        unique: true,
        fieldName: "phone",
      },
    },
  },
  session:      { modelName: "sessao"     },
  account:      { modelName: "conta"      },
  verification: { modelName: "verificacao" },
  secret: BETTER_AUTH_SECRET,
  baseURL: BETTER_AUTH_URL,
  basePath: "/api/auth",
  trustedOrigins: [
    BETTER_AUTH_URL,
    "http://localhost:5173",
    "http://localhost",
  ],
});

// ─── Express setup ──────────────────────────────────────────────────────────

app.use(
  cors({
    origin: [BETTER_AUTH_URL, "http://localhost:5173", "http://localhost"],
    credentials: true,
  }),
);
app.use(express.json());

app.use(async (req, res, next) => {
  if (req.url.startsWith("/api/auth")) {
    return toNodeHandler(auth)(req, res);
  }
  next();
});

// ─── Helpers ────────────────────────────────────────────────────────────────

function parseDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

// Para filtros de endDate: inclui o dia inteiro (até 23:59:59.999 UTC)
function parseDateEnd(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setUTCHours(23, 59, 59, 999);
  return parsed.toISOString();
}

function sanitizePhone(value) {
  if (!value) return "";
  return String(value).replace(/\D/g, "");
}

async function requireAuth(req, res, next) {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session?.user) {
      return res.status(401).json({ message: "Nao autenticado." });
    }
    req.user = session.user;

    if (!req.user.phone) {
      const r = await authPool.query('SELECT phone FROM usuario WHERE id = $1', [req.user.id]);
      req.user.phone = sanitizePhone(r.rows[0]?.phone || "");
    }

    // Garante categorias padrao para usuarios antigos (trigger nao rodou na epoca)
    await authPool.query(
      `INSERT INTO categorias (usuario_id, nome, padrao)
       SELECT $1, c.nome, true FROM (VALUES
         ('Mercado'),('Lazer'),('Educacao'),('Viagem'),
         ('Transporte'),('Saude'),('Moradia'),('Outros')
       ) AS c(nome)
       ON CONFLICT (usuario_id, nome) DO NOTHING`,
      [req.user.id],
    );

    next();
  } catch {
    res.status(401).json({ message: "Sessao invalida." });
  }
}

// ─── Saude ──────────────────────────────────────────────────────────────────

app.get("/api/health", async (_req, res) => {
  try {
    await authPool.query("SELECT 1");
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// ─── Despesas ───────────────────────────────────────────────────────────────

app.get("/api/despesas", requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 500);
  const categoriaId = req.query.categoria_id ? Number(req.query.categoria_id) : null;
  const startDate = parseDate(req.query.startDate);
  const endDate   = parseDateEnd(req.query.endDate);

  if ((req.query.startDate && !startDate) || (req.query.endDate && !endDate)) {
    return res.status(400).json({ message: "Periodo invalido." });
  }

  try {
    const conditions = ["d.usuario_id = $1", "d.excluido_em IS NULL"];
    const values = [req.user.id];

    if (categoriaId && !Number.isNaN(categoriaId)) {
      values.push(categoriaId);
      conditions.push(`d.categoria_id = $${values.length}`);
    }
    if (startDate) {
      values.push(startDate);
      conditions.push(`d.data_ocorrencia >= $${values.length}::timestamptz`);
    }
    if (endDate) {
      values.push(endDate);
      conditions.push(`d.data_ocorrencia <= $${values.length}::timestamptz`);
    }

    values.push(limit);
    const { rows } = await authPool.query(
      `SELECT d.id, d.usuario_id, d.categoria_id,
              COALESCE(c.nome, 'Outros') AS categoria_nome,
              d.forma_pagamento_id, fp.nome AS forma_pagamento_nome,
              d.descricao, d.mensagem_original,
              d.valor::float8 AS valor, d.moeda,
              d.data_ocorrencia, d.origem, d.status,
              d.observacoes, d.criado_em, d.atualizado_em
       FROM despesas d
       LEFT JOIN categorias c ON c.id = d.categoria_id
       LEFT JOIN formas_pagamento fp ON fp.id = d.forma_pagamento_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY d.data_ocorrencia DESC
       LIMIT $${values.length}`,
      values,
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar despesas.", details: error.message });
  }
});

app.get("/api/despesas/evolucao-mensal", requireAuth, async (req, res) => {
  try {
    const { rows } = await authPool.query(
      `SELECT TO_CHAR(DATE_TRUNC('month', data_ocorrencia), 'Mon/YY') AS mes,
              DATE_TRUNC('month', data_ocorrencia) AS mes_data,
              ROUND(SUM(valor)::numeric, 2)::float8 AS total
       FROM despesas
       WHERE usuario_id = $1 AND excluido_em IS NULL
         AND data_ocorrencia >= NOW() - INTERVAL '6 months'
       GROUP BY mes_data, mes
       ORDER BY mes_data ASC`,
      [req.user.id],
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar evolucao mensal.", details: error.message });
  }
});

app.get("/api/despesas/por-categoria", requireAuth, async (req, res) => {
  const startDate = parseDate(req.query.startDate);
  const endDate   = parseDateEnd(req.query.endDate);

  if ((req.query.startDate && !startDate) || (req.query.endDate && !endDate)) {
    return res.status(400).json({ message: "Periodo invalido." });
  }

  try {
    const conditions = ["d.usuario_id = $1", "d.excluido_em IS NULL"];
    const values = [req.user.id];

    if (startDate) {
      values.push(startDate);
      conditions.push(`d.data_ocorrencia >= $${values.length}::timestamptz`);
    }
    if (endDate) {
      values.push(endDate);
      conditions.push(`d.data_ocorrencia <= $${values.length}::timestamptz`);
    }

    const { rows } = await authPool.query(
      `SELECT COALESCE(c.nome, 'Outros') AS categoria,
              ROUND(SUM(d.valor)::numeric, 2)::float8 AS total
       FROM despesas d
       LEFT JOIN categorias c ON c.id = d.categoria_id
       WHERE ${conditions.join(" AND ")}
       GROUP BY c.nome
       ORDER BY total DESC`,
      values,
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao consolidar por categoria.", details: error.message });
  }
});

app.post("/api/despesas", requireAuth, async (req, res) => {
  const {
    descricao, valor, categoria_id, forma_pagamento_id,
    moeda, data_ocorrencia, observacoes, status,
  } = req.body;
  const normalizedValor = Number(valor);
  const normalizedDate = parseDate(data_ocorrencia);

  if (!descricao?.trim() || Number.isNaN(normalizedValor) || normalizedValor <= 0 || !normalizedDate) {
    return res.status(400).json({ message: "Campos obrigatorios invalidos." });
  }

  try {
    let resolvedCategoriaId = categoria_id ? Number(categoria_id) : null;
    if (!resolvedCategoriaId) {
      const { rows: catRows } = await authPool.query(
        `INSERT INTO categorias (usuario_id, nome, padrao) VALUES ($1, 'Outros', true)
         ON CONFLICT (usuario_id, nome) DO UPDATE SET atualizado_em = NOW()
         RETURNING id`,
        [req.user.id],
      );
      resolvedCategoriaId = catRows[0].id;
    }

    const { rows } = await authPool.query(
      `INSERT INTO despesas
         (usuario_id, categoria_id, forma_pagamento_id, descricao, valor,
          moeda, data_ocorrencia, origem, status, observacoes)
       VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, 'manual', $8, $9)
       RETURNING id, usuario_id, categoria_id, descricao,
                 valor::float8 AS valor, moeda, data_ocorrencia,
                 origem, status, observacoes, criado_em`,
      [
        req.user.id, resolvedCategoriaId, forma_pagamento_id || null,
        descricao.trim(), normalizedValor, moeda || "BRL",
        normalizedDate, status || "pago", observacoes || null,
      ],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao criar despesa.", details: error.message });
  }
});

app.put("/api/despesas/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const {
    descricao, valor, categoria_id, forma_pagamento_id,
    moeda, data_ocorrencia, observacoes, status,
  } = req.body;
  const normalizedValor = Number(valor);
  const normalizedDate = parseDate(data_ocorrencia);

  if (
    !Number.isInteger(id) || id <= 0 ||
    !descricao?.trim() || Number.isNaN(normalizedValor) ||
    normalizedValor <= 0 || !normalizedDate
  ) {
    return res.status(400).json({ message: "Campos obrigatorios invalidos." });
  }

  try {
    const existing = await authPool.query(
      "SELECT usuario_id FROM despesas WHERE id = $1 AND excluido_em IS NULL",
      [id],
    );
    if (!existing.rows.length) return res.status(404).json({ message: "Despesa nao encontrada." });
    if (existing.rows[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });

    const { rows } = await authPool.query(
      `UPDATE despesas
       SET descricao = $1, valor = $2, categoria_id = $3, forma_pagamento_id = $4,
           moeda = $5, data_ocorrencia = $6::timestamptz, status = $7,
           observacoes = $8, atualizado_em = NOW()
       WHERE id = $9
       RETURNING id, usuario_id, categoria_id, descricao,
                 valor::float8 AS valor, moeda, data_ocorrencia,
                 origem, status, observacoes, atualizado_em`,
      [
        descricao.trim(), normalizedValor, categoria_id || null,
        forma_pagamento_id || null, moeda || "BRL", normalizedDate,
        status || "pago", observacoes || null, id,
      ],
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao editar despesa.", details: error.message });
  }
});

app.delete("/api/despesas/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Id invalido." });
  }

  try {
    const existing = await authPool.query(
      "SELECT usuario_id FROM despesas WHERE id = $1 AND excluido_em IS NULL",
      [id],
    );
    if (!existing.rows.length) return res.status(404).json({ message: "Despesa nao encontrada." });
    if (existing.rows[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });

    await authPool.query(
      "UPDATE despesas SET excluido_em = NOW(), atualizado_em = NOW() WHERE id = $1",
      [id],
    );
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ message: "Erro ao excluir despesa.", details: error.message });
  }
});

// ─── Categorias ─────────────────────────────────────────────────────────────

app.get("/api/categorias", requireAuth, async (req, res) => {
  try {
    const { rows } = await authPool.query(
      `SELECT id, nome, cor, icone, padrao, criado_em
       FROM categorias WHERE usuario_id = $1
       ORDER BY padrao DESC, nome ASC`,
      [req.user.id],
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar categorias.", details: error.message });
  }
});

app.post("/api/categorias", requireAuth, async (req, res) => {
  const { nome, cor, icone } = req.body;
  if (!nome?.trim()) return res.status(400).json({ message: "Nome obrigatorio." });
  try {
    const { rows } = await authPool.query(
      `INSERT INTO categorias (usuario_id, nome, cor, icone, padrao)
       VALUES ($1, $2, $3, $4, false)
       ON CONFLICT (usuario_id, nome) DO UPDATE
         SET cor = EXCLUDED.cor, icone = EXCLUDED.icone, atualizado_em = NOW()
       RETURNING id, nome, cor, icone, padrao`,
      [req.user.id, nome.trim(), cor || null, icone || null],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao criar categoria.", details: error.message });
  }
});

app.put("/api/categorias/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { nome, cor, icone } = req.body;
  if (!Number.isInteger(id) || !nome?.trim()) return res.status(400).json({ message: "Dados invalidos." });
  try {
    const { rows } = await authPool.query(
      `UPDATE categorias SET nome=$1, cor=$2, icone=$3, atualizado_em=NOW()
       WHERE id=$4 AND usuario_id=$5 RETURNING id, nome, cor, icone, padrao`,
      [nome.trim(), cor || null, icone || null, id, req.user.id],
    );
    if (!rows.length) return res.status(404).json({ message: "Categoria nao encontrada." });
    res.json(rows[0]);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/categorias/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Id invalido." });
  try {
    const { rows: ex } = await authPool.query("SELECT usuario_id, padrao FROM categorias WHERE id=$1", [id]);
    if (!ex.length) return res.status(404).json({ message: "Nao encontrada." });
    if (ex[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });
    if (ex[0].padrao) return res.status(400).json({ message: "Categorias padrao nao podem ser excluidas." });
    await authPool.query("UPDATE despesas SET categoria_id=NULL WHERE categoria_id=$1 AND usuario_id=$2", [id, req.user.id]);
    await authPool.query("DELETE FROM categorias WHERE id=$1", [id]);
    res.status(204).send();
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ─── Formas de pagamento ─────────────────────────────────────────────────────

app.get("/api/formas-pagamento", requireAuth, async (req, res) => {
  try {
    const { rows } = await authPool.query(
      `SELECT id, nome, tipo, dia_fechamento, dia_vencimento
       FROM formas_pagamento WHERE usuario_id = $1
       ORDER BY nome ASC`,
      [req.user.id],
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar formas de pagamento.", details: error.message });
  }
});

app.post("/api/formas-pagamento", requireAuth, async (req, res) => {
  const { nome, tipo, dia_fechamento, dia_vencimento } = req.body;
  if (!nome?.trim()) return res.status(400).json({ message: "Nome obrigatorio." });
  const tiposValidos = ["debito", "credito", "pix", "dinheiro", "outros"];
  const tipoNormalizado = tiposValidos.includes(tipo) ? tipo : "outros";
  try {
    const { rows } = await authPool.query(
      `INSERT INTO formas_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (usuario_id, nome) DO UPDATE
         SET tipo = EXCLUDED.tipo, dia_fechamento = EXCLUDED.dia_fechamento,
             dia_vencimento = EXCLUDED.dia_vencimento, atualizado_em = NOW()
       RETURNING id, nome, tipo, dia_fechamento, dia_vencimento`,
      [req.user.id, nome.trim(), tipoNormalizado, dia_fechamento || null, dia_vencimento || null],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao criar forma de pagamento.", details: error.message });
  }
});

app.put("/api/formas-pagamento/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { nome, tipo, dia_fechamento, dia_vencimento } = req.body;
  if (!Number.isInteger(id) || !nome?.trim()) return res.status(400).json({ message: "Dados invalidos." });
  const tiposValidos = ["debito", "credito", "pix", "dinheiro", "outros"];
  const tipoNorm = tiposValidos.includes(tipo) ? tipo : "outros";
  try {
    const { rows } = await authPool.query(
      `UPDATE formas_pagamento SET nome=$1, tipo=$2, dia_fechamento=$3, dia_vencimento=$4, atualizado_em=NOW()
       WHERE id=$5 AND usuario_id=$6 RETURNING id, nome, tipo, dia_fechamento, dia_vencimento`,
      [nome.trim(), tipoNorm, dia_fechamento || null, dia_vencimento || null, id, req.user.id],
    );
    if (!rows.length) return res.status(404).json({ message: "Nao encontrada." });
    res.json(rows[0]);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

app.delete("/api/formas-pagamento/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Id invalido." });
  try {
    const { rows: ex } = await authPool.query("SELECT usuario_id FROM formas_pagamento WHERE id=$1", [id]);
    if (!ex.length) return res.status(404).json({ message: "Nao encontrada." });
    if (ex[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });
    await authPool.query("UPDATE despesas SET forma_pagamento_id=NULL WHERE forma_pagamento_id=$1 AND usuario_id=$2", [id, req.user.id]);
    await authPool.query("DELETE FROM formas_pagamento WHERE id=$1", [id]);
    res.status(204).send();
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ─── Metas ───────────────────────────────────────────────────────────────────

app.get("/api/metas", requireAuth, async (req, res) => {
  try {
    const { rows } = await authPool.query(
      `SELECT m.id, m.usuario_id, m.categoria_id, c.nome AS categoria_nome,
              m.titulo, m.valor_meta::float8 AS valor_meta, m.tipo_periodo,
              m.data_inicio, m.data_fim, m.criado_em,
              COALESCE((
                SELECT ROUND(SUM(d.valor)::numeric, 2)::float8
                FROM despesas d
                WHERE d.usuario_id = m.usuario_id
                  AND d.excluido_em IS NULL
                  AND (m.categoria_id IS NULL OR d.categoria_id = m.categoria_id)
                  AND d.data_ocorrencia >= CASE m.tipo_periodo
                    WHEN 'diario'        THEN DATE_TRUNC('day',   NOW())
                    WHEN 'semanal'       THEN DATE_TRUNC('week',  NOW())
                    WHEN 'mensal'        THEN DATE_TRUNC('month', NOW())
                    WHEN 'anual'         THEN DATE_TRUNC('year',  NOW())
                    ELSE m.data_inicio::timestamptz
                  END
                  AND d.data_ocorrencia <= COALESCE(m.data_fim::timestamptz + INTERVAL '1 day', NOW())
              ), 0)::float8 AS gasto_atual
       FROM metas m
       LEFT JOIN categorias c ON c.id = m.categoria_id
       WHERE m.usuario_id = $1
       ORDER BY m.criado_em DESC`,
      [req.user.id],
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar metas.", details: error.message });
  }
});

app.post("/api/metas", requireAuth, async (req, res) => {
  const { titulo, valor_meta, categoria_id, tipo_periodo, data_inicio, data_fim } = req.body;
  if (!titulo?.trim() || !valor_meta || !data_inicio) {
    return res.status(400).json({ message: "Campos obrigatorios: titulo, valor_meta, data_inicio." });
  }
  try {
    const { rows } = await authPool.query(
      `INSERT INTO metas (usuario_id, categoria_id, titulo, valor_meta, tipo_periodo, data_inicio, data_fim)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, usuario_id, categoria_id, titulo, valor_meta::float8, tipo_periodo, data_inicio, data_fim`,
      [req.user.id, categoria_id || null, titulo.trim(), Number(valor_meta),
       tipo_periodo || "mensal", data_inicio, data_fim || null],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao criar meta.", details: error.message });
  }
});

app.delete("/api/metas/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Id invalido." });
  try {
    const existing = await authPool.query("SELECT usuario_id FROM metas WHERE id = $1", [id]);
    if (!existing.rows.length) return res.status(404).json({ message: "Meta nao encontrada." });
    if (existing.rows[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });
    await authPool.query("DELETE FROM metas WHERE id = $1", [id]);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ message: "Erro ao excluir meta.", details: error.message });
  }
});

app.put("/api/metas/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { titulo, valor_meta, categoria_id, tipo_periodo, data_inicio, data_fim } = req.body;
  if (!Number.isInteger(id) || !titulo?.trim() || !valor_meta || !data_inicio) {
    return res.status(400).json({ message: "Campos obrigatorios: titulo, valor_meta, data_inicio." });
  }
  try {
    const { rows } = await authPool.query(
      `UPDATE metas SET titulo=$1, valor_meta=$2, categoria_id=$3, tipo_periodo=$4,
              data_inicio=$5, data_fim=$6, atualizado_em=NOW()
       WHERE id=$7 AND usuario_id=$8
       RETURNING id, titulo, valor_meta::float8, categoria_id, tipo_periodo, data_inicio, data_fim`,
      [titulo.trim(), Number(valor_meta), categoria_id || null, tipo_periodo || "mensal",
       data_inicio, data_fim || null, id, req.user.id],
    );
    if (!rows.length) return res.status(404).json({ message: "Meta nao encontrada." });
    res.json(rows[0]);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// ─── Orcamentos ──────────────────────────────────────────────────────────────

app.get("/api/orcamentos", requireAuth, async (req, res) => {
  const mes = req.query.mes ? Number(req.query.mes) : new Date().getMonth() + 1;
  const ano = req.query.ano ? Number(req.query.ano) : new Date().getFullYear();
  try {
    const { rows } = await authPool.query(
      `SELECT o.id, o.usuario_id, o.categoria_id, c.nome AS categoria_nome,
              o.valor_limite::float8 AS valor_limite, o.mes, o.ano,
              COALESCE(SUM(d.valor), 0)::float8 AS valor_gasto
       FROM orcamentos o
       LEFT JOIN categorias c ON c.id = o.categoria_id
       LEFT JOIN despesas d ON d.categoria_id = o.categoria_id
         AND d.usuario_id = o.usuario_id
         AND EXTRACT(MONTH FROM d.data_ocorrencia) = o.mes
         AND EXTRACT(YEAR  FROM d.data_ocorrencia) = o.ano
         AND d.excluido_em IS NULL
       WHERE o.usuario_id = $1 AND o.mes = $2 AND o.ano = $3
       GROUP BY o.id, c.nome
       ORDER BY c.nome`,
      [req.user.id, mes, ano],
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Erro ao buscar orcamentos.", details: error.message });
  }
});

app.post("/api/orcamentos", requireAuth, async (req, res) => {
  const { categoria_id, valor_limite, mes, ano } = req.body;
  if (!categoria_id || !valor_limite || !mes || !ano) {
    return res.status(400).json({ message: "Campos obrigatorios: categoria_id, valor_limite, mes, ano." });
  }
  try {
    const { rows } = await authPool.query(
      `INSERT INTO orcamentos (usuario_id, categoria_id, valor_limite, mes, ano)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (usuario_id, categoria_id, mes, ano)
         DO UPDATE SET valor_limite = EXCLUDED.valor_limite
       RETURNING id, usuario_id, categoria_id, valor_limite::float8, mes, ano`,
      [req.user.id, Number(categoria_id), Number(valor_limite), Number(mes), Number(ano)],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Erro ao salvar orcamento.", details: error.message });
  }
});

// ─── Perfil ──────────────────────────────────────────────────────────────────

app.get("/api/perfil/resumo", requireAuth, async (req, res) => {
  try {
    const { rows } = await authPool.query(
      `SELECT COUNT(*)::int AS total_lancamentos,
              COALESCE(SUM(valor), 0)::float8 AS total_gasto,
              COALESCE(AVG(valor), 0)::float8 AS media_valor,
              COALESCE((
                SELECT c.nome FROM despesas d2
                LEFT JOIN categorias c ON c.id = d2.categoria_id
                WHERE d2.usuario_id = $1 AND d2.excluido_em IS NULL
                GROUP BY c.nome ORDER BY COUNT(*) DESC LIMIT 1
              ), 'Nenhuma') AS categoria_mais_usada,
              u."createdAt" AS membro_desde
       FROM despesas d
       JOIN usuario u ON u."id" = d.usuario_id
       WHERE d.usuario_id = $1 AND d.excluido_em IS NULL
       GROUP BY u."createdAt"`,
      [req.user.id],
    );
    res.json(rows[0] || { total_lancamentos: 0, total_gasto: 0, media_valor: 0, categoria_mais_usada: "Nenhuma" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ─── Contas Programadas (Parceladas / Recorrentes) ───────────────────────────

function gerarParcelas(tipo, { total_parcelas, data_inicio, dia_vencimento, meses_ativos, data_fim, valor }) {
  const parcelas = [];
  const [sy, sm, sd] = data_inicio.split("-").map(Number);

  if (tipo === "parcelada") {
    for (let i = 0; i < total_parcelas; i++) {
      const totalM = sm - 1 + i;
      const year   = sy + Math.floor(totalM / 12);
      const month  = (totalM % 12) + 1;
      const maxDay = new Date(Date.UTC(year, month, 0)).getDate();
      const day    = Math.min(sd, maxDay);
      parcelas.push({
        numero_parcela:  i + 1,
        data_vencimento: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        valor,
      });
    }
  } else {
    // recorrente: gera até 12 meses (ou até data_fim se informada, máx 36 meses)
    const maxIter = data_fim ? 36 : 12;
    let n = 1;
    for (let i = 0; i < maxIter && n <= 60; i++) {
      const totalM   = sm - 1 + i;
      const curYear  = sy + Math.floor(totalM / 12);
      const curMonth = (totalM % 12) + 1;
      if (data_fim) {
        const [ey, em] = data_fim.split("-").map(Number);
        if (curYear > ey || (curYear === ey && curMonth > em)) break;
      }
      if (meses_ativos && meses_ativos.length > 0 && !meses_ativos.includes(curMonth)) continue;
      const maxDay = new Date(Date.UTC(curYear, curMonth, 0)).getDate();
      const day    = Math.min(dia_vencimento, maxDay);
      parcelas.push({
        numero_parcela:  n++,
        data_vencimento: `${curYear}-${String(curMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        valor,
      });
    }
  }
  return parcelas;
}

// ── Calendário deve vir ANTES de /:id para não ser capturado pelo parâmetro ──
app.get("/api/contas/calendario", requireAuth, async (req, res) => {
  try {
    let filter, values;
    if (req.query.startDate && req.query.endDate) {
      filter  = "pp.data_vencimento >= $2 AND pp.data_vencimento <= $3";
      values  = [req.user.id, req.query.startDate, req.query.endDate];
    } else {
      const mes = Number(req.query.mes) || new Date().getMonth() + 1;
      const ano = Number(req.query.ano) || new Date().getFullYear();
      filter  = "EXTRACT(MONTH FROM pp.data_vencimento)=$2 AND EXTRACT(YEAR FROM pp.data_vencimento)=$3";
      values  = [req.user.id, mes, ano];
    }
    const { rows } = await authPool.query(
      `SELECT pp.id, pp.conta_id, pp.numero_parcela,
              pp.data_vencimento::text, pp.valor::float8,
              pp.pago, pp.pago_em,
              cp.descricao AS conta_descricao, cp.tipo, cp.total_parcelas,
              cat.nome AS categoria_nome
       FROM parcelas_programadas pp
       JOIN contas_programadas cp ON cp.id = pp.conta_id
       LEFT JOIN categorias cat ON cat.id = cp.categoria_id
       WHERE cp.usuario_id = $1 AND ${filter} AND cp.ativo = TRUE
       ORDER BY pp.data_vencimento, cp.descricao`,
      values,
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/contas", requireAuth, async (req, res) => {
  try {
    const { rows: lista } = await authPool.query(
      `SELECT cp.id, cp.descricao, cp.valor::float8, cp.categoria_id,
              cat.nome AS categoria_nome, cp.tipo, cp.total_parcelas,
              cp.dia_vencimento, cp.meses_ativos, cp.data_inicio, cp.data_fim,
              cp.ativo, cp.criado_em
       FROM contas_programadas cp
       LEFT JOIN categorias cat ON cat.id = cp.categoria_id
       WHERE cp.usuario_id = $1 AND cp.ativo = TRUE
       ORDER BY cp.criado_em DESC`,
      [req.user.id],
    );
    const contas = await Promise.all(lista.map(async (cp) => {
      const { rows: parcelas } = await authPool.query(
        `SELECT id, numero_parcela, data_vencimento::text, valor::float8, pago, pago_em
         FROM parcelas_programadas WHERE conta_id = $1 ORDER BY numero_parcela`,
        [cp.id],
      );
      return { ...cp, parcelas };
    }));
    res.json(contas);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post("/api/contas", requireAuth, async (req, res) => {
  const { descricao, valor, categoria_id, tipo, total_parcelas,
          data_inicio, dia_vencimento, meses_ativos, data_fim } = req.body;
  if (!descricao?.trim() || !valor || !data_inicio || !tipo) {
    return res.status(400).json({ message: "Campos obrigatorios: descricao, valor, tipo, data_inicio." });
  }
  if (tipo === "parcelada" && (Number(total_parcelas) < 1 || Number(total_parcelas) > 120)) {
    return res.status(400).json({ message: "total_parcelas deve ser entre 1 e 120." });
  }
  if (tipo === "recorrente" && (Number(dia_vencimento) < 1 || Number(dia_vencimento) > 31)) {
    return res.status(400).json({ message: "dia_vencimento obrigatorio para recorrente (1-31)." });
  }
  const client = await authPool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO contas_programadas
         (usuario_id, descricao, valor, categoria_id, tipo,
          total_parcelas, dia_vencimento, meses_ativos, data_inicio, data_fim)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      [req.user.id, descricao.trim(), Number(valor), categoria_id || null, tipo,
       tipo === "parcelada" ? Number(total_parcelas) : null,
       tipo === "recorrente" ? Number(dia_vencimento) : null,
       tipo === "recorrente" && meses_ativos?.length ? meses_ativos : null,
       data_inicio, data_fim || null],
    );
    const contaId = rows[0].id;
    const geradas = gerarParcelas(tipo, {
      total_parcelas: Number(total_parcelas),
      data_inicio,
      dia_vencimento: Number(dia_vencimento),
      meses_ativos: meses_ativos || [],
      data_fim,
      valor: Number(valor),
    });
    for (const p of geradas) {
      await client.query(
        `INSERT INTO parcelas_programadas (conta_id, numero_parcela, data_vencimento, valor)
         VALUES ($1,$2,$3,$4)`,
        [contaId, p.numero_parcela, p.data_vencimento, p.valor],
      );
    }
    await client.query("COMMIT");
    res.status(201).json({ id: contaId, parcelas_geradas: geradas.length });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: error.message });
  } finally {
    client.release();
  }
});

app.put("/api/contas/parcelas/:id/pagar", requireAuth, async (req, res) => {
  const id   = Number(req.params.id);
  const pago = req.body.pago === true;
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Id invalido." });
  try {
    const { rows } = await authPool.query(
      `UPDATE parcelas_programadas pp
       SET pago = $3, pago_em = CASE WHEN $3 THEN NOW() ELSE NULL END
       FROM contas_programadas cp
       WHERE pp.id = $1 AND pp.conta_id = cp.id AND cp.usuario_id = $2
       RETURNING pp.id, pp.pago, pp.pago_em`,
      [id, req.user.id, pago],
    );
    if (!rows.length) return res.status(404).json({ message: "Parcela nao encontrada." });
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.delete("/api/contas/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Id invalido." });
  try {
    const existing = await authPool.query("SELECT usuario_id FROM contas_programadas WHERE id = $1", [id]);
    if (!existing.rows.length) return res.status(404).json({ message: "Conta nao encontrada." });
    if (existing.rows[0].usuario_id !== req.user.id) return res.status(403).json({ message: "Acesso negado." });
    await authPool.query("DELETE FROM contas_programadas WHERE id = $1", [id]);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ─── Evolution (sem auth de usuario) ────────────────────────────────────────

let cachedEvolutionPhone = "";
let cachedEvolutionPhoneAt = 0;

async function getPhoneFromEvolution() {
  if (!EVOLUTION_API_URL || !EVOLUTION_API_KEY || !EVOLUTION_INSTANCE) return "";
  const now = Date.now();
  if (cachedEvolutionPhone && now - cachedEvolutionPhoneAt < 60000) return cachedEvolutionPhone;
  try {
    const response = await fetch(
      `${EVOLUTION_API_URL.replace(/\/$/, "")}/instance/fetchInstances`,
      { headers: { apikey: EVOLUTION_API_KEY } },
    );
    if (!response.ok) return "";
    const data = await response.json();
    const instances = Array.isArray(data) ? data : data?.instances || [];
    const instance = instances.find(
      (item) =>
        item?.name === EVOLUTION_INSTANCE ||
        item?.instance?.instanceName === EVOLUTION_INSTANCE,
    );
    const rawPhone =
      instance?.owner || instance?.number ||
      instance?.instance?.owner || instance?.instance?.number || "";
    const phone = sanitizePhone(rawPhone);
    if (!phone) return "";
    cachedEvolutionPhone = phone;
    cachedEvolutionPhoneAt = now;
    return phone;
  } catch {
    return "";
  }
}

function maskPhone(phone) {
  const s = sanitizePhone(phone);
  if (!s) return "";
  if (s.length <= 4) return s;
  return `${"*".repeat(s.length - 4)}${s.slice(-4)}`;
}

app.get("/api/default-phone", async (_req, res) => {
  try {
    const fromEvolution = await getPhoneFromEvolution();
    if (fromEvolution) {
      return res.json({ hasPhone: true, source: "evolution", phoneMasked: maskPhone(fromEvolution) });
    }
    return res.json({ hasPhone: false, source: "none", phoneMasked: "" });
  } catch (error) {
    return res.status(500).json({ hasPhone: false, source: "error", phoneMasked: "", message: error.message });
  }
});

// ─── Start ──────────────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`API rodando em http://localhost:${PORT}`);
});

function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`${signal} recebido — encerrando servidor graciosamente...`);
  server.close(async () => {
    await authPool.end().catch(() => {});
    process.exit(0);
  });
  // Forçar saída após 10 s se requisições em aberto não finalizarem
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));

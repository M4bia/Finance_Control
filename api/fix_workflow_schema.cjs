/**
 * Atualiza o workflow n8n para usar o novo schema v2
 * (despesas, categorias, mensagens_whatsapp em vez de expenses)
 *
 * Execucao: cd api && node fix_workflow_schema.cjs
 */
const { Pool } = require('pg');
const fs = require('fs');

const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'automacao',
  user: 'n8n',
  password: 'n8n123',
});

// ─── Novo codigo para "Montar dados usuario" ─────────────────────────────────
const MONTAR_DADOS_CODE = `const esc = (s) => String(s).replace(/'/g, "''");
const routeData = $('Detectar rota').first().json;
const dbResult = $input.first().json;
const userId = dbResult.user_id;

const canonicalPhone = (dbResult.user_phone && dbResult.user_phone !== '')
  ? dbResult.user_phone
  : routeData.phone;

return [{
  json: {
    route: routeData.route,
    phone: canonicalPhone,
    webhookPhone: routeData.phone,
    rawText: routeData.rawText,
    phone_esc: esc(canonicalPhone),
    phone_alt_esc: routeData.phone_alt_esc,
    _webhook: routeData._webhook,
    user_id: userId || '',
    user_id_esc: esc(userId || ''),
    rawText_esc: esc(routeData.rawText || ''),
    rawText_lower_esc: esc((routeData.rawText || '').toLowerCase()),
    user_found: Boolean(userId && userId !== '')
  }
}];`;

// ─── Novo codigo para "Extrair valor/categoria" ──────────────────────────────
const EXTRAIR_VALOR_CODE = `const esc = (s) => String(s).replace(/'/g, "''");

const data = $input.first().json;
const phone = data.phone;
const rawText = data.rawText;

if (!rawText) {
  throw new Error('Mensagem sem texto.');
}

const valueMatch = rawText.match(/(?:r\\$\\s*)?(\\d+[\\.,]?\\d*)\\s*(?:reais|real)?/i);
if (!valueMatch) {
  throw new Error('Valor nao identificado. Ex: gastei 50 reais no mercado');
}

const amount = Number(valueMatch[1].replace('.', '').replace(',', '.'));
if (Number.isNaN(amount) || amount <= 0) {
  throw new Error('Valor invalido.');
}

const txt = rawText.toLowerCase();
const categoryRules = [
  { category: 'Mercado',    keywords: ['mercado', 'supermercado', 'feira', 'padaria', 'acougue'] },
  { category: 'Lazer',      keywords: ['cinema', 'bar', 'show', 'festa', 'lazer', 'restaurante', 'ifood', 'futebol'] },
  { category: 'Educacao',   keywords: ['curso', 'faculdade', 'livro', 'escola', 'aula', 'colegio'] },
  { category: 'Viagem',     keywords: ['viagem', 'hotel', 'passagem', 'aviao', 'onibus'] },
  { category: 'Transporte', keywords: ['uber', '99', 'gasolina', 'combustivel', 'taxi'] },
  { category: 'Saude',      keywords: ['farmacia', 'medico', 'hospital', 'consulta', 'exame'] },
  { category: 'Moradia',    keywords: ['aluguel', 'condominio', 'luz', 'agua', 'internet', 'gas'] }
];

let category = 'Outros';
for (const rule of categoryRules) {
  if (rule.keywords.some(k => txt.includes(k))) {
    category = rule.category;
    break;
  }
}

const occurred_at = new Date().toISOString();

return [{
  json: {
    user_id: data.user_id,
    user_id_esc: esc(data.user_id || ''),
    phone,
    message: rawText,
    amount,
    category,
    currency: 'BRL',
    occurred_at,
    phone_esc: esc(phone),
    message_esc: esc(rawText),
    category_esc: esc(category),
    currency_esc: esc('BRL'),
    occurred_esc: esc(occurred_at),
    rawText_lower_esc: esc(rawText.toLowerCase())
  }
}];`;

// ─── Nova query para "Salvar no Postgres" (CTE: categorias + despesas + msgs) ─
const SALVAR_QUERY = `WITH upsert_cat AS (
  INSERT INTO categorias (usuario_id, nome, padrao)
  VALUES ('{{ $json.user_id_esc }}', '{{ $json.category_esc }}', false)
  ON CONFLICT (usuario_id, nome) DO UPDATE SET atualizado_em = NOW()
  RETURNING id AS categoria_id
),
nova_despesa AS (
  INSERT INTO despesas (usuario_id, categoria_id, descricao, mensagem_original, valor, moeda, data_ocorrencia, origem, status)
  SELECT
    '{{ $json.user_id_esc }}',
    upsert_cat.categoria_id,
    '{{ $json.message_esc }}',
    '{{ $json.message_esc }}',
    {{ $json.amount }},
    'BRL',
    '{{ $json.occurred_esc }}'::timestamptz,
    'whatsapp',
    'pago'
  FROM upsert_cat
  RETURNING id, usuario_id, descricao, valor, data_ocorrencia
),
nova_msg AS (
  INSERT INTO mensagens_whatsapp (usuario_id, telefone, texto_mensagem, texto_normalizado, valor_detectado, descricao_detectada, categoria_detectada_id, despesa_id, processado, status_processamento)
  SELECT
    '{{ $json.user_id_esc }}',
    '{{ $json.phone_esc }}',
    '{{ $json.message_esc }}',
    '{{ $json.rawText_lower_esc }}',
    {{ $json.amount }},
    '{{ $json.message_esc }}',
    (SELECT categoria_id FROM upsert_cat),
    nova_despesa.id,
    true,
    'sucesso'
  FROM nova_despesa
  RETURNING id
)
SELECT
  nova_despesa.id,
  nova_despesa.valor AS amount,
  nova_despesa.descricao AS message,
  nova_despesa.data_ocorrencia AS occurred_at,
  '{{ $json.category_esc }}' AS category
FROM nova_despesa;`;

// ─── Nova query para "Excluir ultimo gasto" (soft delete + log) ──────────────
const EXCLUIR_QUERY = `WITH exclusao AS (
  UPDATE despesas
  SET excluido_em = NOW(), atualizado_em = NOW()
  WHERE id = (
    SELECT id FROM despesas
    WHERE usuario_id = '{{ $json.user_id_esc }}'
    AND excluido_em IS NULL
    ORDER BY criado_em DESC
    LIMIT 1
  )
  RETURNING id, categoria_id, descricao, valor
),
log_msg AS (
  INSERT INTO mensagens_whatsapp (usuario_id, telefone, texto_mensagem, despesa_id, processado, status_processamento)
  SELECT
    '{{ $json.user_id_esc }}',
    '{{ $json.phone_esc }}',
    '{{ $json.rawText_esc }}',
    exclusao.id,
    true,
    'sucesso'
  FROM exclusao
  RETURNING id
)
SELECT
  exclusao.id,
  exclusao.valor AS amount,
  exclusao.descricao AS message,
  COALESCE(c.nome, 'Outros') AS category
FROM exclusao
LEFT JOIN categorias c ON c.id = exclusao.categoria_id;`;

// ─── Nova query para "Resumo mes Postgres" ───────────────────────────────────
const RESUMO_QUERY = `SELECT COALESCE(
  json_agg(json_build_object('category', categoria, 'total', total) ORDER BY categoria),
  '[]'::json
) AS categorias
FROM (
  SELECT COALESCE(c.nome, 'Outros') AS categoria, ROUND(SUM(d.valor)::numeric, 2) AS total
  FROM despesas d
  LEFT JOIN categorias c ON c.id = d.categoria_id
  WHERE d.usuario_id = '{{ $json.user_id_esc }}'
    AND d.excluido_em IS NULL
    AND d.data_ocorrencia >= date_trunc('month', CURRENT_TIMESTAMP)
    AND d.data_ocorrencia < date_trunc('month', CURRENT_TIMESTAMP) + interval '1 month'
  GROUP BY c.nome
) t;`;

// ─── Funcao principal ────────────────────────────────────────────────────────
async function main() {
  const wfPath = 'c:/Unipac/4 SEMESTRE/TCC/Tcc_Mabia/workflow-evolution-gastos.json';
  const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));

  let changed = 0;

  for (const node of wf.nodes) {
    if (node.name === 'Montar dados usuario') {
      node.parameters.jsCode = MONTAR_DADOS_CODE;
      console.log('[OK] Montar dados usuario atualizado');
      changed++;
    }
    if (node.name === 'Extrair valor/categoria') {
      node.parameters.jsCode = EXTRAIR_VALOR_CODE;
      console.log('[OK] Extrair valor/categoria atualizado');
      changed++;
    }
    if (node.name === 'Salvar no Postgres') {
      node.parameters.query = SALVAR_QUERY;
      console.log('[OK] Salvar no Postgres (CTE) atualizado');
      changed++;
    }
    if (node.name === 'Excluir ultimo gasto') {
      node.parameters.query = EXCLUIR_QUERY;
      console.log('[OK] Excluir ultimo gasto (soft delete) atualizado');
      changed++;
    }
    if (node.name === 'Resumo mes Postgres') {
      node.parameters.query = RESUMO_QUERY;
      console.log('[OK] Resumo mes Postgres atualizado');
      changed++;
    }
  }

  if (changed === 0) {
    console.log('[ERRO] Nenhum node foi encontrado pelo nome. Verifique o arquivo JSON.');
    process.exit(1);
  }

  fs.writeFileSync(wfPath, JSON.stringify(wf, null, 2));
  console.log(`\n[OK] workflow-evolution-gastos.json atualizado (${changed} nodes)`);

  // ─── Aplicar no banco do n8n ─────────────────────────────────────────────
  const nodesJson = JSON.stringify(wf.nodes);

  // Encontrar o workflow ATIVO pelo nome
  const findRes = await pool.query(
    `SELECT id FROM workflow_entity WHERE (name ILIKE '%gastos%' OR name ILIKE '%evolution%') AND active = true LIMIT 1`
  );

  if (!findRes.rows.length) {
    console.log('[AVISO] Workflow nao encontrado no banco n8n. So o arquivo JSON foi atualizado.');
    await pool.end();
    return;
  }

  const workflowId = findRes.rows[0].id;
  console.log(`\n[INFO] Workflow encontrado no banco: ${workflowId}`);

  // Atualizar workflow_entity
  await pool.query(
    `UPDATE workflow_entity SET nodes = $1::json WHERE id = $2`,
    [nodesJson, workflowId]
  );
  console.log('[OK] workflow_entity atualizado');

  // Atualizar workflow_history (versao mais recente)
  const histRes = await pool.query(
    `SELECT "versionId" FROM workflow_history WHERE "workflowId" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
    [workflowId]
  );

  if (histRes.rows.length) {
    const versionId = histRes.rows[0].versionId;
    await pool.query(
      `UPDATE workflow_history SET nodes = $1::json WHERE "versionId" = $2`,
      [nodesJson, versionId]
    );
    console.log(`[OK] workflow_history (versionId=${versionId}) atualizado`);
  }

  await pool.end();
  console.log('\n[FEITO] Reinicie o container n8n para aplicar as alteracoes:');
  console.log('  docker restart n8n');
}

main().catch(err => {
  console.error('[ERRO]', err.message);
  process.exit(1);
});

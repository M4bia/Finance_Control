const { Pool } = require("pg");

const pool = new Pool({
  connectionString: "postgresql://n8n:n8n123@postgres:5432/automacao",
});

const WORKFLOW_ID = "Dz33ZXVwusYkHRib";

const NEW_CODE = `const esc = (s) => String(s).replace(/'/g, "''");
const norm = (s) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();

const data = $input.first().json;
const phone = data.phone;
const rawText = data.rawText;
const EVO_URL = 'http://evolution:8080/message/sendText/Gestor%20de%20gastos';

async function sendWA(p, text) {
  try {
    await fetch(EVO_URL, {
      method: 'POST',
      headers: { 'apikey': '123456', 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: p + '@s.whatsapp.net', text })
    });
  } catch(_) {}
}

const AJUDA = 'Nao identifiquei o valor. Exemplos:\\n'
  + '"gastei 50 reais no mercado"\\n'
  + '"paguei 120 de uber"\\n'
  + '"200 de aluguel"\\n\\n'
  + 'Comandos disponiveis:\\n'
  + '"resumo" - ver total do mes\\n'
  + '"excluir" - remover ultimo gasto';

if (!rawText) { await sendWA(phone, AJUDA); return []; }

const valueMatch = rawText.match(/(?:R\\$\\s*)?(\\d+[\\.,]?\\d*)\\s*(?:reais|real)?/i);
if (!valueMatch) { await sendWA(phone, AJUDA); return []; }

const amount = Number(valueMatch[1].replace('.', '').replace(',', '.'));
if (Number.isNaN(amount) || amount <= 0) {
  await sendWA(phone, 'Valor invalido. Informe um numero positivo.\\nEx: "gastei 50 reais no mercado"');
  return [];
}

const txt = norm(rawText);
const categoryRules = [
  { category: 'Mercado',    keywords: ['mercado', 'supermercado', 'feira', 'padaria', 'acougue', 'hortifruti'] },
  { category: 'Saude',      keywords: ['farmacia', 'medico', 'hospital', 'consulta', 'exame', 'remedio', 'clinica', 'dentista'] },
  { category: 'Transporte', keywords: ['uber', 'taxi', '99pop', 'gasolina', 'combustivel', 'onibus', 'metro', 'mototaxi'] },
  { category: 'Lazer',      keywords: ['cinema', 'bar', 'show', 'festa', 'lazer', 'restaurante', 'ifood', 'futebol', 'jogo', 'balada'] },
  { category: 'Educacao',   keywords: ['curso', 'faculdade', 'livro', 'escola', 'aula', 'colegio', 'universidade', 'mensalidade'] },
  { category: 'Viagem',     keywords: ['viagem', 'hotel', 'aviao', 'aeroporto', 'hospedagem', 'passagem'] },
  { category: 'Moradia',    keywords: ['aluguel', 'condominio', 'conta de luz', 'conta de agua', 'conta de gas', 'internet', 'iptu', 'manutencao'] }
];

let category = 'Outros';
for (const rule of categoryRules) {
  if (rule.keywords.some(k => txt.includes(norm(k)))) {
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

async function main() {
  const client = await pool.connect();
  try {
    // Load current nodes
    const { rows } = await client.query(
      "SELECT nodes FROM workflow_entity WHERE id = $1",
      [WORKFLOW_ID]
    );
    if (!rows.length) throw new Error("Workflow not found: " + WORKFLOW_ID);

    const nodes = rows[0].nodes;
    let patched = false;

    for (const node of nodes) {
      if (node.name === "Extrair valor/categoria") {
        node.parameters.jsCode = NEW_CODE;
        patched = true;
        console.log("Patched node:", node.name);
      }
    }

    if (!patched) throw new Error("Node 'Extrair valor/categoria' not found");

    await client.query(
      "UPDATE workflow_entity SET nodes = $1::jsonb WHERE id = $2",
      [JSON.stringify(nodes), WORKFLOW_ID]
    );
    console.log("workflow_entity updated");

    // Also update workflow_history (latest version)
    const { rows: hist } = await client.query(
      `SELECT "versionId", nodes FROM workflow_history
       WHERE "workflowId" = $1
       ORDER BY "createdAt" DESC LIMIT 1`,
      [WORKFLOW_ID]
    );
    if (hist.length) {
      const hNodes = hist[0].nodes;
      for (const node of hNodes) {
        if (node.name === "Extrair valor/categoria") {
          node.parameters.jsCode = NEW_CODE;
        }
      }
      await client.query(
        `UPDATE workflow_history SET nodes = $1::jsonb WHERE "versionId" = $2`,
        [JSON.stringify(hNodes), hist[0].versionId]
      );
      console.log("workflow_history updated");
    }

    console.log("Done.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
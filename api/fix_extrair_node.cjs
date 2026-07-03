// Script para corrigir o node "Extrair valor/categoria" no workflow JSON e no n8n DB
const fs = require('fs');
const { Pool } = require('pg');

const NEW_CODE = `const esc = (s) => String(s).replace(/'/g, "''");

// Normaliza acentos para comparacao de keywords (farmácia == farmacia)
const norm = (s) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();

const data = $input.first().json;
const phone = data.phone;
const rawText = data.rawText;

if (!rawText) {
  throw new Error('Mensagem sem texto.');
}

const valueMatch = rawText.match(/(?:R\\$\\s*)?(\\d+[\\.,]?\\d*)\\s*(?:reais|real)?/i);
if (!valueMatch) {
  throw new Error('Valor nao identificado. Ex: gastei 50 reais no mercado');
}

const amount = Number(valueMatch[1].replace('.', '').replace(',', '.'));
if (Number.isNaN(amount) || amount <= 0) {
  throw new Error('Valor invalido.');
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
  // 1. Atualiza o arquivo JSON
  const wfPath = 'c:/Unipac/4 SEMESTRE/TCC/Tcc_Mabia/workflow-evolution-gastos.json';
  const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));
  const node = wf.nodes.find(n => n.name === 'Extrair valor/categoria');
  node.parameters.jsCode = NEW_CODE;
  fs.writeFileSync(wfPath, JSON.stringify(wf, null, 2));
  console.log('workflow JSON atualizado');

  // 2. Verifica o codigo salvo
  const saved = wf.nodes.find(n => n.name === 'Extrair valor/categoria').parameters.jsCode;
  const hasDollarInput = saved.includes('$input');
  const hasCorrectRegex = saved.includes('\\d+');
  const hasNormalize = saved.includes('normalize');
  console.log('$input presente:', hasDollarInput);
  console.log('regex \\d+ presente:', hasCorrectRegex);
  console.log('normalize presente:', hasNormalize);

  // 3. Sincroniza com o banco do n8n
  const pool = new Pool({ host: 'localhost', port: 5432, database: 'automacao', user: 'n8n', password: 'n8n123' });

  const wfId = 'Dz33ZXVwusYkHRib';
  const { rows: cur } = await pool.query('SELECT nodes, "versionId" FROM workflow_entity WHERE id = $1', [wfId]);
  const nodes = cur[0].nodes;
  const versionId = cur[0].versionId;

  const idx = nodes.findIndex(n => n.name === 'Extrair valor/categoria');
  nodes[idx].parameters.jsCode = NEW_CODE;

  await pool.query('UPDATE workflow_entity SET nodes = $1 WHERE id = $2', [JSON.stringify(nodes), wfId]);
  if (versionId) {
    await pool.query('UPDATE workflow_history SET nodes = $1 WHERE "versionId" = $2', [JSON.stringify(nodes), versionId]);
    console.log('workflow_history atualizado');
  }
  console.log('n8n DB atualizado');
  await pool.end();
}

main().catch(e => { console.error(e.message); process.exit(1); });

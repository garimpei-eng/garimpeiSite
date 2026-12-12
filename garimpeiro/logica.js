/* Garimpeiro — regras de escolha, IA e formatação (sem acesso ao navegador). */

function normaliza(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

function listaDeTexto(s) {
  return String(s || '').split(/[,\n;]/).map(x => x.trim()).filter(Boolean);
}

function formataPreco(v) {
  if (v === null || v === undefined || isNaN(v)) return '';
  return 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formataVendas(n) {
  if (!n) return '';
  if (n >= 1000) return '+' + (n % 1000 === 0 || n >= 10000 ? Math.floor(n / 1000) : (n / 1000).toFixed(1).replace('.', ',')) + 'mil';
  return '+' + n;
}

function hojeBR(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
}

function ehEpocaDeNatal(cfg, d = new Date()) {
  const [m, dia] = String(cfg.natalAte || '').split('-').map(Number);
  if (!m) return false;
  const mes = d.getMonth() + 1, hoje = d.getDate();
  // de 15/11 até o dia escolhido em dezembro
  return (mes === m && hoje <= dia) || (mes === m - 1 && hoje >= 15);
}

/** Filtro duro: o que nunca entra, antes de gastar IA. */
function passaNoFiltro(p, cfg, jaNaPlanilha) {
  const f = cfg.filtros;
  const motivo = m => ({ ok: false, motivo: m });
  if (!p || !p.nome || !p.preco) return motivo('sem nome ou preço');
  if (p.preco > f.precoMax) return motivo('caro demais');
  if (p.preco < f.precoMin) return motivo('barato demais');
  if (p.relampago) return motivo('oferta relâmpago');
  const nome = normaliza(p.nome);
  for (const palavra of listaDeTexto(f.proibidas)) {
    const w = normaliza(palavra).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('(^|[^a-z])' + w).test(nome)) return motivo('palavra proibida: ' + palavra);
  }
  if (p.nota !== null && p.nota !== undefined && p.nota < f.notaMin) return motivo('nota baixa');
  const vendas = p.vendas || p.avaliacoes || 0;
  // Shein e Shopee nem sempre mostram nota no card: aí exigimos mais vendas
  const minimo = (p.nota === null || p.nota === undefined) ? Math.max(f.vendasMin, 1000) : f.vendasMin;
  if (vendas < minimo && !p.maisVendido) return motivo('poucas vendas');
  if (jaNaPlanilha(p)) return motivo('já está na planilha');
  return { ok: true };
}

/** Nota simples pra ordenar antes da IA (a IA decide no fim). */
function pontua(p) {
  const v = Math.log10((p.vendas || p.avaliacoes || 1) + 1);
  const n = p.nota ? (p.nota - 4.5) * 4 : 0.4;
  const desc = p.precoAntes && p.preco ? Math.min((p.precoAntes - p.preco) / p.precoAntes, 0.6) * 3 : 0;
  const com = parseFloat(String(p.comissao || '').replace(',', '.')) || 0;
  return v + n + desc + Math.min(com, 25) / 10;
}

/** Endereço da foto sem protocolo, tamanho e formato: a mesma foto em qualquer rodada. */
function chaveImagem(u) {
  let s = String(u || '').trim().toLowerCase();
  if (!s || s.startsWith('data:')) return '';
  s = s.replace(/^https?:\/\//, '').replace(/^\/\//, '').split(/[?#]/)[0];
  s = s.replace(/(_thumbnail)?_\d+x\d*(?=\.|$)/, '').replace(/\.(webp|jpe?g|png|gif|avif)$/, '');
  return s.length > 15 ? s : '';
}

/** Tudo que identifica um produto: código da loja, foto e link. */
function chavesDoProduto(p) {
  const ks = [];
  const id = String(p.id || p.ID || '').replace(/^'/, '').trim();
  if (id) ks.push('id:' + id.toUpperCase());
  const img = chaveImagem(p.imagem || p.Imagem);
  if (img) ks.push('img:' + img);
  const link = String(p.link || p.Link || '').trim();
  if (link) ks.push('link:' + link);
  return ks;
}

/**
 * Diz se o produto já está na planilha. Antes comparava só o nome, mas o nome da
 * planilha é o que a IA reescreveu (curto) e o da loja é o título longo: nunca
 * batia. Na Shein também não havia código. Agora compara código, foto e link.
 */
function criaVerificadorPlanilha(achados) {
  const vistas = new Set(), nomes = new Set();
  for (const a of achados || []) {
    chavesDoProduto(a).forEach(k => vistas.add(k));
    if (a.Nome) nomes.add(normaliza(a.Nome).slice(0, 40));
  }
  return p => chavesDoProduto(p).some(k => vistas.has(k)) || nomes.has(normaliza(p.nome).slice(0, 40));
}

/* ---------------- comparação de preço entre lojas ---------------- */

/** Quanto das palavras do nome curto aparecem no título da loja (0 a 1). */
function pareceMesmoNome(curto, titulo) {
  const pal = x => normaliza(x).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 2 && !['com', 'para', 'sem', 'kit'].includes(w));
  const A = [...new Set(pal(curto))], B = new Set(pal(titulo));
  if (!A.length) return 0;
  return A.filter(w => B.has(w) || [...B].some(b => b.length > 4 && (b.startsWith(w) || w.startsWith(b)))).length / A.length;
}

/**
 * Das ofertas achadas nas outras lojas, separa as que podem ser o mesmo produto e
 * custam menos (no mínimo 3% ou R$ 1 a menos). A IA confirma depois se é o mesmo.
 */
function candidatosMaisBaratos(escolha, ofertas, cfg, jaNaPlanilha, max = 8) {
  const base = escolha.produto.preco;
  return (ofertas || [])
    .filter(o => o && o.preco && o.preco < base * 0.97 && base - o.preco >= 1)
    .filter(o => passaNoFiltro(o, cfg, jaNaPlanilha).ok)
    .map(o => ({ o, sim: Math.max(pareceMesmoNome(escolha.nome, o.nome), pareceMesmoNome(escolha.produto.nome, o.nome)) }))
    .filter(x => x.sim >= 0.6)
    .sort((a, b) => a.o.preco - b.o.preco || b.sim - a.sim)
    .slice(0, max)
    .map(x => x.o);
}

function montaPedidoMesmoProduto(original, ofertas) {
  const um = p => ({ loja: p.loja, nome: p.nome.slice(0, 160), preco: p.preco, nota: p.nota || undefined, vendas: p.vendas || p.avaliacoes || undefined });
  return `Você compara produtos de lojas online.
Produto escolhido: ${JSON.stringify(um(original))}

Ofertas de outras lojas (JSON):
${JSON.stringify(ofertas.map((p, n) => ({ n, ...um(p) })))}

Quais ofertas são O MESMO produto do escolhido? Mesmo produto = mesmo item, mesmo modelo ou tipo, mesma quantidade (kit de 4 não é kit de 2), mesmo tamanho ou capacidade e mesmas funções principais. Marca pode faltar no título; se a marca aparecer e for diferente, não é o mesmo. Parecido não basta: na dúvida, não é o mesmo.
Responda SÓ com JSON: {"iguais":[números n das ofertas que são o mesmo produto]}`;
}

/** Fica com a versão mais barata entre a escolhida e as confirmadas como iguais. */
function maisBarato(original, ofertas, resposta) {
  const iguais = ((resposta && resposta.iguais) || []).filter(n => Number.isInteger(n) && ofertas[n]).map(n => ofertas[n]);
  const todas = [original, ...iguais].sort((a, b) => a.preco - b.preco);
  return { melhor: todas[0], iguais };
}

/* ---------------- IA ---------------- */

function montaPedidoIA(candidatos, noAr, quantos, natal) {
  const lista = candidatos.map((p, i) => ({
    n: i, loja: p.loja, nome: p.nome.slice(0, 140), preco: p.preco, precoAntes: p.precoAntes || undefined,
    nota: p.nota || undefined, vendas: p.vendas || p.avaliacoes || undefined, comissao: p.comissao || undefined,
    busca: p.busca || undefined
  }));
  const regraNatal = natal
    ? `Escolha ${Math.ceil(quantos / 2)} itens de Natal (decoração de Natal ou bons presentes de Natal) e ${Math.floor(quantos / 2)} itens normais do dia a dia.`
    : 'Não escolha itens de Natal.';
  return `Você é a curadora do Garimpei, perfil brasileiro de achadinhos de casa, tech e beleza com links de afiliado.
Princípio da marca: "Barato sim, com cara de barato nunca." É curadoria, não página de promoção.

Escolha os ${quantos} melhores produtos da lista abaixo. ${regraNatal}
Critérios: útil, bonito, bom custo-benefício, combina com casa, tech ou beleza. Equilibre as categorias e as lojas.
Evite: roupa, moda, suplemento, peça automotiva, coisa de aparência barata, produto repetido ou do mesmo tipo de algo que já está no ar, e dois produtos do mesmo tipo entre os escolhidos.
Se o mesmo tipo de produto aparecer em lojas diferentes, fique com o melhor preço; em empate, a maior comissão.
Se menos de ${quantos} prestarem, escolha menos. Nunca baixe o nível só pra completar.

Já estão no ar (não repita o tipo):
${noAr.slice(-60).map(n => '- ' + n).join('\n') || '- nada'}

Candidatos (JSON):
${JSON.stringify(lista)}

Para cada escolhido, devolva:
- n: o número do candidato
- categoria: "casa", "tech" ou "beleza" (decoração de Natal = casa; presente = categoria do produto)
- natal: true ou false
- nome: nome curto e claro em português, até 45 caracteres, sem caixa alta gritada, sem marca de loja, sem códigos (ex.: "Chaleira de vidro com tampa de bambu")
- frase: uma frase no tom do Garimpei, como quem mostra um achado pra uma amiga, até 140 caracteres. Comece com algo como "Olha o que eu garimpei:", "Isso aqui vale o clique pra quem", "Eu não esperava encontrar isso:", "Esse entrou pros favoritos:" e, no Natal, "Pro Natal:" ou "Presente de Natal resolvido:". Varie as aberturas. Baseie-se só em fatos do nome, da nota e das vendas. Sem urgência ("corre", "imperdível", "últimas unidades"), sem exclamação tripla, sem caixa alta, sem dizer que testou ou usou.

Responda SÓ com JSON neste formato: {"escolhidos":[{"n":0,"categoria":"casa","natal":false,"nome":"...","frase":"..."}]}`;
}

function extraiJSON(texto) {
  const t = String(texto || '').replace(/```json|```/g, '');
  const i = t.indexOf('{'), j = t.lastIndexOf('}');
  if (i < 0 || j < 0) throw new Error('A IA não devolveu JSON.');
  return JSON.parse(t.slice(i, j + 1));
}

async function perguntaIA(cfg, prompt) {
  const { provedor, chave, modelo } = cfg.ia;
  if (!chave) throw new Error('Falta a chave da IA nas opções.');
  if (provedor === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': chave,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({ model: modelo || 'claude-haiku-5-5', max_tokens: 2500, messages: [{ role: 'user', content: prompt }] })
    });
    const j = await r.json();
    if (!r.ok) throw new Error('IA (Anthropic): ' + ((j.error && j.error.message) || r.status));
    return extraiJSON(j.content.map(c => c.text || '').join(''));
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo || 'gemini-flash-lite-latest')}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': chave },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, responseMimeType: 'application/json' }
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error('IA (Gemini): ' + ((j.error && j.error.message) || r.status));
  const texto = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join('');
  return extraiJSON(texto);
}

/** Confere e limpa o que a IA devolveu. */
function validaEscolhas(resposta, candidatos, quantos) {
  const vistos = new Set();
  const limpa = s => String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return ((resposta && resposta.escolhidos) || [])
    .filter(e => {
      if (!Number.isInteger(e.n) || !candidatos[e.n]) return false;
      const ks = ['n:' + e.n, ...chavesDoProduto(candidatos[e.n])];
      if (ks.some(k => vistos.has(k))) return false;
      ks.forEach(k => vistos.add(k));
      return true;
    })
    .map(e => ({
      produto: candidatos[e.n],
      categoria: ['casa', 'tech', 'beleza'].includes(String(e.categoria).toLowerCase()) ? String(e.categoria).toLowerCase() : 'casa',
      natal: !!e.natal,
      nome: limpa(e.nome).slice(0, 60) || candidatos[e.n].nome.slice(0, 45),
      frase: limpa(e.frase).replace(/!{2,}/g, '!').slice(0, 220)
    }))
    .filter(e => e.frase)
    .slice(0, quantos);
}

function linhaDaPlanilha(e, cfg) {
  const p = e.produto;
  return {
    'Mostrar': cfg.publicarDireto ? 'sim' : 'não',
    'Categoria': e.categoria,
    'Nome': e.nome,
    'Frase': e.frase,
    'Preço': formataPreco(p.preco),
    'Preço antes': p.precoAntes ? formataPreco(p.precoAntes) : '',
    'Loja': p.loja,
    'Link': p.link,
    'Imagem': p.imagem,
    'Origem': 'garimpeiro (extensão)' + (e.comparacao ? ' · ' + e.comparacao : ''),
    'ID': p.id || '',
    'Nota': p.nota ? String(p.nota) : '',
    'Vendas': formataVendas(p.vendas || p.avaliacoes),
    'Comissão': p.comissao || '',
    'Encontrado em': hojeBR()
  };
}

if (typeof module !== 'undefined') {
  module.exports = { normaliza, listaDeTexto, formataPreco, formataVendas, hojeBR, ehEpocaDeNatal, passaNoFiltro, pontua, criaVerificadorPlanilha, chaveImagem, chavesDoProduto, pareceMesmoNome, candidatosMaisBaratos, montaPedidoMesmoProduto, maisBarato, montaPedidoIA, extraiJSON, validaEscolhas, linhaDaPlanilha };
}

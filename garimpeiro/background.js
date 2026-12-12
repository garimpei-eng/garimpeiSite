/* Garimpeiro — o motor. Roda no fundo do Chrome e faz as rodadas de garimpo. */
importScripts('config.js', 'logica.js');

const espera = ms => new Promise(r => setTimeout(r, ms));
let rodando = false;
const PRESA_MS = 12 * 60e3; // sem nenhum passo novo por 12 min = rodada travada

/* Quando o motor (service worker) liga, nenhuma rodada está rodando: se ficou um
   "Agora" guardado, é de uma rodada que foi interrompida (PC dormiu, Chrome fechou,
   extensão recarregada). Antes ele ficava preso pra sempre e travava o botão. */
async function limparRodadaPresa(motivo) {
  const { andamento, janelaId, ultima } = await chrome.storage.local.get(['andamento', 'janelaId', 'ultima']);
  if (janelaId) { try { await chrome.windows.remove(janelaId); } catch (e) { /* já fechada */ } }
  if (andamento) {
    const agora = Date.now();
    await chrome.storage.local.set({
      ultima: { origem: 'interrompida', inicio: andamento.quando || agora, fim: agora, novos: [], problemas: [],
        erro: `${motivo} (parou em "${andamento.texto}"). Pode garimpar de novo.` },
      andamento: null
    });
  }
  await chrome.storage.local.remove('janelaId');
}
limparRodadaPresa('A rodada anterior foi interrompida antes de terminar');

/* ---------------- agenda ---------------- */

function proximo(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= Date.now() + 30000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

async function reagendar() {
  const cfg = await lerConfig();
  await chrome.alarms.clearAll();
  if (!cfg.ligado) return;
  for (const h of cfg.horarios) {
    if (/^\d{1,2}:\d{2}$/.test(h)) chrome.alarms.create('garimpo ' + h, { when: proximo(h), periodInMinutes: 1440 });
  }
}

chrome.runtime.onInstalled.addListener(reagendar);
chrome.runtime.onStartup.addListener(reagendar);
chrome.storage.onChanged.addListener(m => { if (m.config) reagendar(); });

chrome.alarms.onAlarm.addListener(async a => {
  if (!a.name.startsWith('garimpo ')) return;
  // se o PC estava dormindo e o alarme chegou mais de 3h atrasado, pula
  if (Date.now() - a.scheduledTime > 3 * 3600e3) return;
  rodada('agenda ' + a.name.slice(8));
});

chrome.runtime.onMessage.addListener((msg, _s, responder) => {
  if (msg === 'garimpar') {
    (async () => {
      const { andamento } = await chrome.storage.local.get('andamento');
      // rodada travada sem avançar: destrava e começa de novo
      if (rodando && andamento && Date.now() - andamento.quando > PRESA_MS) {
        rodando = false;
        await limparRodadaPresa('A rodada anterior travou');
      }
      rodada('manual');
      responder({ ok: true });
    })();
    return true;
  }
  if (msg === 'status') {
    chrome.storage.local.get(['ultima', 'andamento']).then(r => responder({ ...r, presaMs: PRESA_MS, rodando }));
    return true;
  }
  if (msg === 'testar') { testar().then(responder); return true; }
});

/* ---------------- planilha ---------------- */

/** Lê a resposta da ponte e, se não vier JSON, explica o motivo provável. */
async function respostaDaPonte(r) {
  const texto = await r.text().catch(() => '');
  try { return JSON.parse(texto); } catch (e) { /* não é JSON */ }
  const t = texto.toLowerCase();
  if (/accounts\.google\.com|servicelogin/.test(r.url + t) || /fazer login|sign in/.test(t))
    return { ok: false, erro: 'a ponte pediu login do Google. Na implantação, "Quem pode acessar" precisa ser "Qualquer pessoa", e a URL precisa terminar em /exec (não /dev).' };
  if (/script function not found|função de script não encontrada|doget|dopost/.test(t))
    return { ok: false, erro: 'a implantação não tem a ponte. Em Implantar → Gerenciar implantações → lápis → Versão: "Nova versão" → Implantar.' };
  if (r.status === 404)
    return { ok: false, erro: 'URL não encontrada (404). Copie de novo a URL do App da Web em Implantar → Gerenciar implantações.' };
  const titulo = (texto.match(/<title>([^<]*)/i) || [])[1] || texto.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return { ok: false, erro: `resposta inesperada (HTTP ${r.status}): ${titulo || 'vazia'}` };
}

async function lerPlanilha(cfg) {
  const u = new URL(cfg.planilha.url);
  u.searchParams.set('token', cfg.planilha.token);
  const r = await fetch(u.toString(), { redirect: 'follow' });
  const j = await respostaDaPonte(r);
  if (!j.ok) throw new Error('Planilha: ' + j.erro);
  return j.achados;
}

async function gravarPlanilha(cfg, achados, log) {
  const r = await fetch(cfg.planilha.url, {
    method: 'POST', redirect: 'follow',
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: cfg.planilha.token, achados, log })
  });
  const j = await respostaDaPonte(r);
  if (!j.ok) throw new Error('Planilha (gravar): ' + j.erro);
  return j.gravados;
}

/* ---------------- abas e páginas ---------------- */

function esperaCarregar(tabId, ms = 40000) {
  return new Promise(resolve => {
    const fim = setTimeout(() => { chrome.tabs.onUpdated.removeListener(ouvir); resolve(false); }, ms);
    function ouvir(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(fim); chrome.tabs.onUpdated.removeListener(ouvir); resolve(true);
      }
    }
    chrome.tabs.onUpdated.addListener(ouvir);
  });
}

/** Em que endereço a aba está agora (a loja pode ter mandado pra tela de login). */
async function enderecoDaAba(tabId) {
  try { return new URL((await chrome.tabs.get(tabId)).url || 'about:blank'); } catch (e) { return null; }
}

/** A aba está na central da loja? (mesmo host do endereço da central) */
async function estaNaLoja(tabId, loja) {
  const u = await enderecoDaAba(tabId);
  return !!u && u.host === new URL(URLS[loja]).host;
}

async function abrir(tabId, url) {
  const carregou = esperaCarregar(tabId);
  await chrome.tabs.update(tabId, { url });
  await carregou;
  await espera(3500);
}

async function pagina(tabId, metodo, ...args) {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', files: ['lojas.js'] });
      const [res] = await Promise.race([
        chrome.scripting.executeScript({
          target: { tabId }, world: 'MAIN',
          func: (m, a) => window.__garimpei[m](...a),
          args: [metodo, args]
        }),
        espera(150e3).then(() => { throw new Error('tempo esgotado'); })
      ]);
      return res ? res.result : undefined;
    } catch (e) {
      // a página pode ter recarregado no meio (busca da Shein, por exemplo)
      await espera(3000);
    }
  }
  return undefined;
}

function sorteia(lista, n) {
  const c = lista.slice();
  for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
  return c.slice(0, n);
}

/* ---------------- rodada ---------------- */

async function andamento(texto) {
  await chrome.storage.local.set({ andamento: { texto, quando: Date.now() } });
}

async function coletarLoja(tabId, loja, cfg, natal) {
  const problemas = [];
  const achados = new Map();
  const guarda = (lista, onde) => {
    for (const p of lista || []) {
      const k = loja + '|' + p.chave;
      if (!achados.has(k)) achados.set(k, { ...p, lojaKey: loja, onde, busca: onde.valor || '' });
    }
  };

  await abrir(tabId, URLS[loja]);
  if (!(await estaNaLoja(tabId, loja))) {
    const u = await enderecoDaAba(tabId);
    const login = u && /login|signin|entrar|account/i.test(u.pathname + u.search);
    return { candidatos: [], problemas: [NOME_LOJA[loja] + ': ' + (login
      ? 'pediu login (entre na central de afiliados pelo Chrome e marque "lembrar de mim")'
      : 'a central abriu outro endereço (' + (u ? u.host : '?') + ')')] };
  }
  const st = await pagina(tabId, 'esperarCards', loja, 25000);
  if (!st || st.estado !== 'ok' || !st.cards) {
    const motivo = !st ? 'a página não respondeu'
      : st.estado === 'login' ? 'pediu login (entre na central pelo Chrome)'
      : st.estado === 'bloqueio' ? 'mostrou verificação de segurança'
      : st.textoTela < 50 ? 'a página abriu em branco' : 'não achei produtos na tela';
    return { candidatos: [], problemas: [NOME_LOJA[loja] + ': ' + motivo] };
  }
  guarda(await pagina(tabId, 'coletar', loja), { tipo: 'inicio' });

  const termos = [];
  for (const cat of ['casa', 'tech', 'beleza']) termos.push(...sorteia(listaDeTexto(cfg.buscas[cat]), cfg.buscasPorRodada));
  if (natal) termos.push(...sorteia(listaDeTexto(cfg.buscas.natal), cfg.buscasPorRodada + 1));

  if (loja === 'shein') {
    for (const nome of listaDeTexto(cfg.sheinAbas)) {
      await andamento(`Shein: aba ${nome}`);
      if (await pagina(tabId, 'aba', loja, nome)) guarda(await pagina(tabId, 'coletar', loja), { tipo: 'aba', valor: nome });
    }
    // na Shein a busca troca de página; poucas buscas, só de Natal
    for (const t of natal ? sorteia(listaDeTexto(cfg.buscas.natal), 2) : []) {
      await andamento(`Shein: buscando "${t}"`);
      await abrir(tabId, URLS.shein);
      await pagina(tabId, 'esperarCards', loja, 15000);
      await pagina(tabId, 'buscar', loja, t);
      await espera(2500);
      guarda(await pagina(tabId, 'coletar', loja), { tipo: 'busca', valor: t });
    }
  } else {
    for (const t of termos) {
      await andamento(`${NOME_LOJA[loja]}: buscando "${t}"`);
      const ok = await pagina(tabId, 'buscar', loja, t);
      if (ok === false) { problemas.push(NOME_LOJA[loja] + ': campo de busca não encontrado'); break; }
      guarda(await pagina(tabId, 'coletar', loja), { tipo: 'busca', valor: t });
    }
  }
  return { candidatos: [...achados.values()], problemas };
}

async function voltarAoCard(tabId, p) {
  const loja = p.lojaKey;
  // Antes, a busca era feita na aba do jeito que estava. Depois da coleta a aba fica na
  // última loja (Shein), então a busca do Mercado Livre/Shopee rodava na página errada
  // e o card nunca era encontrado. Agora volta pra central certa primeiro.
  if (p.onde.tipo === 'busca' && loja !== 'shein') {
    if (!(await estaNaLoja(tabId, loja))) {
      await abrir(tabId, URLS[loja]);
      await pagina(tabId, 'esperarCards', loja, 20000);
    }
    await pagina(tabId, 'buscar', loja, p.onde.valor);
    return;
  }
  await abrir(tabId, URLS[loja]);
  await pagina(tabId, 'esperarCards', loja, 20000);
  if (p.onde.tipo === 'aba') await pagina(tabId, 'aba', loja, p.onde.valor);
  if (p.onde.tipo === 'busca') { await pagina(tabId, 'buscar', loja, p.onde.valor); await espera(2500); }
}

/** Busca um termo numa loja e devolve as ofertas da tela (pra comparar preço). */
async function buscarEmLoja(tabId, loja, termo) {
  if (loja === 'shein' || !(await estaNaLoja(tabId, loja))) {
    await abrir(tabId, URLS[loja]);
    if (!(await estaNaLoja(tabId, loja))) return [];
    await pagina(tabId, 'esperarCards', loja, 20000);
  }
  const ok = await pagina(tabId, 'buscar', loja, termo);
  if (!ok) return [];
  if (loja === 'shein') await espera(2500);
  const lista = (await pagina(tabId, 'coletar', loja)) || [];
  return lista.map(p => ({ ...p, lojaKey: loja, onde: { tipo: 'busca', valor: termo }, busca: termo }));
}

/**
 * Procura o achado escolhido nas outras lojas. Se o mesmo produto estiver mais
 * barato, troca pela versão mais barata (o link sai dessa loja). Anota o que achou.
 */
async function compararPreco(tabId, e, cfg, lojasOk, jaTem, log) {
  const original = e.produto;
  const outras = lojasOk.filter(l => l !== original.lojaKey);
  if (!outras.length) return;
  const ofertas = [];
  for (const loja of outras) {
    await andamento(`Comparando preço: ${e.nome} em ${NOME_LOJA[loja]}`);
    try { ofertas.push(...(await buscarEmLoja(tabId, loja, e.nome))); }
    catch (err) { log.problemas.push(`${NOME_LOJA[loja]}: comparação de "${e.nome}" falhou (${err.message})`); }
  }
  const mais = candidatosMaisBaratos(e, ofertas, cfg, jaTem);
  let melhor = original, iguais = [];
  if (mais.length) {
    try {
      const r = await perguntaIA(cfg, montaPedidoMesmoProduto(original, mais));
      ({ melhor, iguais } = maisBarato(original, mais, r));
    } catch (err) { log.problemas.push(`comparação de "${e.nome}": IA falhou (${err.message})`); }
  }
  const visto = [original, ...iguais].map(p => `${NOME_LOJA[p.lojaKey]} ${formataPreco(p.preco)}`);
  e.comparacao = iguais.length
    ? `comparado: ${visto.join(', ')}`
    : `comparado em ${outras.map(l => NOME_LOJA[l]).join(' e ')}: sem versão mais barata`;
  if (melhor !== original) {
    log.comparacoes = log.comparacoes || [];
    log.comparacoes.push(`${e.nome}: ${NOME_LOJA[original.lojaKey]} ${formataPreco(original.preco)} → ${NOME_LOJA[melhor.lojaKey]} ${formataPreco(melhor.preco)}`);
    e.produto = melhor;
  }
}

async function rodada(origem) {
  if (rodando) return;
  rodando = true;
  const vivo = setInterval(() => chrome.runtime.getPlatformInfo(), 20000); // mantém o motor acordado
  const inicio = Date.now();
  const log = { origem, inicio, novos: [], problemas: [], erro: null };
  let janela = null;

  try {
    const cfg = await lerConfig();
    if (!cfg.planilha.url || !cfg.planilha.token) throw new Error('Falta configurar a ponte da planilha nas opções.');
    if (!cfg.ia.chave) throw new Error('Falta a chave da IA nas opções.');
    const natal = ehEpocaDeNatal(cfg);

    await andamento('Lendo a planilha');
    const planilha = await lerPlanilha(cfg);
    const jaTem = criaVerificadorPlanilha(planilha);
    const noAr = planilha.filter(a => String(a.Mostrar).toLowerCase() === 'sim').map(a => a.Nome);

    janela = await chrome.windows.create({ url: 'about:blank', focused: false, state: 'normal', width: 1280, height: 900 });
    await chrome.storage.local.set({ janelaId: janela.id });
    const tabId = janela.tabs[0].id;

    let todos = [];
    const lojasOk = [];
    for (const loja of ['ml', 'shopee', 'shein']) {
      if (!cfg.lojas[loja]) continue;
      await andamento(`${NOME_LOJA[loja]}: abrindo a central`);
      try {
        const r = await coletarLoja(tabId, loja, cfg, natal);
        todos.push(...r.candidatos);
        if (r.candidatos.length) lojasOk.push(loja);
        log.problemas.push(...r.problemas);
      } catch (e) {
        log.problemas.push(NOME_LOJA[loja] + ': ' + e.message);
      }
    }
    log.vistos = todos.length;

    const motivos = {};
    const nestaRodada = new Set();
    const bons = todos.filter(p => {
      const r = passaNoFiltro(p, cfg, jaTem);
      if (r.ok) {
        // o mesmo produto pode aparecer nos recomendados e numa busca: fica só uma vez
        const ks = chavesDoProduto(p);
        if (ks.some(k => nestaRodada.has(k))) { motivos['repetido na rodada'] = (motivos['repetido na rodada'] || 0) + 1; return false; }
        ks.forEach(k => nestaRodada.add(k));
      }
      if (!r.ok) motivos[r.motivo] = (motivos[r.motivo] || 0) + 1;
      return r.ok;
    });
    log.filtrados = bons.length;
    log.motivos = motivos;
    if (!bons.length) throw new Error('Nenhum produto passou nos filtros.');

    // até 15 por loja, os mais fortes, pra IA decidir
    const porLoja = {};
    for (const p of bons.sort((a, b) => pontua(b) - pontua(a))) {
      porLoja[p.lojaKey] = porLoja[p.lojaKey] || [];
      if (porLoja[p.lojaKey].length < 15) porLoja[p.lojaKey].push(p);
    }
    const candidatos = Object.values(porLoja).flat();

    await andamento('A IA está escolhendo os achados');
    const reserva = cfg.porRodada + 4;
    const resposta = await perguntaIA(cfg, montaPedidoIA(candidatos, noAr, reserva, natal));
    const escolhas = validaEscolhas(resposta, candidatos, reserva);
    if (!escolhas.length) throw new Error('A IA não escolheu nenhum produto.');

    // gera os links na ordem da IA; as reservas só entram se algum link falhar
    const prontos = [];
    let ondeAtual = '';
    for (const e of escolhas) {
      if (prontos.length >= cfg.porRodada) break;
      if (cfg.compararPrecos) {
        await compararPreco(tabId, e, cfg, lojasOk, jaTem, log);
        ondeAtual = '';
        // a versão mais barata pode ser um produto que já entrou nesta rodada
        const ks = chavesDoProduto(e.produto);
        if (prontos.some(x => chavesDoProduto(x.produto).some(k => ks.includes(k)))) continue;
      }
      const p = e.produto;
      await andamento(`Gerando link: ${e.nome}`);
      const onde = p.lojaKey + JSON.stringify(p.onde);
      if (onde !== ondeAtual) { await voltarAoCard(tabId, p); ondeAtual = onde; }
      let r = await pagina(tabId, 'link', p.lojaKey, p.chave, p.nome);
      if (!(r && r.link) && r && /card não encontrado/.test(r.erro || '')) {
        // plano B: busca o próprio produto pelo nome e tenta de novo
        await andamento(`Procurando de novo: ${e.nome}`);
        await voltarAoCard(tabId, { ...p, onde: { tipo: 'busca', valor: p.nome.split(' ').slice(0, 7).join(' ') } });
        r = await pagina(tabId, 'link', p.lojaKey, p.chave, p.nome);
        ondeAtual = '';
      }
      if (r && r.link && prontos.some(x => x.produto.link === r.link)) {
        log.problemas.push(`${p.loja}: link repetido pra "${e.nome}" (descartado)`);
        ondeAtual = '';
      } else if (r && r.link) { p.link = r.link; prontos.push(e); }
      else { log.problemas.push(`${p.loja}: sem link pra "${e.nome}" (${(r && r.erro) || 'sem resposta'})`); ondeAtual = ''; }
    }
    if (!prontos.length) throw new Error('Não consegui gerar nenhum link de afiliado.');

    const linhas = prontos.map(e => linhaDaPlanilha(e, cfg));
    log.novos = linhas.map(l => `${l.Nome} · ${l['Preço']} · ${l.Loja}`);
    const resumo = resumir(log);
    await andamento('Gravando na planilha');
    log.gravados = await gravarPlanilha(cfg, linhas, resumo);
  } catch (e) {
    log.erro = e.message;
    try { const cfg = await lerConfig(); if (cfg.planilha.url) await gravarPlanilha(cfg, [], resumir(log)); } catch (_) { /* sem log */ }
  } finally {
    if (janela) chrome.windows.remove(janela.id).catch(() => {});
    await chrome.storage.local.remove('janelaId');
    clearInterval(vivo);
    rodando = false;
    log.fim = Date.now();
    await chrome.storage.local.set({ ultima: log, andamento: null });
    avisar(log);
  }
}

function resumir(log) {
  const l = [];
  l.push(log.erro ? 'Rodada com erro: ' + log.erro : `Rodada ok: ${log.novos.length} achado(s) novo(s).`);
  if (log.vistos !== undefined) l.push(`Produtos vistos: ${log.vistos}. Passaram nos filtros: ${log.filtrados || 0}.`);
  if (log.novos.length) l.push('Novos: ' + log.novos.join(' | '));
  if (log.comparacoes && log.comparacoes.length) l.push('Mais barato em outra loja: ' + log.comparacoes.join(' | '));
  if (log.problemas.length) l.push('Avisos: ' + log.problemas.join(' | '));
  return l.join('\n');
}

function avisar(log) {
  chrome.notifications.create({
    type: 'basic', iconUrl: 'icone128.png',
    title: log.erro ? 'Garimpo com problema' : `Garimpo: ${log.novos.length} achado(s) novo(s)`,
    message: (log.erro || log.novos.slice(0, 3).join('\n') || 'Nada novo nesta rodada.').slice(0, 250),
    priority: log.erro ? 2 : 0
  });
}

/* ---------------- teste de configuração ---------------- */

async function testar() {
  const cfg = await lerConfig();
  const r = {};
  try { const a = await lerPlanilha(cfg); r.planilha = `ok, ${a.length} linhas`; } catch (e) { r.planilha = e.message; }
  try {
    const j = await perguntaIA(cfg, 'Responda só com JSON: {"ok":true}');
    r.ia = j && j.ok ? 'ok' : 'respondeu, mas estranho';
  } catch (e) { r.ia = e.message; }
  return r;
}

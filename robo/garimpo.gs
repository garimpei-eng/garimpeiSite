/**
 * Robô de garimpo do Garimpei
 * ---------------------------
 * Busca produtos na API de afiliados da Shopee usando as palavras-chave e os
 * filtros da aba "Configuração" e coloca os melhores na aba "Achados" com
 * Mostrar = "não". Você revisa, ajusta nome e frase e troca pra "sim" pra
 * aparecer no site.
 *
 * Onde colar: na planilha, Extensões → Apps Script. Substitua todo o conteúdo
 * do arquivo Código.gs por este e salve.
 *
 * Chaves da Shopee: em Apps Script → Configurações do projeto (engrenagem) →
 * Propriedades do script, crie:
 *   SHOPEE_APP_ID  → o App ID da Open API
 *   SHOPEE_SECRET  → a Secret (senha) da Open API
 * Nunca coloque as chaves dentro do código nem mande por mensagem.
 */

const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';
const ABA_ACHADOS = 'Achados';
const ABA_CONFIG = 'Configuração';

/* ---------- Menu na planilha ---------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Garimpei')
    .addItem('Garimpar agora', 'garimpar')
    .addItem('Testar conexão com a Shopee', 'testarConexao')
    .addSeparator()
    .addItem('Ligar garimpo automático (9h e 17h)', 'ligarAgendamento')
    .addItem('Desligar garimpo automático', 'desligarAgendamento')
    .addToUi();
}

/* ---------- Chamada à API da Shopee ---------- */

function chamarShopee_(query) {
  const props = PropertiesService.getScriptProperties();
  const appId = props.getProperty('SHOPEE_APP_ID');
  const secret = props.getProperty('SHOPEE_SECRET');
  if (!appId || !secret) {
    throw new Error('Faltam as chaves SHOPEE_APP_ID e SHOPEE_SECRET nas Propriedades do script.');
  }
  const payload = JSON.stringify({ query: query });
  const timestamp = Math.floor(Date.now() / 1000);
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    appId + timestamp + payload + secret,
    Utilities.Charset.UTF_8
  );
  const assinatura = bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  const resposta = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    payload: payload,
    headers: {
      Authorization: 'SHA256 Credential=' + appId + ', Timestamp=' + timestamp + ', Signature=' + assinatura
    },
    muteHttpExceptions: true
  });
  const corpo = resposta.getContentText();
  let json;
  try { json = JSON.parse(corpo); } catch (e) {
    throw new Error('A Shopee respondeu algo inesperado (HTTP ' + resposta.getResponseCode() + '): ' + corpo.slice(0, 300));
  }
  if (json.errors && json.errors.length) {
    throw new Error('Erro da Shopee: ' + JSON.stringify(json.errors).slice(0, 500));
  }
  return json.data;
}

function buscarProdutos_(palavra, limite) {
  const query = '{ productOfferV2(keyword: ' + JSON.stringify(palavra) +
    ', sortType: 2, page: 1, limit: ' + limite + ') {' +
    ' nodes { itemId productName imageUrl priceMin priceMax sales ratingStar commissionRate offerLink productLink shopName }' +
    ' pageInfo { hasNextPage } } }';
  const data = chamarShopee_(query);
  return (data && data.productOfferV2 && data.productOfferV2.nodes) || [];
}

/* ---------- Leitura da configuração ---------- */

function lerConfig_(ss) {
  const aba = ss.getSheetByName(ABA_CONFIG);
  if (!aba) throw new Error('Não achei a aba "' + ABA_CONFIG + '".');
  const valores = aba.getDataRange().getValues();
  const categorias = [];
  const filtros = {};
  for (let i = 1; i < valores.length; i++) {
    const cat = String(valores[i][0] || '').trim().toLowerCase();
    const palavras = String(valores[i][1] || '').split(',').map(p => p.trim()).filter(Boolean);
    if (cat && palavras.length) categorias.push({ categoria: cat, palavras: palavras });
    const nome = String(valores[i][3] || '').toLowerCase();
    const valor = Number(String(valores[i][4]).replace(',', '.'));
    if (nome && !isNaN(valor)) {
      if (nome.indexOf('preço') >= 0 || nome.indexOf('preco') >= 0) filtros.precoMax = valor;
      else if (nome.indexOf('nota') >= 0) filtros.notaMin = valor;
      else if (nome.indexOf('vendas') >= 0) filtros.vendasMin = valor;
      else if (nome.indexOf('comiss') >= 0) filtros.comissaoMin = valor;
      else if (nome.indexOf('sugest') >= 0) filtros.porRodada = valor;
    }
  }
  return {
    categorias: categorias,
    precoMax: filtros.precoMax || 150,
    notaMin: filtros.notaMin || 4.5,
    vendasMin: filtros.vendasMin || 50,
    comissaoMin: (filtros.comissaoMin || 0) / 100,
    porRodada: Math.max(1, Math.min(30, filtros.porRodada || 10))
  };
}

/* ---------- Ajudantes ---------- */

function limparNome_(nome) {
  let n = String(nome || '')
    .replace(/[\[\(【].*?[\]\)】]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (n.length > 70) n = n.slice(0, 70).replace(/\s+\S*$/, '') + '…';
  return n;
}

function formatarPreco_(v) {
  const n = Number(v);
  if (!isFinite(n) || n <= 0) return '';
  return 'R$ ' + n.toFixed(2).replace('.', ',');
}

function pontuacao_(p) {
  const vendas = Number(p.sales) || 0;
  const nota = Number(p.ratingStar) || 0;
  const comissao = Number(p.commissionRate) || 0;
  return Math.log10(vendas + 1) * 2 + nota * 2 + comissao * 20;
}

/* ---------- Garimpo ---------- */

function garimpar() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(30000)) return;
  try {
    const ss = SpreadsheetApp.getActive();
    const config = lerConfig_(ss);
    const aba = ss.getSheetByName(ABA_ACHADOS);
    if (!aba) throw new Error('Não achei a aba "' + ABA_ACHADOS + '".');

    const dados = aba.getDataRange().getValues();
    const cab = dados[0].map(h => String(h).trim());
    const col = nome => cab.indexOf(nome);
    const jaTem = new Set();
    for (let i = 1; i < dados.length; i++) {
      const id = col('ID') >= 0 ? String(dados[i][col('ID')]) : '';
      const link = col('Link') >= 0 ? String(dados[i][col('Link')]) : '';
      if (id) jaTem.add('id:' + id);
      if (link) jaTem.add('link:' + link);
    }

    const candidatos = [];
    config.categorias.forEach(c => {
      c.palavras.forEach(palavra => {
        let produtos = [];
        try { produtos = buscarProdutos_(palavra, 20); }
        catch (e) { console.warn('Falhou "' + palavra + '": ' + e.message); return; }
        produtos.forEach(p => {
          const preco = Number(p.priceMin) || 0;
          if (!p.offerLink || !preco) return;
          if (preco > config.precoMax) return;
          if ((Number(p.ratingStar) || 0) < config.notaMin) return;
          if ((Number(p.sales) || 0) < config.vendasMin) return;
          if ((Number(p.commissionRate) || 0) < config.comissaoMin) return;
          if (jaTem.has('id:' + p.itemId) || jaTem.has('link:' + p.offerLink)) return;
          jaTem.add('id:' + p.itemId);
          candidatos.push({ categoria: c.categoria, produto: p, nota: pontuacao_(p) });
        });
        Utilities.sleep(400);
      });
    });

    candidatos.sort((a, b) => b.nota - a.nota);

    // Equilibra as categorias: um de cada por vez, até o limite da rodada.
    const porCategoria = {};
    candidatos.forEach(c => (porCategoria[c.categoria] = porCategoria[c.categoria] || []).push(c));
    const escolhidos = [];
    while (escolhidos.length < config.porRodada && Object.keys(porCategoria).some(k => porCategoria[k].length)) {
      Object.keys(porCategoria).forEach(k => {
        if (escolhidos.length < config.porRodada && porCategoria[k].length) escolhidos.push(porCategoria[k].shift());
      });
    }

    const agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
    const linhas = escolhidos.map(c => {
      const p = c.produto;
      const valores = {
        'Mostrar': 'não',
        'Categoria': c.categoria,
        'Nome': limparNome_(p.productName),
        'Frase': '',
        'Preço': formatarPreco_(p.priceMin),
        'Preço antes': '',
        'Loja': 'Shopee',
        'Link': p.offerLink,
        'Imagem': p.imageUrl || '',
        'Origem': 'robô Shopee',
        'ID': String(p.itemId || ''),
        'Nota': Number(p.ratingStar) || '',
        'Vendas': Number(p.sales) || '',
        'Comissão': p.commissionRate ? (Number(p.commissionRate) * 100).toFixed(1) + '%' : '',
        'Encontrado em': agora
      };
      return cab.map(h => (h in valores ? valores[h] : ''));
    });

    if (linhas.length) {
      aba.getRange(aba.getLastRow() + 1, 1, linhas.length, cab.length).setValues(linhas);
    }
    console.log('Garimpo terminou: ' + linhas.length + ' sugestões novas de ' + candidatos.length + ' que passaram nos filtros.');
    return linhas.length;
  } finally {
    trava.releaseLock();
  }
}

/* ---------- Teste e agendamento ---------- */

function testarConexao() {
  const produtos = buscarProdutos_('fone bluetooth', 3);
  const msg = produtos.length
    ? 'Conexão ok! Exemplo: ' + limparNome_(produtos[0].productName) + ' — ' + formatarPreco_(produtos[0].priceMin)
    : 'A Shopee respondeu, mas não trouxe produtos pra "fone bluetooth".';
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {}
}

function ligarAgendamento() {
  desligarAgendamento();
  ScriptApp.newTrigger('garimpar').timeBased().everyDays(1).atHour(9).inTimezone('America/Sao_Paulo').create();
  ScriptApp.newTrigger('garimpar').timeBased().everyDays(1).atHour(17).inTimezone('America/Sao_Paulo').create();
  try { SpreadsheetApp.getUi().alert('Garimpo automático ligado: todo dia por volta das 9h e das 17h.'); } catch (e) {}
}

function desligarAgendamento() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'garimpar')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

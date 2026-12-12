/*
 * Garimpeiro — leitura das centrais de afiliado.
 * Este arquivo roda DENTRO da página da loja (no teu Chrome, com o teu login).
 * Ele só lê o que aparece na tela e clica nos mesmos botões que tu clicarias
 * ("Compartilhar → Copiar link", "Ganhe", "Obter link").
 *
 * Se uma loja mudar o layout, é aqui que se ajusta.
 */
(() => {
  if (window.__garimpei) return;

  const espera = ms => new Promise(r => setTimeout(r, ms));
  const ritmo = () => espera(1200 + Math.random() * 1600); // ritmo de gente
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  async function esperaAte(fn, ms = 12000, passo = 300) {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      try { const v = fn(); if (v) return v; } catch (e) { /* tenta de novo */ }
      await espera(passo);
    }
    return null;
  }

  /* ---------- números ---------- */
  function preco(s) {
    if (s === null || s === undefined) return null;
    const m = String(s).replace(/\s/g, '').match(/(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/);
    if (!m) return null;
    return parseFloat(m[1].replace(/\./g, '') + '.' + (m[2] || '0').padEnd(2, '0'));
  }
  function vendas(s) {
    if (!s) return null;
    const t = String(s).toLowerCase().replace(/\s/g, '');
    const m = t.match(/(\d+(?:[.,]\d+)?)(mil|k)?\+?vendid/) || t.match(/(\d+(?:[.,]\d+)?)(mil|k)?/);
    if (!m) return null;
    let n = parseFloat(m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    if (m[2]) n *= 1000;
    return Math.round(n);
  }
  function precoAria(el) {
    // Mercado Livre: aria-label "Agora: 56 reais com 01 centavo"
    if (!el) return null;
    const a = el.getAttribute('aria-label') || '';
    const m = a.match(/(\d[\d.]*)\s*reais(?:\s*com\s*(\d+)\s*centavo)?/);
    if (m) return parseFloat(m[1].replace(/\./g, '') + '.' + (m[2] || '0').padStart(2, '0'));
    const f = txt(el.querySelector('.andes-money-amount__fraction'));
    const c = txt(el.querySelector('.andes-money-amount__cents'));
    return f ? parseFloat(f.replace(/\./g, '') + '.' + (c || '00')) : null;
  }
  function imagem(img) {
    if (!img) return '';
    const s = img.currentSrc || img.src || img.dataset.src || img.getAttribute('data-src') || '';
    if (!s || s.startsWith('data:')) return img.dataset.src || '';
    return s.startsWith('//') ? 'https:' + s : s;
  }

  /* ---------- captura do "copiar" ---------- */
  function ligaCaptura() {
    window.__copiado = null;
    if (window.__capturaLigada) return;
    window.__capturaLigada = true;
    try {
      const orig = navigator.clipboard && navigator.clipboard.writeText;
      navigator.clipboard.writeText = async t => { window.__copiado = String(t); return orig ? orig.call(navigator.clipboard, t).catch(() => {}) : undefined; };
    } catch (e) { /* sem clipboard */ }
    const setData = DataTransfer.prototype.setData;
    DataTransfer.prototype.setData = function (tipo, v) { if (/text/.test(tipo)) window.__copiado = String(v); return setData.call(this, tipo, v); };
    document.addEventListener('copy', () => {
      const s = String(document.getSelection() || '');
      if (s) window.__copiado = s;
    }, true);
  }
  async function esperaCopia(regex, ms = 9000) {
    return esperaAte(() => {
      const c = window.__copiado;
      const m = c && c.match(regex);
      return m ? m[0] : null;
    }, ms);
  }

  function setInput(inp, valor) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    inp.focus();
    set.call(inp, valor);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    for (const tipo of ['keydown', 'keypress', 'keyup']) {
      inp.dispatchEvent(new KeyboardEvent(tipo, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    }
    const f = inp.form; if (f && f.requestSubmit) { try { f.requestSubmit(); } catch (e) { /* ok */ } }
  }

  async function rolaPraCarregar(vezes = 3) {
    for (let i = 0; i < vezes; i++) { window.scrollBy(0, window.innerHeight * 0.9); await espera(900); }
    window.scrollTo(0, 0);
  }

  function estado() {
    const t = (document.body && document.body.innerText) || '';
    if (/fa[çc]a login|entre na sua conta|iniciar sess[aã]o|entrar com|sign in/i.test(t) && t.length < 4000) return 'login';
    if (/captcha|verifica[çc][aã]o de seguran[çc]a|n[aã]o sou um rob[oô]|access denied/i.test(t)) return 'bloqueio';
    return 'ok';
  }

  /* =====================================================================
   * MERCADO LIVRE — https://www.mercadolivre.com.br/afiliados/hub
   * ===================================================================== */
  const ml = {
    cards: () => [...document.querySelectorAll('li.poly-card')],
    ler(card) {
      const a = card.querySelector('a.poly-component__title, .poly-component__title a, a[href*="/p/MLB"], a[href*="MLB"]');
      if (!a) return null;
      const href = a.href || '';
      // o código vem só do caminho: no fim do endereço (pdp_filters) fica um código de CATEGORIA,
      // igual pra vários produtos, que antes era confundido com o código do produto
      let caminho = href;
      try { caminho = new URL(href, location.href).pathname; } catch (e) { /* usa o href */ }
      const id = (caminho.match(/MLBU?-?\d+/) || [''])[0].replace('-', '');
      const labels = [...card.querySelectorAll('.polylabel-label')].map(txt);
      const nota = parseFloat((labels.find(l => /^\d([.,]\d)?$/.test(l)) || '').replace(',', '.')) || null;
      const vend = labels.find(l => /vendid/i.test(l)) || txt([...card.querySelectorAll('span')].find(s => /vendid/i.test(s.textContent)));
      const pill = [...card.querySelectorAll('.poly-pill__pill, [class*="pill"]')].map(txt).find(t => /%/.test(t)) || '';
      const atual = precoAria(card.querySelector('.poly-price__current .andes-money-amount') ||
        [...card.querySelectorAll('.andes-money-amount')].find(e => !/previous/.test(e.className)));
      const antes = precoAria(card.querySelector('.andes-money-amount--previous'));
      const destaque = txt(card.querySelector('.poly-component__highlight'));
      return {
        loja: 'Mercado Livre', chave: id || caminho.split('?')[0], id,
        nome: txt(a), preco: atual, precoAntes: antes && antes > (atual || 0) ? antes : null,
        nota, vendas: vendas(vend), comissao: (pill.match(/\d+(?:[.,]\d+)?\s*%/) || [''])[0].replace(/\s/g, ''),
        imagem: imagem(card.querySelector('img.poly-component__picture, img')),
        destaque, relampago: /rel[aâ]mpago|termina em/i.test(card.innerText)
      };
    },
    async buscar(termo) {
      const inp = await esperaAte(() => document.querySelector('input[placeholder="Busque produtos"], .hub__container input.andes-form-control__field'));
      if (!inp) return false;
      const antes = ml.cards().map(c => txt(c.querySelector('.poly-component__title'))).join('|');
      setInput(inp, termo);
      await esperaAte(() => {
        const agora = ml.cards().map(c => txt(c.querySelector('.poly-component__title'))).join('|');
        return agora && agora !== antes;
      }, 12000);
      await ritmo();
      return true;
    },
    async link(chave, nome) {
      ligaCaptura();
      const card = await acharCard('ml', chave, nome);
      if (!card) return { erro: 'card não encontrado' };
      card.scrollIntoView({ block: 'center' });
      await espera(500);
      const comp = [...card.querySelectorAll('button')].find(b => /compartilhar/i.test(b.innerText + (b.getAttribute('aria-label') || '')));
      if (!comp) return { erro: 'botão Compartilhar não encontrado' };
      comp.click();
      const copiar = await esperaAte(() => [...document.querySelectorAll('button')].find(b => /copiar link/i.test(b.innerText) && b.offsetParent));
      if (!copiar) return { erro: 'janela de compartilhar não abriu' };
      await espera(600);
      copiar.click();
      let link = await esperaCopia(/https:\/\/meli\.la\/\S+/);
      if (!link && /n[aã]o foi poss[ií]vel gerar/i.test(document.body.innerText)) {
        await espera(1500); copiar.click(); link = await esperaCopia(/https:\/\/meli\.la\/\S+/);
      }
      const fechar = document.querySelector('.andes-modal__close-button, button[aria-label="Fechar"]');
      if (fechar) fechar.click();
      await ritmo();
      return link ? { link } : { erro: 'link não gerado' };
    }
  };

  /* =====================================================================
   * SHEIN — https://m.shein.com/br/affiliate/
   * ===================================================================== */
  const shein = {
    cards: () => [...document.querySelectorAll('[class*="index-home_commodityCard"], [class*="commodityCard"]')]
      .filter((c, i, todos) => !todos.some((o, j) => j !== i && o.contains(c) && o !== c)),
    ler(card) {
      const nome = txt(card.querySelector('[class*="goodsName"]'));
      if (!nome) return null;
      const t = card.innerText;
      const img = [...card.querySelectorAll('img')].find(i => !/affiliate_dist|static\/media/.test(i.src || '') && /ltwebstatic|shein/.test((i.src || '') + (i.dataset.src || '')));
      const valor = preco(txt(card.querySelector('[class*="index-home_amount"], [class*="_amount"]')));
      const ganho = preco(txt(card.querySelector('[class*="newAmount"]')));
      const desc = (t.match(/-\s*(\d{1,2})\s*%/) || [])[1];
      const antes = desc && valor ? Math.round(valor / (1 - desc / 100) * 100) / 100 : null;
      const nEstrelas = card.querySelectorAll('[class*="star"] svg, [class*="Star"] svg, [class*="star"] i').length;
      // código fixo do produto (o mesmo em toda rodada), usado pra não repetir achado
      const comId = card.matches('[data-id]') ? card : card.querySelector('[data-id]');
      const id = ((comId && comId.getAttribute('data-id')) || '').replace(/\D/g, '');
      return {
        loja: 'Shein', chave: id || nome.slice(0, 80), id,
        nome, preco: valor, precoAntes: antes,
        nota: null, estrelas: nEstrelas || null,
        avaliacoes: vendas((t.match(/\((\d[\d.,]*\+?(?:mil|k)?)\)/i) || [])[1]),
        vendas: vendas((t.match(/(\d[\d.,]*\s*(?:mil|k)?\+?)\s*vendid/i) || [])[1]),
        comissao: ganho && valor ? Math.round(ganho / valor * 100) + '%' : '',
        maisVendido: (t.match(/#\d+\s*Mais Vendidos/i) || [''])[0],
        imagem: imagem(img),
        relampago: /rel[aâ]mpago|termina em|flash/i.test(t)
      };
    },
    async aba(nome) {
      const el = await esperaAte(() => [...document.querySelectorAll('span,div,li,a')].find(e => e.children.length === 0 && txt(e) === nome));
      if (!el) return false;
      const antes = shein.cards().map(c => txt(c.querySelector('[class*="goodsName"]'))).slice(0, 3).join('|');
      el.click();
      await esperaAte(() => {
        const agora = shein.cards().map(c => txt(c.querySelector('[class*="goodsName"]'))).slice(0, 3).join('|');
        return agora && agora !== antes;
      }, 10000);
      await rolaPraCarregar(2);
      await ritmo();
      return true;
    },
    async buscar(termo) {
      const inp = await esperaAte(() => [...document.querySelectorAll('input')].find(i => /pesquisar/i.test(i.placeholder) && i.offsetParent));
      if (!inp) return false;
      setInput(inp, termo);
      await espera(4000);
      await esperaAte(() => shein.cards().length > 0, 10000);
      await rolaPraCarregar(2);
      return true;
    },
    async link(chave, nome) {
      ligaCaptura();
      const card = await acharCard('shein', chave, nome);
      if (!card) return { erro: 'card não encontrado' };
      card.scrollIntoView({ block: 'center' });
      await espera(500);
      const btn = card.querySelector('[class*="index-home_button"], [class*="shareBtn"]') ||
        [...card.querySelectorAll('button,div,span')].find(b => /^ganhe/i.test(txt(b)) && b.children.length <= 3);
      if (!btn) return { erro: 'botão Ganhe não encontrado' };
      btn.click();
      const link = await esperaCopia(/https:\/\/onelink\.shein\.com\/\S+/);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await ritmo();
      return link ? { link } : { erro: 'link não gerado' };
    }
  };

  /* =====================================================================
   * SHOPEE — https://affiliate.shopee.com.br/offer/product_offer
   * (montado a partir do fluxo conhecido; conferir na primeira rodada)
   * ===================================================================== */
  const shopee = {
    cards() {
      const links = [...document.querySelectorAll('a[href*="/offer/product_offer/"]')];
      const cards = links.map(a => {
        let el = a;
        for (let i = 0; i < 5 && el.parentElement; i++) {
          if (/R\$/.test(el.innerText) && el.querySelector('img')) break;
          el = el.parentElement;
        }
        return el;
      });
      return [...new Set(cards)];
    },
    ler(card) {
      const a = card.matches('a[href*="/offer/product_offer/"]') ? card : card.querySelector('a[href*="/offer/product_offer/"]');
      if (!a) return null;
      const id = (a.href.match(/product_offer\/(\d+)/) || [])[1] || '';
      const linhas = card.innerText.split('\n').map(s => s.trim()).filter(Boolean);
      const nome = linhas.find(l => l.length > 15 && !/R\$|%|vendid|comiss/i.test(l)) || '';
      // preço: ignora as linhas de comissão ("Ganhe R$ 2,50"), que não são o preço do produto
      const textoPreco = linhas.filter(l => !/comiss|ganh|receba|ganho/i.test(l)).join('\n');
      const precos = (textoPreco.match(/R\$\s?[\d.]+(?:,\d{2})?/g) || []).map(preco);
      const com = (card.innerText.match(/(\d+(?:[.,]\d+)?)\s*%/) || [])[0] || '';
      const vend = (card.innerText.match(/(\d[\d.,]*\s*(?:mil|k)?\+?)\s*vendid/i) || [])[1];
      return {
        loja: 'Shopee', chave: id || nome.slice(0, 80), id, nome,
        preco: precos.length ? Math.min(...precos.filter(Boolean)) : null, precoAntes: null,
        nota: null, vendas: vendas(vend), comissao: com.replace(/\s/g, ''),
        imagem: imagem(card.querySelector('img')),
        relampago: /rel[aâ]mpago|termina em/i.test(card.innerText)
      };
    },
    async buscar(termo) {
      const inp = await esperaAte(() => [...document.querySelectorAll('input')].find(i => /pesquis|busca|search|nome do produto/i.test(i.placeholder) && i.offsetParent));
      if (!inp) return false;
      setInput(inp, termo);
      await espera(4000);
      await esperaAte(() => shopee.cards().length > 0, 10000);
      await ritmo();
      return true;
    },
    async link(chave, nome) {
      ligaCaptura();
      const card = await acharCard('shopee', chave, nome);
      if (!card) return { erro: 'card não encontrado' };
      card.scrollIntoView({ block: 'center' });
      await espera(500);
      const btn = [...card.querySelectorAll('button,a,span,div')].find(b => /obter link|get link/i.test(txt(b)) && b.children.length <= 2);
      if (!btn) return { erro: 'botão Obter link não encontrado' };
      btn.click();
      const re = /https:\/\/(?:s\.shopee\.com\.br|br\.shp\.ee|shope\.ee)\/\S+/;
      const link = await esperaAte(() => {
        const campos = [...document.querySelectorAll('input,textarea')].map(e => e.value).join(' ');
        const m = (campos + ' ' + (window.__copiado || '') + ' ' + document.body.innerText).match(re);
        return m ? m[0] : null;
      }, 12000);
      const fechar = [...document.querySelectorAll('button,[class*="close"]')].find(b => /fechar|cancelar|close/i.test(txt(b) + (b.getAttribute('aria-label') || '') + b.className));
      if (fechar) fechar.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await ritmo();
      return link ? { link } : { erro: 'link não gerado' };
    }
  };

  const LOJAS = { ml, shein, shopee };

  const parecido = (a, b) => {
    const n = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const A = new Set(n(a).split(' ').filter(w => w.length > 2)), B = new Set(n(b).split(' ').filter(w => w.length > 2));
    if (!A.size || !B.size) return 0;
    let c = 0; A.forEach(w => { if (B.has(w)) c++; });
    return c / Math.min(A.size, B.size);
  };

  /** Procura o card rolando a página: as centrais só montam o card quando ele aparece na tela. */
  async function acharCard(loja, chave, nome) {
    const L = LOJAS[loja];
    const procura = () => {
      let melhor = null, nota = 0;
      for (const c of L.cards()) {
        let r = null; try { r = L.ler(c); } catch (e) { /* card vazio */ }
        if (!r) continue;
        if (r.chave === chave) return c;
        const p = nome ? parecido(nome, r.nome) : 0;
        if (p > nota) { nota = p; melhor = c; }
      }
      return nota >= 0.85 ? melhor : null;
    };
    window.scrollTo(0, 0);
    await espera(700);
    let parado = 0;
    for (let i = 0; i < 80; i++) {
      const c = procura();
      if (c) return c;
      const antes = window.scrollY, alturaAntes = document.documentElement.scrollHeight;
      window.scrollBy(0, window.innerHeight * 0.7);
      await espera(800);
      if (window.scrollY === antes && document.documentElement.scrollHeight === alturaAntes) {
        // chegou ao fim: espera a lista carregar mais; se nada mudar duas vezes, desiste
        await espera(1500);
        if (document.documentElement.scrollHeight === alturaAntes && ++parado >= 2) break;
      } else parado = 0;
    }
    return procura();
  }

  /** Lê os cards enquanto rola, juntando todos (os de baixo só aparecem rolando). */
  async function coletarRolando(loja, passos = 30) {
    const L = LOJAS[loja], vistos = new Map();
    const junta = () => {
      for (const c of L.cards()) {
        let r = null; try { r = L.ler(c); } catch (e) { /* vazio */ }
        if (r && r.nome && r.preco && !vistos.has(r.chave)) vistos.set(r.chave, r);
      }
    };
    window.scrollTo(0, 0);
    await espera(600);
    for (let i = 0; i < passos; i++) {
      junta();
      const antes = window.scrollY;
      window.scrollBy(0, window.innerHeight * 0.8);
      await espera(900);
      if (window.scrollY === antes) { junta(); break; }
    }
    junta();
    window.scrollTo(0, 0);
    return [...vistos.values()];
  }

  window.__garimpei = {
    estado,
    async esperarCards(loja, ms = 20000) {
      const n = await esperaAte(() => { const c = LOJAS[loja].cards(); return c.length ? c.length : null; }, ms);
      if (n) await rolaPraCarregar(2);
      return { estado: estado(), cards: n || 0, textoTela: ((document.body && document.body.innerText) || '').length };
    },
    coletar: (loja) => coletarRolando(loja),
    buscar: (loja, termo) => LOJAS[loja].buscar(termo),
    aba: (loja, nome) => (LOJAS[loja].aba ? LOJAS[loja].aba(nome) : false),
    link: (loja, chave, nome) => LOJAS[loja].link(chave, nome),
    _teste: { preco, vendas }
  };
})();

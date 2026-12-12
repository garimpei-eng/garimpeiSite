/**
 * Ponte Garimpeiro ↔ planilha
 * ---------------------------
 * Deixa a extensão "Garimpeiro" (Chrome) ler os achados que já estão na
 * planilha e acrescentar achados novos na aba "Achados".
 *
 * Instalar (uma vez):
 * 1. Na planilha "Garimpei — Achados": Extensões → Apps Script.
 * 2. Clique em "+" ao lado de Arquivos → Script, chame de "ponte" e cole este
 *    código inteiro. Salve.
 * 3. Engrenagem (Configurações do projeto) → Propriedades do script →
 *    adicione GARIMPEI_TOKEN com uma senha longa inventada por você
 *    (ex.: três palavras e números). A mesma senha vai na extensão.
 * 4. Implantar → Nova implantação → tipo "App da Web".
 *    Executar como: Eu. Quem pode acessar: Qualquer pessoa.
 *    Copie a URL que termina em /exec e cole na extensão.
 *
 * Sem o token certo, a ponte não lê nem grava nada.
 */

const PONTE_ABA = 'Achados';
const PONTE_ABA_LOG = 'Garimpo log';
const PONTE_TEXTO = ['Preço', 'Preço antes', 'Vendas', 'ID', 'Comissão', 'Nota', 'Encontrado em'];

function ponteToken_() {
  return PropertiesService.getScriptProperties().getProperty('GARIMPEI_TOKEN') || '';
}

function ponteResposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ponteChaveImagem_(u) {
  let s = String(u || '').trim().toLowerCase();
  if (!s || s.indexOf('data:') === 0) return '';
  s = s.replace(/^https?:\/\//, '').replace(/^\/\//, '').split(/[?#]/)[0];
  s = s.replace(/(_thumbnail)?_\d+x\d*(?=\.|$)/, '').replace(/\.(webp|jpe?g|png|gif|avif)$/, '');
  return s.length > 15 ? s : '';
}

/** Código da loja, foto e link: o que identifica um achado. */
function ponteChaves_(a) {
  const ks = [];
  const id = String(a.ID || '').replace(/^'/, '').trim().toUpperCase();
  if (id) ks.push('id:' + id);
  const img = ponteChaveImagem_(a.Imagem);
  if (img) ks.push('img:' + img);
  const link = String(a.Link || '').trim();
  if (link) ks.push('link:' + link);
  return ks;
}

function ponteAutorizado_(token) {
  const certo = ponteToken_();
  return certo.length >= 12 && token === certo;
}

/** GET ?token=...  → { ok, cabecalho, achados: [{Mostrar, Nome, Link, ...}] } */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!ponteAutorizado_(p.token)) return ponteResposta_({ ok: false, erro: 'token inválido' });
  const aba = SpreadsheetApp.getActive().getSheetByName(PONTE_ABA);
  if (!aba) return ponteResposta_({ ok: false, erro: 'aba Achados não encontrada' });
  const dados = aba.getDataRange().getDisplayValues();
  const cab = dados.shift().map(String);
  const achados = dados
    .filter(l => l.some(v => String(v).trim()))
    .map(l => {
      const o = {};
      cab.forEach((c, i) => { if (c) o[c] = l[i]; });
      return o;
    });
  return ponteResposta_({ ok: true, cabecalho: cab, achados: achados });
}

/** POST {token, achados:[{Mostrar, Categoria, Nome, ...}], log:"..."} → { ok, gravados } */
function doPost(e) {
  let corpo;
  try { corpo = JSON.parse(e.postData.contents); } catch (err) {
    return ponteResposta_({ ok: false, erro: 'corpo inválido' });
  }
  if (!ponteAutorizado_(corpo.token)) return ponteResposta_({ ok: false, erro: 'token inválido' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActive();
    let gravados = 0;
    const novos = Array.isArray(corpo.achados) ? corpo.achados.slice(0, 30) : [];
    if (novos.length) {
      const aba = ss.getSheetByName(PONTE_ABA);
      const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0].map(String);
      // Recusa o que já existe pelo código, pela foto ou pelo link (o link da Shein e do
      // Mercado Livre muda a cada clique, então só o link não bastava). Também recusa
      // repetidos dentro do mesmo envio.
      const existentes = new Set();
      aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getDisplayValues().slice(1)
        .forEach(l => ponteChaves_({ ID: l[cab.indexOf('ID')], Imagem: l[cab.indexOf('Imagem')], Link: l[cab.indexOf('Link')] })
          .forEach(k => existentes.add(k)));
      const linhas = novos
        .filter(a => {
          if (!a || !a.Nome || !a.Link) return false;
          const ks = ponteChaves_(a);
          if (ks.some(k => existentes.has(k))) return false;
          ks.forEach(k => existentes.add(k));
          return true;
        })
        .map(a => cab.map(c => {
          const v = a[c] === undefined || a[c] === null ? '' : String(a[c]).slice(0, 500);
          // texto puro: evita que "+10mil" ou "=..." virem fórmula
          if (v && (PONTE_TEXTO.indexOf(c) >= 0 || /^[=+\-@]/.test(v))) return "'" + v;
          return v;
        }));
      if (linhas.length) {
        aba.getRange(aba.getLastRow() + 1, 1, linhas.length, cab.length).setValues(linhas);
        gravados = linhas.length;
      }
    }
    if (corpo.log) {
      let log = ss.getSheetByName(PONTE_ABA_LOG);
      if (!log) {
        log = ss.insertSheet(PONTE_ABA_LOG);
        log.appendRow(['Quando', 'Resumo']);
      }
      log.appendRow([new Date(), String(corpo.log).slice(0, 4000)]);
    }
    return ponteResposta_({ ok: true, gravados: gravados });
  } finally {
    lock.releaseLock();
  }
}

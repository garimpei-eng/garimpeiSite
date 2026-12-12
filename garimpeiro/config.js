/* Configuração padrão do Garimpeiro. Tudo isso pode ser mudado na tela de opções. */
const PADRAO = {
  ligado: true,
  horarios: ['08:36', '12:36', '18:36'],
  porRodada: 8,
  natalAte: '12-24',          // até esse dia (mm-dd), metade dos achados é de Natal
  publicarDireto: true,       // true = entra com Mostrar "sim"
  compararPrecos: true,       // procura o mesmo produto nas outras lojas e fica com o mais barato

  lojas: { ml: true, shein: true, shopee: true },

  filtros: {
    notaMin: 4.7,
    vendasMin: 500,
    precoMax: 200,
    precoMin: 8,
    proibidas: 'vestido, blusa, camiseta, calça, saia, short, biquíni, lingerie, cueca, calcinha, sutiã, roupa, tênis, sandália, sapato, bolsa feminina, suplemento, whey, creatina, emagrec, automotiv, peça de carro, motocicleta, pneu, arma, cigarro, vape, aposta, adulto, sex'
  },

  buscas: {
    casa: 'organizador, cozinha utilidades, luminária, decoração quarto, banheiro',
    tech: 'fone bluetooth, suporte celular, carregador, smartwatch, caixa de som',
    beleza: 'skincare, organizador maquiagem, secador de cabelo, escova alisadora, perfume',
    natal: 'enfeites de natal, árvore de natal, kit presente natal, pisca pisca, decoração natal'
  },
  buscasPorRodada: 2,          // quantas buscas por categoria em cada loja (sorteadas)

  sheinAbas: 'Casa e Decoração, Beleza e Saúde, Eletrônicos',

  planilha: { url: '', token: '' },

  ia: {
    provedor: 'gemini',        // 'gemini' ou 'anthropic'
    chave: '',
    modelo: 'gemini-flash-lite-latest'
  }
};

const URLS = {
  ml: 'https://www.mercadolivre.com.br/afiliados/hub?is_affiliate=true',
  shein: 'https://m.shein.com/br/affiliate/',
  shopee: 'https://affiliate.shopee.com.br/offer/product_offer'
};

const NOME_LOJA = { ml: 'Mercado Livre', shein: 'Shein', shopee: 'Shopee' };

function mescla(base, extra) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const k of Object.keys(extra || {})) {
    const v = extra[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object'
      ? mescla(base[k], v) : v;
  }
  return out;
}

async function lerConfig() {
  const { config } = await chrome.storage.local.get('config');
  return mescla(PADRAO, config || {});
}

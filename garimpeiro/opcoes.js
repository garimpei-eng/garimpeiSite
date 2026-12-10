const campos = [...document.querySelectorAll('[data-k]')];
const pega = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
const poe = (o, k, v) => { const ps = k.split('.'); const u = ps.pop(); ps.reduce((a, p) => (a[p] = a[p] || {}), o)[u] = v; };
const msg = t => { document.getElementById('msg').textContent = t; };

async function carregar() {
  const cfg = await lerConfig();
  for (const c of campos) {
    const v = pega(cfg, c.dataset.k);
    if (c.type === 'checkbox') c.checked = !!v;
    else c.value = Array.isArray(v) ? v.join(', ') : (v ?? '');
  }
}

async function salvar() {
  const cfg = await lerConfig();
  for (const c of campos) {
    let v = c.type === 'checkbox' ? c.checked : c.value.trim();
    if (c.type === 'number') v = Number(v);
    if (c.dataset.tipo === 'lista') v = v.split(/[,\s]+/).filter(h => /^\d{1,2}:\d{2}$/.test(h)).map(h => h.padStart(5, '0'));
    poe(cfg, c.dataset.k, v);
  }
  if (cfg.planilha.url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(cfg.planilha.url)) {
    msg('A URL da ponte precisa começar com https://script.google.com/');
    return false;
  }
  await chrome.storage.local.set({ config: cfg });
  msg('Salvo.');
  return true;
}

document.getElementById('salvar').onclick = salvar;
document.getElementById('testar').onclick = async () => {
  if (!(await salvar())) return;
  msg('Testando...');
  const r = await chrome.runtime.sendMessage('testar');
  msg(`Planilha: ${r.planilha} · IA: ${r.ia}`);
};
carregar();

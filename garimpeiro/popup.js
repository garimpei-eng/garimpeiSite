const $ = id => document.getElementById(id);
const hora = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function atualiza() {
  const { ultima, andamento, presaMs } = await chrome.runtime.sendMessage('status');
  const parado = andamento ? Date.now() - andamento.quando : 0;
  const presa = andamento && parado > (presaMs || 12 * 60e3);
  const min = Math.floor(parado / 60e3);
  $('agora').textContent = !andamento ? 'Parado.'
    : presa ? `Travou em "${andamento.texto}" há ${min} min. Clique abaixo pra destravar e garimpar de novo.`
    : andamento.texto + (min >= 1 ? ` (há ${min} min)` : '');
  $('ir').disabled = !!andamento && !presa;
  $('ir').textContent = presa ? 'Destravar e garimpar' : 'Garimpar agora';
  if (ultima) {
    const l = [];
    l.push(`${hora(ultima.inicio)} (${ultima.origem})`);
    l.push(ultima.erro ? 'Erro: ' + ultima.erro : `${ultima.novos.length} achado(s) novo(s)`);
    if (ultima.vistos !== undefined) l.push(`Vistos: ${ultima.vistos} · passaram nos filtros: ${ultima.filtrados || 0}`);
    if (ultima.novos.length) l.push('\n' + ultima.novos.map(n => '• ' + n).join('\n'));
    if (ultima.comparacoes && ultima.comparacoes.length) l.push('\nMais barato em outra loja:\n' + ultima.comparacoes.map(n => '• ' + n).join('\n'));
    if (ultima.problemas.length) l.push('\nAvisos:\n' + ultima.problemas.map(n => '• ' + n).join('\n'));
    $('ultima').textContent = l.join('\n');
  }
}

$('ir').onclick = async () => { await chrome.runtime.sendMessage('garimpar'); setTimeout(atualiza, 800); };
atualiza();
setInterval(atualiza, 2000);

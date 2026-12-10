const $ = id => document.getElementById(id);
const hora = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function atualiza() {
  const { ultima, andamento } = await chrome.runtime.sendMessage('status');
  $('agora').textContent = andamento ? andamento.texto : 'Parado.';
  $('ir').disabled = !!andamento;
  if (ultima) {
    const l = [];
    l.push(`${hora(ultima.inicio)} (${ultima.origem})`);
    l.push(ultima.erro ? 'Erro: ' + ultima.erro : `${ultima.novos.length} achado(s) novo(s)`);
    if (ultima.vistos !== undefined) l.push(`Vistos: ${ultima.vistos} · passaram nos filtros: ${ultima.filtrados || 0}`);
    if (ultima.novos.length) l.push('\n' + ultima.novos.map(n => '• ' + n).join('\n'));
    if (ultima.problemas.length) l.push('\nAvisos:\n' + ultima.problemas.map(n => '• ' + n).join('\n'));
    $('ultima').textContent = l.join('\n');
  }
}

$('ir').onclick = async () => { await chrome.runtime.sendMessage('garimpar'); setTimeout(atualiza, 800); };
atualiza();
setInterval(atualiza, 2000);

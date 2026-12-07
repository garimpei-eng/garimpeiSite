/*
 * Senha da Fila do WhatsApp.
 *
 * Roda na Vercel antes de entregar /whatsapp.html. Sem usuário e senha certos, a página não é enviada.
 * As senhas NÃO ficam aqui: cada usuário tem só um hash PBKDF2-SHA256 com sal próprio,
 * que serve pra conferir a senha mas não deixa ler qual ela é.
 * Pra criar, trocar ou tirar um usuário, peça ao Claude: ele gera o hash novo.
 */

export const config = {
  matcher: ["/whatsapp.html", "/whatsapp"],
};

const RODADAS = 300000;
const USUARIOS: Record<string, { sal: string; hash: string }> = {
  admCarol: { sal: "t8Pc4WKVm4hE6cw5pP3DcA==", hash: "FyHS47CEyk2s6kt5g2ZBPmgjLtPxnMlvWUsIgJZKP6g=" },
  admBine: { sal: "xFYFho91ZdsnQBdzsLuHyQ==", hash: "DzbTEpc7POVmtyi8achfL7XdnUErvtDeRTPsvmy/cKg=" },
};

const REALM = 'Basic realm="Fila do Garimpei", charset="UTF-8"';
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function pedeSenha(texto: string): Response {
  return new Response(texto, {
    status: 401,
    headers: {
      "WWW-Authenticate": REALM,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function credenciais(request: Request): { usuario: string; senha: string } | null {
  const auth = request.headers.get("authorization") || "";
  const [tipo, valor] = auth.split(" ");
  if (!valor || tipo.toLowerCase() !== "basic") return null;
  try {
    const texto = new TextDecoder().decode(bytes(valor));
    const i = texto.indexOf(":");
    return i < 0 ? null : { usuario: texto.slice(0, i), senha: texto.slice(i + 1) };
  } catch {
    return null;
  }
}

async function confere(usuario: string, senha: string): Promise<boolean> {
  const u = Object.prototype.hasOwnProperty.call(USUARIOS, usuario) ? USUARIOS[usuario] : null;
  // Usuário inexistente também faz a conta inteira, pra não dar pista pelo tempo de resposta.
  const alvo = u ?? Object.values(USUARIOS)[0];
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(alvo.sal), iterations: RODADAS }, chave, 256));
  const esperado = bytes(alvo.hash);
  let dif = bits.length ^ esperado.length;
  for (let i = 0; i < esperado.length; i++) dif |= bits[i] ^ esperado[i];
  return u !== null && dif === 0;
}

export default async function middleware(request: Request) {
  const c = credenciais(request);
  if (!c || !(await confere(c.usuario, c.senha))) return pedeSenha("Usuário ou senha incorretos.");
  // Certo: não retorna nada e a Vercel entrega a página normalmente.
}

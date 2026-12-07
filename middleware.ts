/*
 * Senha da Fila do WhatsApp.
 *
 * Roda na Vercel antes de entregar /whatsapp.html. Sem a senha certa, a página não é enviada.
 * A senha NÃO fica aqui no código: ela vem da variável de ambiente FILA_SENHA,
 * configurada na Vercel (Settings → Environment Variables).
 * Enquanto FILA_SENHA não existir, a página fica trancada para todo mundo.
 */

export const config = {
  matcher: ["/whatsapp.html", "/whatsapp"],
};

const REALM = 'Basic realm="Fila do Garimpei", charset="UTF-8"';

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

function senhaDoPedido(request: Request): string | null {
  const auth = request.headers.get("authorization") || "";
  const [tipo, valor] = auth.split(" ");
  if (!valor || tipo.toLowerCase() !== "basic") return null;
  try {
    const bin = atob(valor);
    const texto = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const i = texto.indexOf(":");
    return i < 0 ? null : texto.slice(i + 1); // o usuário pode ser qualquer um; vale só a senha
  } catch {
    return null;
  }
}

function iguais(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}

export default function middleware(request: Request) {
  const senha = process.env.FILA_SENHA;
  if (!senha) return pedeSenha("A senha da Fila do WhatsApp ainda não foi configurada na Vercel.");
  const tentativa = senhaDoPedido(request);
  if (tentativa === null || !iguais(tentativa, senha)) return pedeSenha("Senha incorreta.");
  // Senha certa: não retorna nada e a Vercel entrega a página normalmente.
}

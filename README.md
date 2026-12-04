# Site do Garimpei

Site estático (HTML + CSS + JS, sem build). Funciona direto na Vercel.

## Arquivos

- `index.html`: o site inteiro. A configuração e a lista de achados ficam no fim do arquivo.
- `privacidade.html`: política de privacidade simples. Revise antes de publicar.
- `assets/`: Pepita, favicon e, depois, as fotos dos achados (sugestão: `assets/achados/`).

## Como atualizar

Abra `index.html` e procure por `CONFIGURAÇÃO`:

- `grupoWhatsApp`: cole o link de convite da comunidade. Enquanto estiver vazio, o botão mostra "Grupo abre em breve".
- `instagram`, `tiktok`, `email`: já preenchidos.

Logo abaixo fica a lista `ACHADOS`. Cada produto é um bloco assim:

```js
{ categoria: "casa", nome: "Nome do produto", frase: "Olha o que eu garimpei: ...", preco: "R$ 59,90", precoAntes: "", loja: "Shopee", link: "https://link-de-afiliado", imagem: "assets/achados/produto.jpg" },
```

- `categoria`: `casa`, `tech` ou `beleza`.
- `precoAntes`: só preencha se a loja mostrar esse preço de verdade.
- `link`: o link de afiliado. Sem link, o botão aparece como "link em breve".
- A lista começa vazia. Enquanto estiver vazia, o site mostra a mensagem "A primeira peneirada está chegando" com os botões das redes. Assim que tiver um achado, a vitrine e os filtros aparecem sozinhos.

## Publicar na Vercel

1. Crie um repositório no GitHub (ex.: `garimpei-site`) e envie todos estes arquivos.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Não precisa de build command nem de output directory.
4. Clique em **Deploy**. O endereço sai como `nome-do-projeto.vercel.app`.

Depois disso, cada alteração enviada para o GitHub publica o site sozinha.

Quando quiser um domínio próprio: registre no registro.br e adicione em **Project → Settings → Domains** na Vercel.

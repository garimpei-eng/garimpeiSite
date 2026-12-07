# Site do Garimpei

Site estático (HTML + CSS + JS, sem build). Funciona direto na Vercel.

## Arquivos

- `index.html`: o site inteiro. A configuração fica no fim do arquivo.
- `garimpei-achados-modelo.csv`: modelo para criar a planilha dos achados.
- `whatsapp.html`: Fila do WhatsApp, página interna com senha (não aparece no Google nem tem link no site). Ver a seção abaixo.
- `middleware.ts`: pede a senha antes de entregar a Fila do WhatsApp.
- `privacidade.html`: política de privacidade simples. Revise antes de publicar.
- `assets/`: Pepita, favicon e, depois, as fotos dos achados (sugestão: `assets/achados/`).

## Como atualizar os achados (pela planilha)

O site lê os achados de uma planilha do Google. Depois de ligar, atualizar é só adicionar uma linha.

### Ligar uma vez

1. Entre no Google Sheets com a conta garimpeiadm@gmail.com e crie uma planilha em branco.
2. **Arquivo → Importar → Upload** e envie o `garimpei-achados-modelo.csv`. Escolha **Substituir planilha**.
3. **Arquivo → Compartilhar → Publicar na Web**. Escolha a aba da planilha e o formato **Valores separados por vírgula (.csv)**. Clique em **Publicar** e copie o link.
4. No GitHub, abra o `index.html`, procure por `planilha: ""` e cole o link entre as aspas. Clique em **Commit changes**.

Atenção: a planilha publicada fica visível para qualquer pessoa com o link. Não coloque nela nada além dos achados.

### Colunas

| Coluna | O que vai |
| --- | --- |
| Mostrar | `sim` para aparecer no site. Qualquer outra coisa esconde (bom pra tirar oferta que acabou). Dá pra transformar em caixa de seleção. |
| Categoria | `casa`, `tech` ou `beleza` |
| Nome | nome do produto |
| Frase | a frase no tom do Garimpei |
| Preço | ex.: `R$ 59,90` ou só `59,90` |
| Preço antes | só se a loja mostrar esse preço de verdade |
| Loja | Mercado Livre, Shein, Shopee... |
| Link | o link de afiliado |
| Imagem | endereço da foto do produto (na loja: botão direito na foto → copiar endereço da imagem) |
| Código | opcional. O mesmo número do post no Insta/TikTok (ex.: `12`). Aparece na foto do card e a pessoa acha o produto digitando `12` ou `#12` na busca do site. |

As linhas mais de baixo aparecem primeiro no site. O Google leva alguns minutos para atualizar a versão publicada, então um achado novo pode demorar uns 5 minutos para aparecer.

### Sem planilha

Enquanto `planilha` estiver vazio, o site usa a lista `ACHADOS` dentro do `index.html`.

## Publicar na Vercel

1. Crie um repositório no GitHub (ex.: `garimpei-site`) e envie todos estes arquivos.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Não precisa de build command nem de output directory.
4. Clique em **Deploy**. O endereço sai como `nome-do-projeto.vercel.app`.

Depois disso, cada alteração enviada para o GitHub publica o site sozinha.

Quando quiser um domínio próprio: registre no registro.br e adicione em **Project → Settings → Domains** na Vercel.

## Fila do WhatsApp (`/whatsapp.html`)

Página interna para postar os achados no grupo e no canal, à mão e rápido.

**Senha:** a página pede senha (`middleware.ts`). A senha fica na Vercel, em **Settings → Environment Variables**, na variável `FILA_SENHA` (ambiente Production). Depois de criar ou trocar a senha, faça um **Redeploy** do projeto. Sem essa variável, a página fica trancada para todo mundo. No pedido de login, o usuário pode ser qualquer um; só a senha conta. Ela lê a mesma planilha do site e mostra só os achados com `sim` em Mostrar, os mais novos primeiro.

- **Poste agora:** os próximos achados do horário (9h, 12h e 19h). A quantidade por horário muda no fim da página.
- **Copiar texto:** copia a mensagem pronta.
- **Abrir no WhatsApp:** abre o WhatsApp com a mensagem escrita; é só escolher o grupo ou o canal.
- **Já postei:** tira o achado da fila. Fica guardado no aparelho; em "Já postados" dá pra devolver pra fila.

O modelo da mensagem está em dois lugares, que precisam ficar iguais: a função `montaMensagem` no `whatsapp.html` e a fórmula da célula A2 da aba **WhatsApp** da planilha. Se a planilha inteira for publicada na web (não só a aba Achados), a página passa a usar a mensagem da aba WhatsApp.


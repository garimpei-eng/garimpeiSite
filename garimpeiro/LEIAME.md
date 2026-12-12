# Garimpeiro (extensão do Chrome)

Faz o garimpo do Garimpei sem o Claude. Em cada rodada (8h36, 12h36 e 18h36), ela:

1. Lê os achados que já estão na planilha, pra não repetir (compara código do produto, foto e link).
2. Abre uma janela do Chrome e passa pelas centrais de afiliado do Mercado Livre, da Shopee e da Shein, com o teu login. Lá ela lê os produtos recomendados e faz algumas buscas por casa, tech, beleza e, até 24/12, Natal.
3. Tira o que não serve: preço fora da faixa, nota baixa, poucas vendas, oferta relâmpago, palavras proibidas e o que já está no ar.
4. Manda os melhores pra IA, que escolhe os 8 achados e escreve o nome curto e a frase no tom do Garimpei.
5. Compara o preço: procura cada achado escolhido nas outras lojas e, se o mesmo produto estiver mais barato em outra, fica com essa versão (a IA confere se é mesmo o mesmo produto). O que foi comparado fica anotado na coluna **Origem** da planilha. Dá pra desligar nas opções.
6. Gera o link de afiliado clicando em "Compartilhar → Copiar link" (ML), "Obter link" (Shopee) ou "Ganhe" (Shein).
7. Grava as linhas na aba **Achados**, com Mostrar = "sim", e um resumo na aba **Garimpo log**. Também avisa por notificação no Windows.

O PC precisa estar ligado, com o Chrome aberto e logado nas três centrais. Se a rodada atrasar mais de 3 horas (PC desligado), ela é pulada.

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `manifest.json` | identidade e permissões da extensão |
| `background.js` | o motor: agenda, rodada, IA, planilha |
| `lojas.js` | leitura das páginas de cada loja. **É aqui que se ajusta quando uma loja muda o layout.** |
| `logica.js` | filtros, pontuação, pedido pra IA e formato da linha da planilha |
| `config.js` | valores padrão (horários, filtros, buscas) |
| `opcoes.html/js` | tela de opções |
| `popup.html/js` | botão "Garimpar agora" e resumo da última rodada |
| `ponte-planilha.gs` | Apps Script que deixa a extensão ler e gravar na planilha |

## Instalar

### 1. Ponte da planilha (uma vez)
1. Na planilha **Garimpei — Achados**: Extensões → Apps Script.
2. Em Arquivos, clique em **+ → Script**, chame de `ponte` e cole o conteúdo de `ponte-planilha.gs`. Salve.
3. Engrenagem → **Propriedades do script** → adicione `GARIMPEI_TOKEN` com uma senha longa inventada (12 caracteres ou mais).
4. **Implantar → Nova implantação → App da Web**. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Autorize e copie a URL que termina em `/exec`.

### 2. Chave da IA
Em [aistudio.google.com](https://aistudio.google.com), entre com a conta do Garimpei e clique em **Get API key → Create API key**. O plano grátis basta pra 3 rodadas por dia.

### 3. Extensão
1. Baixe e descompacte a pasta `garimpeiro`.
2. No Chrome, abra `chrome://extensions`, ligue o **Modo do desenvolvedor** (canto superior direito) e clique em **Carregar sem compactação**. Escolha a pasta.
3. Fixe o ícone G na barra. Clique nele → **Opções e horários**. Cole a URL da ponte, a senha e a chave da IA. Clique em **Testar planilha e IA**.
4. Volte ao ícone e clique em **Garimpar agora** pra primeira rodada.

## Quando algo dá errado

O resumo aparece no ícone, na notificação e na aba **Garimpo log** da planilha.

- **"pediu login"**: entre na central daquela loja pelo Chrome (marque "lembrar de mim"). A Shopee costuma deslogar sozinha de tempos em tempos.
- **"repetido na rodada"** ou **"link repetido"**: não é erro. A extensão descartou um produto que já tinha aparecido, pra não duplicar no site.
- **"a página abriu em branco"**: abra a central à mão. Se no teu Chrome ela também não abrir, desligue aquela loja nas opções.
- **"campo de busca não encontrado"** ou **"sem link"**: a loja mudou o layout. Ajuste `lojas.js`.
- **"Nenhum produto passou nos filtros"**: afrouxe os filtros ou troque as buscas nas opções.

A extensão não faz login, não resolve captcha e não tenta passar por bloqueio. Se a loja barrar, a rodada pula essa loja e avisa.

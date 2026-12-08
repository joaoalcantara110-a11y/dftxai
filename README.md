# Meet the Leader Luanda 2026 · CODE V Leadership School

Landing page estática + função serverless na Vercel (`/api/inscricao`) que grava as inscrições
no Google Sheets através de um Google Apps Script.

## Estrutura
- `index.html`, `styles.css`, `app.js`: página (design original preservado)
- `api/inscricao.js`: valida, protege contra spam e grava via Apps Script; só confirma após gravação
- `google-apps-script/Code.gs`: receptor na conta Google (deduplicação, anti-injecção de fórmulas, LockService)
- `assets/codev-logo.webp`: logótipo oficial CODE V (extraído do cartaz oficial, sem IA)
- Basenji: ficheiro oficial ainda não fornecido; os títulos usam Montserrat (a fonte original da página). Para activar, colocar `fonts/basenji.woff2` e acrescentar `url(fonts/basenji.woff2)` ao `@font-face` em `styles.css`.

## Variáveis de ambiente (Vercel, Production)
- `SHEETS_WEBHOOK_URL`: URL `/exec` da implementação "Aplicação Web" do Apps Script
- `SHEETS_WEBHOOK_SECRET`: segredo partilhado (igual à propriedade do script `SHEETS_WEBHOOK_SECRET`)

## Configurar o Apps Script
1. Abrir a planilha, depois Extensões > Apps Script, e colar `google-apps-script/Code.gs`.
2. Definições do projecto > Propriedades do script: `SHEETS_WEBHOOK_SECRET` = segredo.
3. Executar a função `setup` uma vez e autorizar.
4. Implementar > Nova implementação > Aplicação Web. Executar como: **Eu**. Acesso: **Qualquer pessoa**.
   A planilha continua privada: só o script escreve, e só com o segredo.
5. Copiar o URL `/exec` para `SHEETS_WEBHOOK_URL` na Vercel e voltar a publicar.

## Diagnóstico
- `GET /api/inscricao` → `{configured:true|false}`
- `GET /api/inscricao?ping=1` → testa a ligação ao Apps Script (sem dados pessoais)

## Testes locais
`NODE_PATH=$(npm root -g) npm test` (Playwright; usa um Apps Script simulado)

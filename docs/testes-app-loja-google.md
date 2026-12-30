# Testar o Sócio Canário na VPS

Execute no checkout do Nacional em uma instalação de testes com banco e credenciais próprios. [Deploy do Nacional](vps-docker.md)

## Atualização e dados de teste

```bash
git pull
sudo docker compose up -d --build api web
sudo docker compose ps
sudo docker compose exec -T api npm run db:seed:test
```

O container da API aplica as migrations antes de iniciar. Cadastre um plano de teste pelo painel quando precisar testar associação. O seed abaixo carrega exemplos somente quando executado.

O comando `db:seed:test` aplica as migrations pendentes e executa o seed completo na mesma chamada. O seed cria:

- Seis jogos de teste, em 3, 6, 9, 12, 15 e 18 dias a partir da primeira execução, às 19h de Patos. Arquibancada R$ 0,10 / 100 lugares e cadeiras R$ 2,00 / 30 lugares. Publicados com venda aberta até uma hora antes do jogo.
- Cinco camisas de teste a R$ 0,10 cada, com dez unidades de cada tamanho (P, M, G e GG). Os preços continuam editáveis em Loja → Produtos.
- Admin V1: estádio **[TESTE APP] Arena Nacional**, dois templates de setor (arquibancada e cadeiras), dois setores, 20 cadeiras numeradas, um template de venda com inteira/meia e seis partidas publicadas, nas mesmas datas dos jogos do app.
- Movimentos de estoque e registro de auditoria. Não cria contas, pagamentos ou ingressos emitidos.

`--enable-shop` habilita a loja interna. Omita essa opção se quiser preservar uma loja fechada ou externa. Ela mantém telefone, endereço, regras de frete e configurações financeiras existentes; revise o endereço de retirada no painel. Em uma loja nova, cria retirada de teste. Nenhuma tarifa de transportadora é inventada.

Repetir o seed não duplica produtos/jogos, repõe estoque, reativa produtos arquivados ou altera datas/preços editados. Para reagendar jogos antigos, edite as partidas no painel; o comando não move partidas com vendas existentes. O cadastro inteiro é transacional e bloqueia execuções simultâneas.

**Em Sicredi de produção, mesmo os valores de teste geram cobranças e pagamentos reais.** Os registros ficam identificados como TESTE. Depois de validar, encerre as vendas desses jogos e arquive os produtos pelo painel; preserve pedidos e histórico.

Os jogos projetados no app e as partidas V1 compartilham disponibilidade. O seed prepara as duas opções de venda e deixa o teste de pagamento e a abertura da portaria a cargo do operador.

Ao terminar, a saída informa `matchesCreated`, `productsCreated` e `v1` (templates, estádio, template de venda e partidas criados). Na primeira execução completa: 6 jogos do app, 5 produtos, 2 templates de setor, 1 estádio, 1 template de venda e 6 partidas V1. Em reexecuções, os contadores podem ser zero porque os registros já existem. Atualize o app/painel depois.

O seed completo é `prisma/seed-app-demo.js`. O antigo `seed-ingresso-v1-demo.js` continua exclusivo de desenvolvimento local e não é o comando para esta VPS.

## Google: configurar uma vez

1. Abra [Google Cloud / Google Auth Platform](https://console.cloud.google.com/auth/overview) e selecione ou crie o projeto do Sócio Canário.
2. Configure a marca e o consentimento: nome do app, e-mail de suporte, contato do desenvolvedor e domínio. Para testes, autorize os e-mails que usarão o login. Antes de liberar para todos, publique a configuração e cumpra as solicitações do Google.
3. Em Clientes, crie um cliente OAuth do tipo **Aplicativo da Web**. O navegador abre o Google; quem recebe e troca o código é a API.
4. Cadastre o URI de redirecionamento com o domínio público real da API do Nacional.

```text
https://api.nacional.example/v1/auth/social/google/callback
```

5. No `.env` da VPS, preencha:

```dotenv
SOCIAL_PUBLIC_API_URL=https://api.nacional.example
GOOGLE_CLIENT_ID=COLE_O_CLIENT_ID
GOOGLE_CLIENT_SECRET=COLE_O_CLIENT_SECRET
```

Não coloque chaves em `EXPO_PUBLIC_*`, no APK ou no Git. Não é a senha da conta Google. Nesta integração por navegador/API, não se cadastra `sociocanario://` como callback no Google: a API retorna ao app após validar a identidade. Detalhes e proteções: [login social](login-social-e-acesso.md) e [documentação oficial Google](https://developers.google.com/identity/openid-connect/openid-connect).

6. Recrie somente a API do Nacional para carregar o `.env` atualizado e confira:

```bash
sudo docker compose up -d --no-deps --force-recreate api
sudo docker compose exec -T api node scripts/google-login-check.mjs
```

O diagnóstico mostra presença/formato dos campos, callback e se a API pública anuncia Google habilitado, sem mostrar as credenciais. `ok: true` não prova que o consentimento/redirect foi autorizado: conclua um login no aparelho.

Erros comuns: `redirect_uri_mismatch` significa URI diferente no Google; `access_denied` pode indicar usuário fora da lista de teste ou cancelamento. E-mail já cadastrado com senha deve entrar com senha/recuperação: a vinculação automática por e-mail não é permitida. Funcionários e administradores usam login com senha.

## App, loja e pontos

No computador, gere o APK atualizado quando quiser:

```powershell
npm run local:app
```

Valide no aparelho: Google → voltar ao app; loja na página inicial → tamanho/quantidade → carrinho → retirada ou entrega → CEP → frete → confirmar → Pix → Meus pedidos. CEP completo consulta automaticamente o backend/ViaCEP, com alternativa de digitação manual. CPF/CNPJ é solicitado com máscara quando necessário para gerar Pix; telefone e CEP têm máscaras e os valores são exibidos em reais.

Consulta de CEP só encontra o endereço; frete depende das faixas configuradas no painel ou de Melhor Envio habilitado. Referência: [ViaCEP](https://viacep.com.br/).

Fan Zone → Missões usa o check-in real, com limite diário e pontuação configurada no admin. Mostra progresso para o prêmio disponível de menor custo, desconta os pontos no resgate e registra o extrato. Não promete pontos por quiz/palpite nem descontos automáticos na loja. Sem prêmios publicados, informa isso e preserva o saldo. O admin precisa cadastrar os prêmios e o estoque que realmente poderá entregar.

[Teste de entrega do webhook Sicredi](testes-sicredi-vps.md)

# Identidade do Nacional de Patos

Este repositório publica o app **Nacional de Patos**. O perfil `nacional` de `packages/shared/brands.json` define a marca e as cores. O tema escuro usa fundo verde profundo e a aba ativa em verde menta. O tema claro usa fundos claros e a aba ativa em verde floresta. O cartão do jogo e a carteirinha usam verde escuro nos dois temas. O dourado aparece nos detalhes da carteirinha, no aro do escudo e no banner do Ninho do Canário. [Referência visual do Naça Digital](https://clubes-paraiba-digital.netlify.app/nacional)

O escudo da referência é idêntico ao arquivo `apps/mobile/assets/nacional-escudo.png`. O ícone de instalação de fundo verde foi preparado a partir do ícone de 512 px do site. O botão do assistente usa uma ilustração do Zezito com a camisa verde e branca e o escudo do clube em `apps/mobile/assets/nacional-canario.png`. Os endereços definitivos da API e do site do Sócio Canário são configurados à parte. [Mascote do Nacional](https://nacionalatleticocl.wixsite.com/nacionaldepatos/mascote) · [Guia de deploy](vps-docker.md)

| Configuração | Valor |
| --- | --- |
| Perfil Expo/Metro | `nacional` |
| Slug Expo | `socio-canario` |
| Android e iOS | `br.com.nacional.sociocanario` |
| Links do app | `sociocanario://` |
| Tenant da API | `nacional-patos` |

O identificador Android recupera o pacote Nacional registrado no guia anterior. O iOS usa o mesmo identificador e precisa ser conferido no Apple Developer antes da primeira publicação. Cada loja usa o cadastro e a assinatura do Nacional.

O perfil `esporte` e seus arquivos existem para prévia visual em desenvolvimento. Reinicie com `npm run dev:mobile:clear` após trocar `EXPO_PUBLIC_CLUB` em `apps/mobile/.env`. Essa variável não troca a API nem o banco. A apresentação do Nacional abre sem a vinheta do Esporte.

O Nacional usa um banco próprio. A migration de adaptação desativa o plano inicial do Esporte e despublica suas três notícias iniciais quando conservam os títulos originais. Ela mantém os registros para preservar referências. Cadastre jogos, catálogo, preços e benefícios do Nacional pelo painel. Use os seeds com dados demonstrativos em um ambiente de teste.

[Android local e Google Play](app-android-local.md) · [iOS e TestFlight](app-ios-eas.md) · [API e VPS](vps-docker.md)

## Assistente Canário

O botão flutuante do Canário abre o chat e os atalhos da torcida. Para habilitar as respostas da IA, configure `OPENAI_API_KEY` no `apps/api/.env` para desenvolvimento ou no `.env` da raiz para a VPS com Docker. A chave fica no servidor.

Visitantes e torcedores podem escrever perguntas livres, inclusive sobre assuntos gerais. O Canário usa o contexto recente e pede uma confirmação curta quando há mais de uma interpretação. A pessoa pode responder com as próprias palavras ou tocar em uma das sugestões do chat.

O assistente consulta jogos publicados, planos ativos e produtos publicados na loja interna. Os botões abrem a Central de Ingressos, um jogo, os planos ou o produto correspondente. Preços, estoque e disponibilidade são conferidos nos fluxos oficiais ao avançar. A compra exige confirmação no app. Com o chat indisponível, os atalhos continuam acessíveis.

# Deploy do Nacional na VPS Ubuntu

Use um checkout do Nacional, por exemplo `/var/www/nacional-patos`. O Compose usa o projeto `nacional-patos` para criar rede e volumes próprios. As portas do host ficam disponíveis somente em loopback.

| Serviço | Porta no host | Porta no container |
| --- | --- | --- |
| PostgreSQL | `55442` | `5432` |
| API Express | `3343` | `3333` |
| Frontend Expo/Nginx | `8180` | `80` |

O app usa `nacionalpatos.com.br` e a API usa `api.nacionalpatos.com.br`. Os registros DNS `A` dos dois domínios apontam para `170.79.179.234`, a VPS que executa o Nginx. Verifique as portas e a rede `172.30.78.0/24` com `ss -ltn` e `docker network ls` antes de subir. Se alterar as portas do host, ajuste os destinos do Nginx. Se trocar a sub-rede, ajuste também o gateway usado por `TRUST_PROXY`.

## Configurar o ambiente

Na raiz, como usuário que opera o checkout, execute `npm run setup` para preparar o `.env` com segredos próprios. Confira `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` e as URLs públicas no `.env` da raiz. O Compose lê esse arquivo. A API executada diretamente por Node lê `apps/api/.env`.

```dotenv
EXPO_PUBLIC_API_URL=https://api.nacionalpatos.com.br/v1
EXPO_PUBLIC_CLUB=nacional
TENANT_SLUG=nacional-patos
CORS_ORIGINS=https://nacionalpatos.com.br
SOCIAL_PUBLIC_API_URL=https://api.nacionalpatos.com.br
SOCIAL_WEB_ORIGIN=https://nacionalpatos.com.br
PAGBANK_PUBLIC_API_ORIGIN=https://api.nacionalpatos.com.br
SICREDI_PIX_WEBHOOK_URL=https://api.nacionalpatos.com.br/v1/payments/webhooks/sicredi
PASSWORD_RESET_PUBLIC_URL=https://nacionalpatos.com.br/reset-password
INVITATION_PUBLIC_URL=https://nacionalpatos.com.br/app
PRIVACY_CONTACT_EMAIL=privacidade@nacional.example
```

Configure o contato de privacidade do responsável pelo app. Comece com `PAYMENT_MODE=disabled`. Os provedores de login, SMTP e pagamentos usam as credenciais do Nacional. Se ativar o Sicredi, monte os certificados de cliente em `/etc/nacional-patos/certificados` com leitura pelo UID da API. O certificado público HTTPS é gerenciado pelo Nginx da VPS. Veja [login social](login-social-e-acesso.md), [Sicredi](sicredi-pix.md) e [PagBank](pagbank-pix.md).

Use um banco vazio para a primeira instalação. O container da API executa as migrations no início. O bootstrap cria o responsável e o clube. Cadastre no painel preços, planos, partidas, notícias e produtos aprovados pelo Nacional.

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose exec -T api npm run db:bootstrap
curl -fsS http://127.0.0.1:3343/ready
curl -fsSI http://127.0.0.1:8180/
```

Se a API demorar a ficar disponível, confira `docker compose logs --tail=100 api`. A primeira compilação inclui libvips e sharp para rodar em VPS x86-64 sem as extensões mais recentes de CPU. Os containers devem usar armazenamento persistente. Reconfira os backups do PostgreSQL antes de atualizações.

## Publicar os dois hosts com Nginx e HTTPS

Use o Nginx que já atende a VPS. Confira em `sudo nginx -T` se `nacionalpatos.com.br` ou `api.nacionalpatos.com.br` já têm um bloco ativo. Se já tiverem, adapte os blocos existentes usando `deploy/nginx/nacional.conf` como referência. Em uma instalação nova, copie o arquivo para `/etc/nginx/sites-available/nacional-patos.conf` e ative-o em `sites-enabled`.

Para instalar o arquivo em uma configuração nova, execute na raiz do checkout na VPS:

```bash
sudo install -m 0644 deploy/nginx/nacional.conf /etc/nginx/sites-available/nacional-patos.conf
sudo ln -s /etc/nginx/sites-available/nacional-patos.conf /etc/nginx/sites-enabled/nacional-patos.conf
```

Valide e recarregue o Nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Emita o certificado no host, com o Certbot e o plugin Nginx, depois de confirmar que os dois domínios resolvem para a VPS e que a porta 80 está acessível. O Nginx do host termina o HTTPS e encaminha as requisições para o Compose.

```bash
sudo certbot --nginx --redirect --cert-name nacional-patos-app -d nacionalpatos.com.br -d api.nacionalpatos.com.br
sudo certbot renew --cert-name nacional-patos-app --dry-run
```

Confira a API pública em `GET /health` e `GET /ready`, e o frontend em `/app`, `/acesso/` e `/admin`. Use `curl -fsS https://api.nacionalpatos.com.br/ready` e abra `https://nacionalpatos.com.br/acesso/`. O frontend reescreve as rotas da aplicação estática.

### Instalar o arquivo HTTPS quando o certificado já existe

Use [`deploy/nginx/nacional-https.conf`](../deploy/nginx/nacional-https.conf) para instalar os blocos HTTPS completos. O arquivo redireciona HTTP para HTTPS e encaminha o site e a API para as portas `8180` e `3343`, respectivamente. Confira em `sudo certbot certificates` o certificado que cobre os dois domínios. Se o nome for diferente de `nacional-patos-app`, ajuste `ssl_certificate` e `ssl_certificate_key` nos dois blocos com os caminhos informados pelo Certbot.

Instale o arquivo em `sites-available` e confira com `sudo nginx -T` onde os domínios já estão cadastrados. Se o Certbot tiver criado os blocos do Nacional em `sites-enabled/default`, faça uma cópia desse arquivo fora de `sites-enabled` e retire apenas os blocos exclusivos desses dois domínios do `default`. Se o bootstrap já estiver ativo em `sites-enabled/nacional-patos.conf`, a instalação abaixo substitui o conteúdo dele. Deve haver apenas uma configuração ativa por domínio e porta.

```bash
sudo install -m 0644 deploy/nginx/nacional-https.conf /etc/nginx/sites-available/nacional-patos.conf
sudo nano /etc/nginx/sites-available/nacional-patos.conf
sudo ln -s /etc/nginx/sites-available/nacional-patos.conf /etc/nginx/sites-enabled/nacional-patos.conf
sudo nginx -t
```

Execute `ln -s` apenas se o link ainda estiver ausente. Resolva qualquer aviso `conflicting server name` para esses domínios antes de recarregar. Depois rode `sudo systemctl reload nginx`, teste `/ready` e `/acesso/` por HTTPS e valide a renovação com `sudo certbot renew --cert-name NOME_DO_CERTIFICADO --dry-run`.

## Atualizar

Após atualizar o checkout do Nacional, execute `docker compose up -d --build --wait api web` e confira `docker compose ps`, `/ready` e o painel. Reconstrua o frontend quando mudar `EXPO_PUBLIC_API_URL`, pois a URL entra no bundle. O APK e o IPA exigem seus próprios builds para incorporar a nova URL. [Android](app-android-local.md) · [iOS](app-ios-eas.md)

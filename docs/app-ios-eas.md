# iOS e TestFlight do Sócio Canário

O perfil `production` usa o bundle ID `br.com.nacional.sociocanario`, o slug Expo `socio-canario` e o alvo Xcode `SocioCanario`. Execute os comandos em `apps/mobile`. [Expo Build em monorepo](https://docs.expo.dev/build-reference/build-with-monorepos/)

## Configurar o app na primeira vez

1. Confirme o bundle ID na conta Apple Developer do Nacional. Crie ou abra o app correspondente no App Store Connect e anote o **Apple ID** numérico. Para login Apple, habilite **Sign in with Apple** e siga o [guia de login social](login-social-e-acesso.md).
2. Em `apps/mobile`, execute `npx eas-cli@latest login` e `npx eas-cli@latest init` com a conta Expo responsável pelo Nacional. Se o CLI pedir configuração manual, salve o ID do projeto Nacional em `expo.extra.eas.projectId` no `app.json`. Se o projeto pertencer a uma organização Expo, confira também `expo.owner`.
3. No projeto EAS do Nacional, crie `EXPO_PUBLIC_API_URL` no ambiente `production`, com visibilidade **Plain text**, apontando para o HTTPS real da API com sufixo `/v1`. Essa URL é pública e entra no bundle. [Variáveis de ambiente do Expo](https://docs.expo.dev/eas/environment-variables/)
4. Coloque o Apple ID numérico em `submit.production.ios.ascAppId` no `eas.json` para usar o script de publicação. Informe os dados do app e as URLs de privacidade e exclusão no cadastro da loja usando o domínio da API do Nacional, nas rotas `/v1/privacy` e `/v1/privacy#exclusao`.

## Gerar o IPA e enviar

```powershell
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --profile production --id ID_DO_BUILD_DO_NACIONAL
```

O envio coloca o build no TestFlight após o processamento. Confira login, ingressos e links em um iPhone antes de selecionar o build para a revisão da App Store. [Envio iOS pelo Expo](https://docs.expo.dev/submit/ios/)

O script `scripts/publicar-ios.ps1` automatiza build e envio quando executado da raiz. Com `-BuildId`, envia um build existente. Use a assinatura, o cadastro da loja e o projeto EAS do Nacional para todos os envios.

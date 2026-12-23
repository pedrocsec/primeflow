# PRIMEFLOW — conclusão da integração WhatsApp

## Estado implantado

- Migration `primeflow_whatsapp_runtime_alignment` aplicada no projeto Supabase.
- Tabelas WhatsApp existentes preservadas; `whatsapp_integrations` criada com RLS e sem acesso direto de `anon`/ `authenticated`.
- Edge Functions publicadas:
  - `whatsapp-connect` — JWT validado no código; cada usuário conecta o próprio número.
  - `whatsapp-send` — JWT obrigatório no gateway e validação adicional do usuário.
  - `whatsapp-webhook` — endpoint público protegido por assinatura HMAC da Meta.
- Interface do CRM atualizada com conexão por usuário. O token Meta não é salvo no navegador.
- Graph API fixada em `v26.0` (pode ser substituída por `META_GRAPH_API_VERSION`).

## Segredos obrigatórios

No Supabase Dashboard, abra **Edge Functions → Secrets** e configure:

| Nome | Valor |
|---|---|
| `WA_CREDENTIALS_ENCRYPTION_KEY` | Base64 de exatamente 32 bytes. Gere uma chave nova e guarde-a em gerenciador seguro. |
| `META_APP_SECRET` | App Secret do aplicativo Meta que terá o produto WhatsApp configurado. |
| `META_WEBHOOK_VERIFY_TOKEN` | Segredo aleatório criado por você; use o mesmo na configuração do webhook da Meta. |

O backend já recebe `SUPABASE_URL` e as chaves Supabase do ambiente de Edge Functions. Não coloque `service_role`, App Secret ou token Meta no HTML, GitHub, Vercel ou nesta documentação.

Opcionais:
- `ALLOWED_ORIGIN` = `https://primeflow-phi.vercel.app`
- `META_GRAPH_API_VERSION` = `v26.0`
- `WA_DAILY_CAP` = `100` (limite geral por usuário; padrão 100)

## Configuração do webhook na Meta

- Callback URL: `https://tsvrfgbueefwgdhhnbwi.supabase.co/functions/v1/whatsapp-webhook`
- Verify token: o mesmo valor de `META_WEBHOOK_VERIFY_TOKEN`
- Assinar o campo `messages`.
- O fluxo de conexão tenta inscrever o app no WABA via `/{WABA_ID}/subscribed_apps`. O token precisa ter permissões `whatsapp_business_management` e `whatsapp_business_messaging`.

## Conexão de cada usuário

1. O usuário entra na própria conta PRIMEFLOW.
2. Na Central WhatsApp, informa o token Meta, Phone Number ID e WABA ID do próprio negócio.
3. O backend valida que o número pertence ao WABA, inscreve o app nos webhooks e armazena o token cifrado com AES-GCM.
4. Uma conta não pode tomar posse de um número já vinculado a outro usuário. Cada usuário mantém uma integração conectada por vez.

Use um token de sistema com validade adequada para produção; tokens temporários podem expirar. Nunca envie tokens ou segredos pelo chat.

## Limitações que permanecem

- O envio automático pela tela atual é de texto e só é permitido dentro da janela de atendimento de 24 horas iniciada por mensagem do contato.
- O backend confere a aprovação do template diretamente na Meta, mas a tela ainda não envia templates com variáveis/componentes. Fora da janela, o envio de texto é bloqueado.
- Uma mensagem que fique em `queued` após interrupção inesperada não é reenviada automaticamente: isso evita duplicidade quando a Meta pode ter aceitado a primeira chamada sem a resposta chegar ao CRM.
- Ainda é necessário configurar os três segredos, o webhook no painel Meta e conectar um número real. Sem esses passos, o envio fica bloqueado.
- A publicação do frontend na Vercel precisa ser confirmada no painel de Deployments; o acesso de leitura à conta Vercel não retornou o projeto nesta sessão.

## Testes antes de liberar

- Verificar conexão com um número de teste e o WABA correspondente.
- Confirmar que a integração aparece apenas para o usuário dono.
- Testar um contato com consentimento explícito e uma mensagem recebida recente.
- Confirmar que o webhook registra a resposta e atualiza estados sent/delivered/read.
- Testar opt-out e confirmar que a supressão bloqueia novo envio.
- Testar com uma segunda conta e confirmar isolamento entre usuários.
- Não usar contatos sem consentimento e não fazer disparos em massa.

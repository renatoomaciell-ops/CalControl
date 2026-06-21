# CalControl — Backend de assinatura (Cakto + Supabase)

Esse backend faz duas coisas:

1. Recebe webhooks da Cakto sempre que algo muda numa assinatura (criada, renovada, cancelada, pagamento recusado, reembolso, chargeback) e atualiza o status do cliente no banco.
2. Expõe um endpoint que o app consulta para saber se deve liberar ou bloquear o acesso.

## 1. Criar o banco no Supabase

1. Crie um projeto em https://supabase.com (gratuito pra começar)
2. Vá em **SQL Editor** e rode o conteúdo do arquivo `supabase_schema.sql`
3. Vá em **Project Settings > API** e copie:
   - `Project URL` → vai virar `SUPABASE_URL`
   - `service_role` key (não é a `anon` key!) → vai virar `SUPABASE_SERVICE_KEY`

⚠️ A `service_role` key tem acesso total ao banco. Ela só pode existir no backend, nunca no app/front-end.

## 2. Configurar as variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

```
SUPABASE_URL=...
SUPABASE_SERVICE_KEY=...
CAKTO_WEBHOOK_SECRET=...   (você define esse valor ao criar o webhook na Cakto, no passo 4)
PORT=3000
```

## 3. Rodar localmente (teste)

```bash
npm install
npm start
```

O servidor sobe em `http://localhost:3000`. Pra testar webhooks localmente, use algo como [ngrok](https://ngrok.com) pra expor sua porta local com uma URL pública temporária.

## 4. Hospedar de verdade

Suba esse backend em qualquer serviço que rode Node.js:

- **Railway** (railway.app) — mais simples, free tier ok pra começar
- **Render** (render.com)
- **Vercel** (com adaptação para serverless, opcional)

Em qualquer um deles: conecte o repositório, configure as variáveis de ambiente (as mesmas do `.env`) no painel do serviço, e ele te dá uma URL pública tipo `https://calcontrol-backend.up.railway.app`.

## 5. Configurar o webhook na Cakto

1. Entre no painel da Cakto → menu **Apps** → **Webhooks** → **Adicionar**
2. URL do webhook: `https://SEU-BACKEND/webhook/cakto`
3. Em **Eventos**, marque:
   - `subscription_created` (Assinatura criada)
   - `subscription_renewed` (Assinatura renovada)
   - `subscription_canceled` (Assinatura cancelada)
   - `subscription_renewal_refused` (Renovação recusada)
   - `purchase_approved` (Compra aprovada)
   - `refund` (Reembolso)
   - `chargeback`
4. Em **secret**, defina um valor único (uma senha forte qualquer) e coloque o mesmo valor na variável `CAKTO_WEBHOOK_SECRET` do seu backend

## 6. Como o app vai usar isso

No app (`calcontrol.html`), ao fazer onboarding o cliente informa o e-mail (o mesmo usado na compra na Cakto). Toda vez que o app abre, ele chama:

```
GET https://SEU-BACKEND/api/assinatura/{email}
```

Resposta:
```json
{ "ok": true, "status": "ativo" }
```

- `status: "ativo"` → libera o app normalmente
- `status: "inativo"` ou `"sem_assinatura"` → mostra a tela de "assinatura vencida / renovar"

## Eventos da Cakto usados aqui

| Evento | Efeito |
|---|---|
| `subscription_created` | status = ativo |
| `subscription_renewed` | status = ativo |
| `purchase_approved` | status = ativo |
| `subscription_canceled` | status = inativo |
| `subscription_renewal_refused` | status = inativo |
| `purchase_refused` | status = inativo |
| `refund` | status = inativo |
| `chargeback` | status = inativo |

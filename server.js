/**
 * CalControl — backend de assinatura (integração Cakto)
 * --------------------------------------------------
 * Recebe webhooks da Cakto, mantém o status de assinatura de cada
 * cliente no Supabase, e expõe um endpoint para o app consultar
 * se o acesso ainda está liberado.
 *
 * Nunca coloque CAKTO_CLIENT_SECRET ou SUPABASE_SERVICE_KEY no
 * front-end. Eles só existem aqui, como variáveis de ambiente.
 */

const express = require('express');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------
// Configuração (vem de variáveis de ambiente, nunca hardcoded)
// ---------------------------------------------------------------
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const CAKTO_WEBHOOK_SECRET = process.env.CAKTO_WEBHOOK_SECRET; // o "secret" que vem no corpo do webhook da Cakto

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.warn('[aviso] SUPABASE_URL / SUPABASE_SERVICE_KEY não configurados. Configure o .env antes de usar em produção.');
}

const supabase = SUPABASE_URL && SUPABASE_SERVICE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
  : null;

// ---------------------------------------------------------------
// Mapeia eventos da Cakto -> status interno da assinatura
// Eventos reais da Cakto: subscription_created, subscription_renewed,
// subscription_canceled, subscription_renewal_refused, purchase_approved,
// purchase_refused, refund, chargeback
// ---------------------------------------------------------------
const EVENTOS_QUE_ATIVAM = new Set(['subscription_created', 'subscription_renewed', 'purchase_approved']);
const EVENTOS_QUE_DESATIVAM = new Set(['subscription_canceled', 'subscription_renewal_refused', 'refund', 'chargeback', 'purchase_refused']);

// ---------------------------------------------------------------
// POST /webhook/cakto — recebe os eventos da Cakto
// ---------------------------------------------------------------
app.post('/webhook/cakto', async (req, res) => {
  try {
    const body = req.body;

    // 1) valida o secret do webhook (configurado no painel da Cakto e aqui no .env)
    if (CAKTO_WEBHOOK_SECRET && body.secret !== CAKTO_WEBHOOK_SECRET) {
      console.warn('[webhook] secret inválido recebido, ignorando.');
      return res.status(401).json({ ok: false, error: 'secret inválido' });
    }

    const evento = body.event;
    const dados = body.data || {};
    const email = dados?.customer?.email;
    const refId = dados?.refId || dados?.id;

    if (!email) {
      console.warn('[webhook] evento sem email de cliente, ignorando.', evento);
      return res.status(200).json({ ok: true, ignorado: true });
    }

    let novoStatus = null;
    if (EVENTOS_QUE_ATIVAM.has(evento)) novoStatus = 'ativo';
    if (EVENTOS_QUE_DESATIVAM.has(evento)) novoStatus = 'inativo';

    if (!novoStatus) {
      console.log(`[webhook] evento "${evento}" recebido, sem ação de status definida.`);
      return res.status(200).json({ ok: true, ignorado: true });
    }

    if (!supabase) {
      console.error('[webhook] Supabase não configurado, não foi possível salvar.');
      return res.status(500).json({ ok: false, error: 'banco não configurado' });
    }

    const { error } = await supabase
      .from('assinaturas')
      .upsert({
        email,
        status: novoStatus,
        ultimo_evento: evento,
        ultimo_ref_id: refId,
        atualizado_em: new Date().toISOString(),
      }, { onConflict: 'email' });

    if (error) {
      console.error('[webhook] erro ao salvar no Supabase:', error);
      return res.status(500).json({ ok: false, error: error.message });
    }

    console.log(`[webhook] ${email} -> ${novoStatus} (evento: ${evento})`);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[webhook] erro inesperado:', err);
    return res.status(500).json({ ok: false, error: 'erro interno' });
  }
});

// ---------------------------------------------------------------
// GET /api/assinatura/:email — o app chama isso pra saber se libera o acesso
// ---------------------------------------------------------------
app.get('/api/assinatura/:email', async (req, res) => {
  try {
    if (!supabase) {
      return res.status(500).json({ ok: false, error: 'banco não configurado' });
    }

    const email = decodeURIComponent(req.params.email).toLowerCase().trim();

    const { data, error } = await supabase
      .from('assinaturas')
      .select('status, atualizado_em')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      console.error('[status] erro ao consultar Supabase:', error);
      return res.status(500).json({ ok: false, error: error.message });
    }

    if (!data) {
      // sem registro = nunca assinou
      return res.status(200).json({ ok: true, status: 'sem_assinatura' });
    }

    return res.status(200).json({ ok: true, status: data.status, atualizado_em: data.atualizado_em });
  } catch (err) {
    console.error('[status] erro inesperado:', err);
    return res.status(500).json({ ok: false, error: 'erro interno' });
  }
});

// ---------------------------------------------------------------
// Healthcheck simples
// ---------------------------------------------------------------
app.get('/', (req, res) => {
  res.send('CalControl backend está no ar.');
});

app.listen(PORT, () => {
  console.log(`CalControl backend rodando na porta ${PORT}`);
});

'use strict';
/**
 * POST /api/inscricao — regista uma inscrição no Google Sheets (via Google Apps Script).
 *
 * Variáveis de ambiente (Vercel):
 *   SHEETS_WEBHOOK_URL     URL /exec da implementação "Aplicação Web" do Apps Script
 *   SHEETS_WEBHOOK_SECRET  segredo partilhado com o Apps Script (propriedade do script)
 *
 * Só responde ok:true depois de o Apps Script confirmar que a linha foi gravada
 * (ou que já existia uma inscrição com o mesmo e-mail/telefone).
 * Nenhum dado pessoal é escrito nos logs.
 */

const MAX_BODY = 4096;
const WEBHOOK_TIMEOUT_MS = 20000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;
const hits = new Map(); // limite por IP (por instância; complementa a deduplicação no Sheets)

function log(event, extra) {
  // Apenas metadados técnicos — nunca nome, telefone ou e-mail.
  console.log(JSON.stringify(Object.assign({ evt: event, at: new Date().toISOString() }, extra || {})));
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '');
  return (xf.split(',')[0] || req.socket?.remoteAddress || 'unknown').trim();
}

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > RATE_MAX;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // pedidos sem Origin (ex.: alguns navegadores em same-origin) são aceites
  try {
    const o = new URL(origin).host.toLowerCase();
    const h = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    return o === h;
  } catch (_) {
    return false;
  }
}

/* ---------- Validação e normalização ---------- */

const clean = (v, max) =>
  String(v == null ? '' : v)
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

function normName(v) {
  const n = clean(v, 120);
  if (n.length < 3 || !/\s/.test(n)) return { err: 'Indica o teu nome completo (nome e apelido).' };
  if (!/^[\p{L}\p{M}' .\-]+$/u.test(n)) return { err: 'O nome contém caracteres inválidos.' };
  return { val: n };
}

/** Preserva o indicativo internacional. Números angolanos sem indicativo recebem +244. */
function normPhone(v) {
  let x = clean(v, 30).replace(/[\s().\-\/]/g, '');
  if (x.startsWith('00')) x = '+' + x.slice(2);
  if (!x.startsWith('+')) {
    if (/^9\d{8}$/.test(x)) x = '+244' + x; // móvel angolano: 9XX XXX XXX
    else if (/^244\d{9}$/.test(x)) x = '+' + x;
    else return { err: 'Indica o número com o indicativo do país, por exemplo +244 925 605 681.' };
  }
  const digits = x.slice(1);
  if (!/^[1-9]\d{7,14}$/.test(digits)) return { err: 'Indica um número de telefone válido, por exemplo +244 925 605 681.' };
  if (digits.startsWith('244') && !/^2449\d{8}$|^2442\d{8}$/.test(digits))
    return { err: 'Os números de Angola têm 9 dígitos após o +244.' };
  const pretty = digits.startsWith('244')
    ? '+244 ' + digits.slice(3, 6) + ' ' + digits.slice(6, 9) + ' ' + digits.slice(9)
    : '+' + digits;
  return { val: pretty };
}

function normEmail(v) {
  const e = clean(v, 254).toLowerCase();
  if (!/^[^\s@"<>()\[\],;:]+@[^\s@"<>()\[\],;:]+\.[a-z]{2,}$/i.test(e)) return { err: 'Indica um e-mail válido.' };
  return { val: e };
}

/* ---------- Webhook (Google Apps Script) ---------- */

async function callSheets(payload) {
  const url = process.env.SHEETS_WEBHOOK_URL;
  const secret = process.env.SHEETS_WEBHOOK_SECRET;
  if (!url || !secret) return { ok: false, code: 'not_configured' };

  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), WEBHOOK_TIMEOUT_MS);
  const started = Date.now();
  try {
    // O Apps Script responde 302 para script.googleusercontent.com; o fetch segue o
    // redireccionamento com GET, que é o comportamento esperado pelo Google.
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ secret }, payload)),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch (_) { /* resposta não-JSON */ }
    const ms = Date.now() - started;
    if (!j) {
      // HTML = normalmente implementação sem acesso "Qualquer pessoa" ou URL errado.
      return { ok: false, code: /<html|<!doctype/i.test(text) ? 'webhook_html' : 'webhook_bad_json', http: r.status, ms };
    }
    return Object.assign({ http: r.status, ms }, j);
  } catch (e) {
    return { ok: false, code: e && e.name === 'AbortError' ? 'webhook_timeout' : 'webhook_network', ms: Date.now() - started };
  } finally {
    clearTimeout(to);
  }
}

const GENERIC_FAIL = 'Não foi possível gravar a tua inscrição neste momento. Tenta novamente dentro de instantes.';

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET') {
    // Diagnóstico sem dados pessoais nem segredos.
    const configured = Boolean(process.env.SHEETS_WEBHOOK_URL && process.env.SHEETS_WEBHOOK_SECRET);
    if (req.query && req.query.ping === '1' && configured) {
      if (rateLimited(clientIp(req))) return send(res, 429, { ok: false });
      const r = await callSheets({ action: 'ping' });
      log('ping', { ok: r.ok === true, code: r.code || r.error || null, http: r.http || null, ms: r.ms });
      return send(res, r.ok === true ? 200 : 502, { ok: r.ok === true, configured, sheet: r.ok ? r.sheet : undefined, code: r.ok ? undefined : (r.code || r.error) });
    }
    return send(res, 200, { ok: true, configured });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { ok: false, message: 'Método não permitido.' });
  }

  if (!sameOrigin(req)) {
    log('reject', { reason: 'origin' });
    return send(res, 403, { ok: false, message: 'Pedido não autorizado.' });
  }

  const ip = clientIp(req);
  if (rateLimited(ip)) {
    log('reject', { reason: 'rate_limit' });
    return send(res, 429, { ok: false, message: 'Demasiadas tentativas. Aguarda alguns minutos e tenta novamente.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    if (body.length > MAX_BODY) return send(res, 413, { ok: false, message: 'Pedido demasiado grande.' });
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }
  if (!body || typeof body !== 'object' || JSON.stringify(body).length > MAX_BODY) {
    return send(res, 400, { ok: false, message: 'Pedido inválido.' });
  }

  // Anti-spam: campo isco preenchido => bot. Não grava nada.
  if (clean(body.website, 200) !== '') {
    log('reject', { reason: 'honeypot' });
    return send(res, 200, { ok: true, duplicate: false });
  }
  // Anti-spam: envio mais rápido do que um humano consegue preencher.
  const t = Number(body.t);
  if (Number.isFinite(t) && t > 0 && Date.now() - t < 1500) {
    log('reject', { reason: 'too_fast' });
    return send(res, 429, { ok: false, message: 'Aguarda um momento e tenta novamente.' });
  }

  const nome = normName(body.nome);
  const tel = normPhone(body.telefone);
  const email = normEmail(body.email);
  const consent = body.consentimento === true || body.consentimento === 'on' || body.consentimento === 'sim';
  const errors = {};
  if (nome.err) errors.nome = nome.err;
  if (tel.err) errors.telefone = tel.err;
  if (email.err) errors.email = email.err;
  if (!consent) errors.consentimento = 'É necessário o teu consentimento para concluir a inscrição.';
  if (Object.keys(errors).length) {
    log('reject', { reason: 'validation', fields: Object.keys(errors) });
    return send(res, 422, { ok: false, message: 'Revê os campos assinalados.', errors });
  }

  const r = await callSheets({
    action: 'register',
    data: { nome: nome.val, telefone: tel.val, email: email.val, consentimento: 'Sim' },
  });

  if (r.ok === true && (r.saved === true || r.duplicate === true)) {
    log('registered', { duplicate: r.duplicate === true, row: r.row || null, ms: r.ms });
    return send(res, 200, { ok: true, duplicate: r.duplicate === true, primeiroNome: nome.val.split(' ')[0] });
  }

  log('sheets_error', { code: r.code || r.error || 'unknown', http: r.http || null, ms: r.ms || null });
  const status = r.code === 'not_configured' ? 503 : r.code === 'webhook_timeout' ? 504 : 502;
  return send(res, status, { ok: false, message: GENERIC_FAIL });
};

// Exportado para testes locais.
module.exports._internals = { normName, normPhone, normEmail };

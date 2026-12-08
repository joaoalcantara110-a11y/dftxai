'use strict';
// Teste local de ponta a ponta: servidor estático + /api/inscricao + Apps Script simulado (com 302 como o Google).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const ROOT = path.join(__dirname, '..');
const SECRET = 'test-secret-123';
let mode = 'ok'; const rows = [];

const mock = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/exec') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const j = JSON.parse(b); let out;
      if (j.secret !== SECRET) out = { ok: false, error: 'unauthorized' };
      else if (mode === 'fail') out = { ok: false, error: 'exception' };
      else if (mode === 'html') { res.writeHead(302, { Location: '/login' }); return res.end(); }
      else if (j.action === 'register') {
        const d = j.data, dup = rows.some((r) => r[3] === d.email || r[2].replace(/\D/g, '') === d.telefone.replace(/\D/g, ''));
        if (dup) out = { ok: true, duplicate: true, saved: false };
        else { rows.push([new Date().toISOString(), d.nome, "'" + d.telefone, d.email, 'Sim']); out = { ok: true, saved: true, duplicate: false, row: rows.length + 1 }; }
      } else if (j.action === 'ping') out = { ok: true, sheet: 'Inscrições' };
      mock.last = out;
      res.writeHead(302, { Location: '/echo' }); res.end();
    });
  } else if (req.method === 'GET' && req.url === '/echo') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(mock.last)); }
  else if (req.url === '/login') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!DOCTYPE html><html>Sign in</html>'); }
  else { res.writeHead(404); res.end(); }
});

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const handler = require('../api/inscricao.js');
const site = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/inscricao') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      req.query = Object.fromEntries(u.searchParams); try { req.body = b ? JSON.parse(b) : undefined; } catch (_) { req.body = b; }
      handler(req, res);
    }); return;
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

const assert = (c, m) => { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); };
const SHOTS = process.env.SHOTS || '';

(async () => {
  await new Promise((r) => mock.listen(4011, r)); await new Promise((r) => site.listen(4010, r));
  process.env.SHEETS_WEBHOOK_URL = 'http://127.0.0.1:4011/exec'; process.env.SHEETS_WEBHOOK_SECRET = SECRET;
  const browser = await chromium.launch();
  const BASE = 'http://127.0.0.1:4010/';

  async function fill(page, nome, tel, email, consent = true) {
    await page.goto(BASE); await page.waitForTimeout(1700);
    await page.fill('#nome', nome); await page.click('#telefone'); await page.fill('#telefone', tel); await page.fill('#email', email);
    if (consent) await page.check('[name=consentimento]');
  }
  async function newPage(opts) {
    const ctx = await browser.newContext(opts || {}); const page = await ctx.newPage();
    page.wa = null; page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await ctx.route('https://wa.me/**', (r) => { page.wa = r.request().url(); r.fulfill({ status: 200, body: 'wa' }); });
    return page;
  }

  console.log('1. Inscrição válida → grava → WhatsApp');
  let p = await newPage();
  await fill(p, 'Teste Automático', '925 605 600', 'teste.e2e@example.com');
  await p.click('form button[type=submit]');
  await p.waitForSelector('.success'); assert(rows.length === 1, 'linha adicionada à folha');
  assert(rows[0][2] === "'+244 925 605 600", 'telefone guardado com +244: ' + rows[0][2]);
  assert(await p.locator('#wa-go').isVisible(), 'botão alternativo do WhatsApp visível');
  await p.waitForURL(/wa\.me/, { timeout: 5000 });
  const wa = decodeURIComponent(p.wa.split('text=')[1]);
  assert(p.wa.startsWith('https://wa.me/244925605681?text='), 'redireccionado para wa.me/244925605681 na mesma janela');
  assert(wa === 'Olá! O meu nome é Teste. Acabei de realizar a minha inscrição no Meet the Leader Luanda, no dia 19 de dezembro. Gostaria de receber mais informações sobre o evento.', 'mensagem personalizada: ' + wa);

  console.log('2. Inscrição duplicada (mesmo e-mail) → não grava de novo');
  p = await newPage();
  await fill(p, 'Teste Automático', '+244 925 605 601', 'TESTE.e2e@example.com');
  await p.click('form button[type=submit]'); await p.waitForSelector('.success');
  assert(rows.length === 1, 'nenhuma linha nova');
  assert((await p.textContent('.success h3')).includes('Já estás inscrito'), 'mensagem de duplicado');

  console.log('3. Falha do Google Sheets → erro, sem redireccionamento, permite repetir');
  mode = 'fail'; p = await newPage();
  await fill(p, 'Maria Silva', '+244 923 000 111', 'maria.e2e@example.com');
  await p.click('form button[type=submit]'); await p.waitForSelector('.status.bad');
  await p.waitForTimeout(2000);
  assert(p.wa === null && !p.url().includes('wa.me'), 'não abriu o WhatsApp');
  assert(await p.inputValue('#nome') === 'Maria Silva', 'dados mantidos no formulário');
  assert(await p.isEnabled('form button[type=submit]'), 'botão reactivado para nova tentativa');
  mode = 'ok'; await p.click('form button[type=submit]'); await p.waitForSelector('.success');
  assert(rows.length === 2, 'nova tentativa grava com sucesso');

  console.log('4. Implementação sem acesso público (HTML) → erro');
  mode = 'html'; p = await newPage();
  await fill(p, 'João Pedro', '+351 912 345 678', 'joao.e2e@example.com');
  await p.click('form button[type=submit]'); await p.waitForSelector('.status.bad'); assert(rows.length === 2, 'nada gravado'); mode = 'ok';

  console.log('5. Validação');
  p = await newPage(); await fill(p, 'Ana', '123', 'x@', false);
  await p.click('form button[type=submit]');
  assert(await p.locator('[aria-invalid=true]').count() === 3, 'três campos inválidos');
  assert((await p.textContent('#err-consent')).length > 0, 'consentimento obrigatório');

  console.log('6. API: injecção de fórmulas, honeypot, origem');
  const post = (body, h = {}) => fetch(BASE + 'api/inscricao', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) }).then(async (r) => ({ s: r.status, j: await r.json() }));
  let r = await post({ nome: '=HYPERLINK("x") Mau', telefone: '+244925605602', email: 'f@example.com', consentimento: 'on' });
  assert(r.s === 422, 'nome com fórmula rejeitado (422)');
  r = await post({ nome: 'Bot Bot', telefone: '+244925605603', email: 'bot@example.com', consentimento: 'on', website: 'http://spam' });
  assert(r.j.ok === true && rows.length === 2, 'honeypot: nada gravado');
  r = await post({ nome: 'Ext Site', telefone: '+244925605604', email: 'ext@example.com', consentimento: 'on' }, { Origin: 'https://evil.example' });
  assert(r.s === 403, 'origem externa bloqueada');
  r = await post({ nome: 'Sem Consent', telefone: '+244925605605', email: 'sc@example.com' });
  assert(r.s === 422, 'sem consentimento rejeitado');

  console.log('7. Responsividade (sem overflow horizontal)');
  const views = { 'iPhone 13': devices['iPhone 13'], 'iPhone SE': devices['iPhone SE'], 'Pixel 7': devices['Pixel 7'], 'iPad Mini': devices['iPad Mini'], 'Laptop 1366': { viewport: { width: 1366, height: 768 } }, 'Desktop 1920': { viewport: { width: 1920, height: 1080 } } };
  for (const [n, o] of Object.entries(views)) {
    p = await newPage(o); await p.goto(BASE); await p.waitForTimeout(500);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(ov <= 0, n + ': sem overflow horizontal (' + ov + 'px)');
    if (SHOTS) {
      await p.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
      await p.screenshot({ path: path.join(SHOTS, n.replace(/\s/g, '_') + '.png'), fullPage: false });
      await p.locator('#inscricao').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SHOTS, n.replace(/\s/g, '_') + '_form.png') });
    }
    assert(p.errors.length === 0, n + ': sem erros de JavaScript');
  }
  await browser.close(); mock.close(); site.close();
  console.log('\nTodos os testes locais passaram.');
})().catch((e) => { console.error(e); process.exit(1); });

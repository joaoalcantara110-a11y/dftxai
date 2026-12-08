/**
 * Meet the Leader Luanda 2026 — receptor de inscrições (Google Apps Script)
 *
 * Folha:  1Vy_R9FTU3Y43G-1Y9NpYB4p35XTnc7NkLLtRK4o_itg  ·  aba "Inscrições"
 * Colunas: A Data de inscrição (UTC) · B Nome completo · C Telefone · D E-mail · E Consentimento
 *
 * Configuração (uma vez):
 *   1. Extensões > Apps Script na planilha (ou script.new), colar este ficheiro.
 *   2. Definições do projecto > Propriedades do script > adicionar
 *        SHEETS_WEBHOOK_SECRET = (o mesmo valor configurado na Vercel)
 *   3. Implementar > Nova implementação > Tipo "Aplicação Web"
 *        Executar como: Eu  ·  Quem tem acesso: Qualquer pessoa
 *      (a planilha continua privada; só este script escreve nela, e só com o segredo)
 *   4. Copiar o URL terminado em /exec para SHEETS_WEBHOOK_URL na Vercel.
 */

var SPREADSHEET_ID = '1Vy_R9FTU3Y43G-1Y9NpYB4p35XTnc7NkLLtRK4o_itg';
var SHEET_NAME = 'Inscrições';
var HEADERS = ['Data de inscrição (UTC)', 'Nome completo', 'Telefone', 'E-mail', 'Consentimento'];
// A acção "delete" só pode apagar inscrições de teste com estes domínios.
var TEST_EMAIL_RE = /@(example\.com|example\.org|teste\.invalid)$/i;

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad_json' });
  }

  var secret = PropertiesService.getScriptProperties().getProperty('SHEETS_WEBHOOK_SECRET');
  if (!secret) return json_({ ok: false, error: 'secret_not_set' });
  if (!safeEqual_(String(req.secret || ''), secret)) return json_({ ok: false, error: 'unauthorized' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json_({ ok: false, error: 'busy' });
  try {
    var sheet = getSheet_();
    if (req.action === 'ping') return json_({ ok: true, sheet: SHEET_NAME, rows: Math.max(sheet.getLastRow() - 1, 0) });
    if (req.action === 'register') return json_(register_(sheet, req.data || {}));
    if (req.action === 'delete') return json_(deleteTest_(sheet, String(req.email || '')));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    console.error('erro: ' + (err && err.name)); // sem dados pessoais
    return json_({ ok: false, error: 'exception' });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ ok: false, error: 'use_post' });
}

function register_(sheet, d) {
  var nome = clean_(d.nome, 120);
  var tel = clean_(d.telefone, 30);
  var email = clean_(d.email, 254).toLowerCase();
  if (nome.length < 3 || !/^\+\d[\d ]{7,20}$/.test(tel) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || d.consentimento !== 'Sim') {
    return { ok: false, error: 'invalid' };
  }

  // Deduplicação por e-mail ou telefone (só dígitos).
  var telDigits = tel.replace(/\D/g, '');
  var last = sheet.getLastRow();
  if (last > 1) {
    var rows = sheet.getRange(2, 3, last - 1, 2).getDisplayValues(); // C:D
    for (var i = 0; i < rows.length; i++) {
      var rTel = String(rows[i][0]).replace(/\D/g, '');
      var rEmail = String(rows[i][1]).trim().toLowerCase();
      if (rEmail === email || (rTel && rTel === telDigits)) return { ok: true, duplicate: true, saved: false };
    }
  }

  var stamp = Utilities.formatDate(new Date(), 'UTC', "yyyy-MM-dd HH:mm:ss 'UTC'");
  var row = [stamp, safe_(nome), "'" + tel, safe_(email), 'Sim']; // "'" mantém o + do indicativo como texto
  var target = last + 1;
  sheet.getRange(target, 1, 1, HEADERS.length).setValues([row]);
  SpreadsheetApp.flush();

  // Confirma a gravação lendo a linha de volta.
  var check = sheet.getRange(target, 1, 1, HEADERS.length).getDisplayValues()[0];
  var saved = String(check[3]).trim().toLowerCase() === email && String(check[2]).replace(/\D/g, '') === telDigits;
  return saved ? { ok: true, saved: true, duplicate: false, row: target } : { ok: false, error: 'verify_failed' };
}

function deleteTest_(sheet, email) {
  email = email.trim().toLowerCase();
  if (!TEST_EMAIL_RE.test(email)) return { ok: false, error: 'only_test_emails' };
  var last = sheet.getLastRow(), removed = 0;
  if (last < 2) return { ok: true, removed: 0 };
  var vals = sheet.getRange(2, 4, last - 1, 1).getDisplayValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]).trim().toLowerCase() === email) { sheet.deleteRow(i + 2); removed++; }
  }
  return { ok: true, removed: removed };
}

function getSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  var first = sheet.getRange(1, 1, 1, HEADERS.length).getDisplayValues()[0];
  if (first.join('') === '') {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Impede a injecção de fórmulas (=, +, -, @ no início da célula).
function safe_(v) {
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Executar uma vez no editor para autorizar o acesso à planilha e criar o cabeçalho. */
function setup() {
  var s = getSheet_();
  Logger.log('OK: aba "' + s.getName() + '" pronta. Linhas de dados: ' + Math.max(s.getLastRow() - 1, 0));
  if (!PropertiesService.getScriptProperties().getProperty('SHEETS_WEBHOOK_SECRET')) {
    Logger.log('ATENÇÃO: falta a propriedade do script SHEETS_WEBHOOK_SECRET.');
  }
}

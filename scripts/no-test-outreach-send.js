// JEDNORAZOVÝ skript (nie patch na server.js) — spúšťa sa priamo z koreňa
// appky: node scripts/no-test-outreach-send.js
//
// Pošle osobný email (nie marketing/promo -- ide o vlastnú aktivitu na
// vlastnom účte, preto sa NEFILTRUJE cez marketing_emails_opt_out, na
// rozdiel od propagačných kampaní ako Black Week) registrovaným
// používateľom, ktorí sa zaregistrovali, ale ešte si nespravili ani
// jeden test (trial_count = 0), pýta sa jednou vetou prečo a dáva link
// na nový pokus. Bezpečne opakovateľné -- každému sa pošle len raz
// (no_test_outreach_sent_at).
//
// Vyžaduje: db/migrate_no_test_outreach.sql už spustený.
require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { sendMail } = require('../mailer');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const BASE_URL = 'https://sptrener.online';

function loadTemplate() {
  return fs.readFileSync(path.join(__dirname, '..', 'emails', 'why-no-test-outreach.html'), 'utf8');
}

async function getOrCreateUnsubscribeToken(email) {
  const { data: row } = await supabase.from('users').select('unsubscribe_token').eq('email', email).maybeSingle();
  if (row?.unsubscribe_token) return row.unsubscribe_token;
  const token = crypto.randomBytes(24).toString('hex');
  await supabase.from('users').update({ unsubscribe_token: token }).eq('email', email);
  return token;
}

async function main() {
  const { data: users, error } = await supabase.from('users')
    .select('email')
    .or('is_premium.is.null,is_premium.eq.false')
    .eq('trial_count', 0)
    .is('no_test_outreach_sent_at', null);
  if (error) { console.error('Chyba načítania users:', error.message); process.exit(1); }
  console.log('Počet na odoslanie:', (users || []).length);

  const html = loadTemplate();
  let sent = 0, failed = 0;
  for (const u of (users || [])) {
    try {
      const unsubToken = await getOrCreateUnsubscribeToken(u.email);
      const finalHtml = html.replace(/\[UNSUBSCRIBE\]/g, BASE_URL + '/api/account/unsubscribe?token=' + unsubToken);
      await sendMail({ to: u.email, subject: 'Môžem sa ťa niečo spýtať? (2 min)', html: finalHtml });
      await supabase.from('users').update({ no_test_outreach_sent_at: new Date().toISOString() }).eq('email', u.email);
      sent++;
      console.log('OK:', u.email);
    } catch (e) {
      failed++;
      console.error('CHYBA pri', u.email, ':', e.message);
    }
    await new Promise(r => setTimeout(r, 300));
  }
  console.log('Hotovo. Odoslané:', sent, 'Zlyhalo:', failed);
}

main().catch(e => { console.error('Fatálna chyba:', e.message); process.exit(1); });

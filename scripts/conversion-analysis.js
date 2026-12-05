// Denná analýza konverzie (prečo ľudia registrujú/skúšajú zadarmo, no
// nekupujú Premium/Elite). Spúšťa sa samostatne (nie súčasť server.js),
// cez cron na VPS:
//   node scripts/conversion-analysis.js
//
// Postup: spočíta lievik (registrácia → skúška zadarmo → vyčerpanie
// limitu → checkout → platba) priamo z users tabuľky, pošle čísla na
// Claude API na analýzu a odporúčania, výsledok pošle emailom.
//
// Vyžaduje v .env: ANTHROPIC_API_KEY (console.anthropic.com), voliteľne
// ADMIN_NOTIFY_EMAIL (inak ide na jurajkurek2006@gmail.com).
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const Anthropic = require('@anthropic-ai/sdk');
const { sendMail } = require('../mailer');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const anthropic = new Anthropic();
const ADMIN_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || 'jurajkurek2006@gmail.com';

function computeFunnel(users) {
  const total = users.length;
  const tried = users.filter(u => (u.trial_count || 0) >= 1).length;
  const exhausted = users.filter(u => (u.trial_count || 0) >= 3).length;
  const startedCheckout = users.filter(u => u.stripe_customer_id).length;
  const checkoutNoPay = users.filter(u => u.stripe_customer_id && !u.is_premium && !u.premium_expires_at && !u.membership_expires_at).length;
  const everPaid = users.filter(u => u.is_premium || u.premium_expires_at || u.membership_expires_at).length;
  const currentlyPremium = users.filter(u => u.is_premium).length;
  const banned = users.filter(u => u.app_banned_at).length;
  const optedOut = users.filter(u => u.marketing_emails_opt_out).length;
  const phoneVerified = users.filter(u => u.phone_verified).length;

  const byMonth = {};
  for (const u of users) {
    if (!u.created_at) continue;
    const key = u.created_at.slice(0, 7);
    byMonth[key] = (byMonth[key] || 0) + 1;
  }

  return {
    total, tried, exhausted, startedCheckout, checkoutNoPay, everPaid,
    currentlyPremium, banned, optedOut, phoneVerified,
    byMonth: Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b))
  };
}

async function getFunnelMetrics() {
  const { data: users, error } = await supabase.from('users').select(
    'created_at, trial_count, is_premium, premium_expires_at, membership_expires_at, stripe_customer_id, app_banned_at, marketing_emails_opt_out, phone_verified'
  );
  if (error) throw new Error('Chyba načítania users: ' + error.message);
  return computeFunnel(users || []);
}

async function analyze(m) {
  const prompt = `Si produktový/growth analytik pre appku na prípravu na SCIO VŠP prijímačky (sptrener.online, Slovensko/Česko). Tu sú aktuálne metriky konverzného lievika:

Registrovaní celkovo: ${m.total}
Vyskúšali aspoň 1 test zadarmo: ${m.tried}
Vyčerpali všetky bezplatné testy (limit 3): ${m.exhausted}
Niekedy začali platobný proces (Stripe checkout): ${m.startedCheckout}
Začali checkout, ale NEZAPLATILI: ${m.checkoutNoPay}
Niekedy zaplatili (Premium/Elite, aj keby už expirovalo): ${m.everPaid}
Aktuálne aktívne platiaci: ${m.currentlyPremium}
Zabanovaných pre podozrenie na zneužitie (duplicitné účty): ${m.banned}
Odhlásení z marketingových emailov: ${m.optedOut}
Overili telefónne číslo: ${m.phoneVerified}

Registrácie podľa mesiaca: ${JSON.stringify(m.byMonth)}

Dôležitý kontext: za celú doterajšiu existenciu appky reálne zaplatil len 1 človek, a to za 1 mesiac. Over hypotézy priamo z čísel vyššie (nehádaj všeobecne) a over, kde presne v lieviku (registrácia → skúška → vyčerpanie limitu → checkout → platba) je najväčší prepad. Daj 3-5 konkrétnych, akčných odporúčaní zoradených podľa očakávaného dopadu na tržby. Vyhni sa všeobecným radám typu "zlepšite marketing" — každé odporúčanie musí byť niečo konkrétne, čo sa dá do týždňa spraviť v appke alebo v cene/ponuke. Píš po slovensky, vecne, bez zbytočného úvodu.`;

  const response = await anthropic.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4096,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
    messages: [{ role: 'user', content: prompt }],
  });

  const textBlock = response.content.find(b => b.type === 'text');
  return textBlock ? textBlock.text : '(Claude nevrátil textovú odpoveď — skontroluj stop_reason: ' + response.stop_reason + ')';
}

async function main() {
  const metrics = await getFunnelMetrics();
  const analysis = await analyze(metrics);
  const safe = analysis.replace(/</g, '&lt;').replace(/\n/g, '<br>');
  await sendMail({
    to: ADMIN_EMAIL,
    subject: `Denná analýza konverzie — ${metrics.currentlyPremium} platiacich / ${metrics.total} registrovaných`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#222;max-width:640px">${safe}</div>`
  });
  console.log('Analýza odoslaná na', ADMIN_EMAIL);
}

main().catch(e => { console.error('Fatálna chyba:', e.message); process.exit(1); });

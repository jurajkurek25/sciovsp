// Konverzný lievik (registrácia → skúška zadarmo → checkout → platba) —
// číta priamo z hlavnej appky (users tabuľka), rovnaký vzor ako users.js.
const express = require('express');
const router = express.Router();
const { requireDashAuth } = require('../lib/auth');
const { supabase: mainDb } = require('../lib/db-main');

function computeFunnel(users) {
  const total = users.length;
  const tried = users.filter(u => (u.trial_count || 0) >= 1).length;
  const exhausted = users.filter(u => (u.trial_count || 0) >= 3).length;
  const startedCheckout = users.filter(u => u.stripe_customer_id).length;
  const everPaid = users.filter(u => u.is_premium || u.premium_expires_at || u.membership_expires_at).length;
  const checkoutNoPay = users.filter(u => u.stripe_customer_id && !u.is_premium && !u.premium_expires_at && !u.membership_expires_at).length;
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

router.get('/api/dash/conversion', requireDashAuth, async (req, res) => {
  const { data: users, error } = await mainDb.from('users').select(
    'created_at, trial_count, is_premium, premium_expires_at, membership_expires_at, stripe_customer_id, app_banned_at, marketing_emails_opt_out, phone_verified'
  );
  if (error) return res.status(500).json({ error: error.message });
  res.json(computeFunnel(users || []));
});

router.get('/api/dash/test-feedback', requireDashAuth, async (req, res) => {
  const { data: rows, error } = await mainDb.from('test_feedback').select('rating');
  if (error) return res.status(500).json({ error: error.message });
  const up = (rows || []).filter(r => r.rating === 'up').length;
  const down = (rows || []).filter(r => r.rating === 'down').length;
  res.json({ up, down, total: up + down });
});

router.get('/api/dash/paywall-exit-survey', requireDashAuth, async (req, res) => {
  const { data: rows, error } = await mainDb.from('paywall_exit_survey')
    .select('email, paywall_type, reason_code, reason_text, created_at')
    .order('created_at', { ascending: false }).limit(200);
  if (error) return res.status(500).json({ error: error.message });
  const byReason = {};
  for (const r of (rows || [])) byReason[r.reason_code] = (byReason[r.reason_code] || 0) + 1;
  res.json({
    total: (rows || []).length,
    byReason: Object.entries(byReason).sort(([, a], [, b]) => b - a),
    recent: (rows || []).slice(0, 30)
  });
});

module.exports = router;

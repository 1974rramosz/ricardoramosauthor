import { workbookToken, accessCookie } from './workbook-part-one.js';

// Calls Brevo, retrying once on network errors, rate limits or server errors.
async function brevoFetch(url, init) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, init);
      if ((res.status === 429 || res.status >= 500) && attempt === 1) {
        await new Promise(r => setTimeout(r, 600));
        continue;
      }
      return res;
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise(r => setTimeout(r, 600));
    }
  }
}

const json = (obj, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...extraHeaders } });

const pendingKey = (email) => `pending:${email.trim().toLowerCase()}`;

const escapeHtml = (str) =>
  String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const unsubscribeLink = (email) =>
  `https://ricardoramosauthor.com/unsubscribe.html?email=${encodeURIComponent(email)}`;

// Creates or updates the contact in Brevo list 3. Returns true on success.
// source is 'chapter1' (home/book pages) or 'workbook'; country is only asked on the chapter form.
async function createContact(env, { name, email, country, relationship, source = 'chapter1', coaching = false }) {
  if (!env.BREVO_API_KEY) { console.error('BREVO_API_KEY is not set'); return false; }
  const baseAttributes = { FIRSTNAME: name, RELATIONSHIP: relationship };
  if (country) baseAttributes.COUNTRY = country;
  const extraAttributes = source === 'workbook' ? { SOURCE: 'workbook', COACHING: coaching } : { SOURCE: 'chapter1' };

  const save = (attributes) => brevoFetch('https://api.brevo.com/v3/contacts', {
    method: 'POST',
    headers: { 'accept': 'application/json', 'content-type': 'application/json', 'api-key': env.BREVO_API_KEY },
    body: JSON.stringify({ email, attributes, listIds: [3], updateEnabled: true }),
  });

  try {
    let res = await save({ ...baseAttributes, ...extraAttributes });
    // If SOURCE / COACHING don't exist yet in Brevo, save the contact without them rather than lose the sign-up.
    if (res.status === 400) {
      console.error('Brevo rejected extra attributes, retrying without them:', await res.text());
      res = await save(baseAttributes);
    }
    if (res.ok || res.status === 204) return true;
    console.error('Brevo contact error:', res.status, await res.text());
    return false;
  } catch (e) {
    console.error('Brevo contact network error:', e);
    return false;
  }
}

// Sends the delivery email (Chapter 1 or workbook part one). Returns true on success.
async function sendDeliveryEmail(env, { name, email, source, coaching }) {
  try {
    const emailRes = source === 'workbook'
      ? await workbookRequest(env.BREVO_API_KEY, name, email, coaching, await workbookToken(env))
      : await deliveryRequest(env.BREVO_API_KEY, name, email);
    if (emailRes.ok) return true;
    console.error('Brevo email error:', emailRes.status, await emailRes.text());
    return false;
  } catch (e) {
    console.error('Brevo email network error:', e);
    return false;
  }
}

function deliveryRequest(BREVO_API_KEY, name, email) {
  const chapterUrl = 'https://ricardoramosauthor.com/chapter-1.html';
  return brevoFetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/json',
        'api-key': BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: 'Ricardo Ramos', email: 'ricardo@ricardoramosauthor.com' },
        to: [{ email: email, name: name }],
        subject: 'Chapter 1 — God Makes No Mistakes',
        htmlContent: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#FAFAF6;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAFAF6;">
    <tr>
      <td align="center" style="padding:48px 24px;">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;max-width:560px;width:100%;">

          <!-- Header -->
          <tr>
            <td style="background:#1A1008;padding:32px 40px;">
              <p style="margin:0;font-family:Georgia,serif;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#A2A182;">God Makes No Mistakes</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:48px 40px;">
              <p style="margin:0 0 24px;font-size:16px;color:#1a1a1a;line-height:1.7;">
                ${escapeHtml(name)},
              </p>
              <p style="margin:0 0 24px;font-size:16px;color:#444;line-height:1.8;">
                Here is Chapter 1.
              </p>
              <p style="margin:0 0 40px;font-size:16px;color:#444;line-height:1.8;">
                It is called <em>Is This a Phase?</em> It starts where most parents start — certain, loving, and completely wrong about what is happening. I hope it tells you something useful about where you are right now.
              </p>

              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" style="margin:0 0 40px;">
                <tr>
                  <td style="background:#8E412E;padding:16px 36px;">
                    <a href="${chapterUrl}" style="color:#fff;font-family:Georgia,serif;font-size:14px;letter-spacing:0.08em;text-decoration:none;text-transform:uppercase;">Read Chapter 1 →</a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 24px;font-size:16px;color:#444;line-height:1.8;">
                When the book is ready, you will be the first to know. Until then — read slowly. The question it asks is worth sitting with.
              </p>
              <p style="margin:0 0 8px;font-size:16px;color:#1a1a1a;line-height:1.7;">
                Ricardo
              </p>
              <p style="margin:0;font-size:14px;color:#888;font-style:italic;line-height:1.6;">
                Author, <em>God Makes No Mistakes</em>
              </p>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding:0 40px;">
              <hr style="border:none;border-top:1px solid #E6CEBC;margin:0;">
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:24px 40px;">
              <p style="margin:0;font-size:12px;color:#aaa;line-height:1.7;">
                You received this because you requested Chapter 1 at ricardoramosauthor.com.<br>
                <a href="${unsubscribeLink(email)}" style="color:#8E412E;text-decoration:none;">Unsubscribe</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
        `,
      }),
    });
}

// token: signed access token, so the link opens part one (see workbook-part-one.js).
function workbookRequest(BREVO_API_KEY, name, email, coaching, token) {
  const url = `https://ricardoramosauthor.com/workbook-part-one?t=${encodeURIComponent(token)}`;
  const coachingLine = coaching
    ? `<p style="margin:0 0 24px;font-size:16px;color:#444;line-height:1.8;">You also asked to hear when I start working with parents directly. You will, once, when it's real.</p>`
    : '';
  return brevoFetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'accept': 'application/json', 'content-type': 'application/json', 'api-key': BREVO_API_KEY },
    body: JSON.stringify({
      sender: { name: 'Ricardo Ramos', email: 'ricardo@ricardoramosauthor.com' },
      to: [{ email, name }],
      subject: 'Part one of the workbook',
      htmlContent: `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#FAFAF6;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAFAF6;">
    <tr><td align="center" style="padding:48px 16px;">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;max-width:560px;width:100%;">
        <tr><td style="background:#1A1008;padding:28px 32px;">
          <p style="margin:0;font-family:Georgia,serif;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#A2A182;">Trans-formation workbook</p>
        </td></tr>
        <tr><td style="padding:40px 32px;">
          <p style="margin:0 0 24px;font-size:16px;color:#1a1a1a;line-height:1.7;">${escapeHtml(name)},</p>
          <p style="margin:0 0 24px;font-size:16px;color:#444;line-height:1.8;">Here's part one. Two things that have to be true in you before anything else works: the frozen brain, and why being the rock keeps you stuck. Each ends with one question. Don't rush the questions.</p>
          <table cellpadding="0" cellspacing="0" style="margin:0 0 32px;"><tr>
            <td style="background:#8E412E;padding:16px 32px;"><a href="${url}" style="color:#fff;font-family:Georgia,serif;font-size:14px;letter-spacing:0.08em;text-decoration:none;text-transform:uppercase;">Read part one →</a></td>
          </tr></table>
          ${coachingLine}
          <p style="margin:0 0 24px;font-size:16px;color:#444;line-height:1.8;">I'll write again when the rest of the workbook is ready. Nothing in between unless you ask.</p>
          <p style="margin:0 0 24px;font-size:14px;color:#666;line-height:1.7;">If your child is in danger right now, put this down and call. Spain: 024. US: call or text 988. Other countries: the last page of the book.</p>
          <p style="margin:0;font-size:16px;color:#1a1a1a;line-height:1.7;">Ricardo</p>
        </td></tr>
        <tr><td style="padding:0 32px;"><hr style="border:none;border-top:1px solid #E6CEBC;margin:0;"></td></tr>
        <tr><td style="padding:24px 32px;">
          <p style="margin:0;font-size:12px;color:#aaa;line-height:1.7;">You received this because you asked for part one at ricardoramosauthor.com.<br>
          <a href="${unsubscribeLink(email)}" style="color:#8E412E;text-decoration:none;">Unsubscribe</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
    }),
  });
}

// Retries any signups saved while Brevo was unreachable. Runs in the background after a successful signup.
async function replayPending(env) {
  if (!env.SIGNUPS_BACKUP) return;
  try {
    const { keys } = await env.SIGNUPS_BACKUP.list({ prefix: 'pending:', limit: 20 });
    for (const { name: key } of keys) {
      const raw = await env.SIGNUPS_BACKUP.get(key);
      if (!raw) continue;
      const data = JSON.parse(raw);
      if (await createContact(env, data)) {
        await sendDeliveryEmail(env, data);
        await env.SIGNUPS_BACKUP.delete(key);
        console.log('Recovered pending signup', key);
      } else {
        break; // Brevo still failing, try again on the next signup
      }
    }
  } catch (e) {
    console.error('replayPending error:', e);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();
    const { name, email, relationship } = body;
    const source = body.source === 'workbook' ? 'workbook' : 'chapter1';
    const coaching = body.coaching === true;
    const country = body.country || '';
    // The workbook form doesn't ask for country; the Chapter 1 forms do.
    if (!name || !email || !relationship || (source === 'chapter1' && !country)) {
      return json({ error: 'Missing required fields' }, 400);
    }
    const data = { name, email, country, relationship, source, coaching };

    // Workbook sign-ups get a cookie, so "start reading now" opens part one straight away.
    let accessHeaders = {};
    if (source === 'workbook') {
      try { accessHeaders = { 'Set-Cookie': accessCookie(await workbookToken(env)) }; }
      catch (e) { console.error('Could not issue workbook access:', e); }
    }

    if (!(await createContact(env, data))) {
      // Brevo is unreachable or rejecting us: keep the signup safe and replay it later.
      if (env.SIGNUPS_BACKUP) {
        await env.SIGNUPS_BACKUP.put(pendingKey(email), JSON.stringify({ ...data, savedAt: new Date().toISOString() }));
        console.error('Signup saved to backup for later replay:', pendingKey(email));
        return json({ success: true, emailSent: false, queued: true }, 200, accessHeaders);
      }
      return json({ error: 'Failed to create contact' }, 500);
    }

    const emailSent = await sendDeliveryEmail(env, data);
    context.waitUntil(replayPending(env));
    return json({ success: true, emailSent }, 200, accessHeaders);

  } catch (e) {
    console.error('subscribe function error:', e);
    return json({ error: 'Server error' }, 500);
  }
}

// Health check: reports whether the backup queue is connected and how many signups are waiting. No personal data.
export async function onRequestGet({ env }) {
  let pending = null;
  if (env.SIGNUPS_BACKUP) {
    try { pending = (await env.SIGNUPS_BACKUP.list({ prefix: 'pending:', limit: 100 })).keys.length; } catch {}
  }
  return json({ backup: !!env.SIGNUPS_BACKUP, pending, apiKey: !!env.BREVO_API_KEY });
}

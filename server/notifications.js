import { db, getAllSettings } from './db.js';
import { sendSmtpMail, parseRecipients } from './smtp.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isEmailConfigured(settings) {
  return Boolean(
    String(settings.smtp_host || '').trim() &&
    (String(settings.smtp_from || '').trim() || String(settings.smtp_user || '').trim())
  );
}

function buildEmailBodies(title, lines, appUrl) {
  const plainLines = lines.map((l) => l.replace(/\*\*/g, ''));
  const text = `${title}\n\n${plainLines.join('\n')}\n\nMegnyitás: ${appUrl}\n`;

  const listItems = lines
    .map((line) => {
      const formatted = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      return `<li style="margin:0 0 10px; padding:10px 12px; background:#F6F4EF; border-radius:8px; line-height:1.45;">${formatted}</li>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="hu">
<head><meta charset="UTF-8"></head>
<body style="margin:0; padding:24px; background:#F6F4EF; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; color:#181B20;">
  <div style="max-width:560px; margin:0 auto; background:#FFFFFF; border:1px solid #E4E0D8; border-radius:14px; overflow:hidden;">
    <div style="background:#D94E1F; color:#FFFFFF; padding:18px 22px;">
      <div style="font-size:12px; opacity:0.9; letter-spacing:0.04em; text-transform:uppercase;">SzervizNapló</div>
      <h1 style="margin:4px 0 0; font-size:19px; font-weight:700;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:20px 22px;">
      <ul style="list-style:none; margin:0 0 18px; padding:0; font-size:14px;">
        ${listItems}
      </ul>
      <a href="${escapeHtml(appUrl)}" style="display:inline-block; background:#D94E1F; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:10px 16px; border-radius:8px;">
        SzervizNapló megnyitása
      </a>
    </div>
    <div style="padding:12px 22px; border-top:1px solid #ECE8E0; font-size:12px; color:#6B7280;">
      Automatikus értesítés · ${escapeHtml(appUrl)}
    </div>
  </div>
</body>
</html>`;

  return { text, html };
}

export function evaluateReminder(reminder, currentOdometer) {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  let daysLeft = null;
  let kmLeft = null;
  let urgency = 'ok'; // ok | upcoming | overdue

  if (reminder.due_date) {
    const dueMs = new Date(`${reminder.due_date}T00:00:00Z`).getTime();
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    daysLeft = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
    if (daysLeft < 0) {
      urgency = 'overdue';
    } else if (daysLeft <= (reminder.notify_days_before ?? 14)) {
      urgency = 'upcoming';
    }
  }

  if (reminder.due_odometer != null && Number(reminder.due_odometer) > 0) {
    kmLeft = Number(reminder.due_odometer) - Number(currentOdometer || 0);
    if (kmLeft <= 0) {
      urgency = 'overdue';
    } else if (kmLeft <= (reminder.notify_km_before ?? 1000) && urgency !== 'overdue') {
      urgency = 'upcoming';
    }
  }

  return { days_left: daysLeft, km_left: kmLeft, urgency };
}

export async function sendWebhookMessage(title, lines, options = {}) {
  const settings = getAllSettings();
  const appUrl = settings.app_url || 'https://szerviz.example.com';
  const results = [];

  if (settings.discord_webhook_url) {
    try {
      const resp = await fetch(settings.discord_webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'SzervizNapló',
          embeds: [
            {
              title,
              description: lines.join('\n'),
              color: 0xd94e1f,
              footer: { text: appUrl },
              timestamp: new Date().toISOString()
            }
          ]
        })
      });
      results.push({ channel: 'discord', ok: resp.ok, status: resp.status });
    } catch (err) {
      results.push({ channel: 'discord', ok: false, error: err.message });
    }
  }

  if (settings.telegram_bot_token && settings.telegram_chat_id) {
    try {
      const text = `*${title}*\n\n${lines.join('\n')}\n\n_${appUrl}_`;
      const url = `https://api.telegram.org/bot${settings.telegram_bot_token}/sendMessage`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: settings.telegram_chat_id,
          text,
          parse_mode: 'Markdown'
        })
      });
      results.push({ channel: 'telegram', ok: resp.ok, status: resp.status });
    } catch (err) {
      results.push({ channel: 'telegram', ok: false, error: err.message });
    }
  }

  if (isEmailConfigured(settings)) {
    const configuredRecipients = parseRecipients(settings.smtp_to);
    const fallbackRecipients = parseRecipients(
      Array.isArray(options.fallbackEmails) ? options.fallbackEmails.join(',') : options.fallbackEmails || ''
    );
    const recipients = configuredRecipients.length > 0 ? configuredRecipients : fallbackRecipients;

    if (recipients.length > 0) {
      try {
        const { text, html } = buildEmailBodies(title, lines, appUrl);
        await sendSmtpMail({
          host: settings.smtp_host,
          port: Number(settings.smtp_port || 587),
          secure: settings.smtp_secure || 'starttls',
          user: settings.smtp_user || '',
          pass: settings.smtp_pass || '',
          from: settings.smtp_from || settings.smtp_user,
          to: recipients,
          subject: title,
          text,
          html
        });
        results.push({ channel: 'email', ok: true, recipients });
      } catch (err) {
        results.push({ channel: 'email', ok: false, error: err.message });
      }
    } else {
      results.push({ channel: 'email', ok: false, error: 'Nincs megadva címzett e-mail cím.' });
    }
  }

  return results;
}

export async function checkAndNotifyReminders() {
  const settings = getAllSettings();
  if (settings.notifications_enabled !== 'true') return { checked: 0, sent: 0 };

  const hasDiscord = Boolean(settings.discord_webhook_url);
  const hasTelegram = Boolean(settings.telegram_bot_token && settings.telegram_chat_id);
  const hasEmail = isEmailConfigured(settings);

  if (!hasDiscord && !hasTelegram && !hasEmail) {
    return { checked: 0, sent: 0 };
  }

  const rows = db
    .prepare(
      `SELECT r.*, v.name AS vehicle_name, v.license_plate, v.current_odometer, u.email AS owner_email
       FROM reminders r
       JOIN vehicles v ON v.id = r.vehicle_id
       LEFT JOIN users u ON u.id = v.owner_id
       WHERE r.status = 'active'`
    )
    .all();

  const todayStr = new Date().toISOString().slice(0, 10);
  const dueItems = [];

  for (const r of rows) {
    const evalRes = evaluateReminder(r, r.current_odometer);
    if (evalRes.urgency === 'ok') continue;
    // Notify at most once per day per reminder
    if (r.last_notified_at && r.last_notified_at.slice(0, 10) === todayStr) continue;
    dueItems.push({ ...r, ...evalRes });
  }

  if (dueItems.length === 0) return { checked: rows.length, sent: 0 };

  const lines = dueItems.map((item) => {
    const icon = item.urgency === 'overdue' ? '🔴' : '🟠';
    const plate = item.license_plate ? ` (${item.license_plate})` : '';
    const details = [];
    if (item.days_left !== null) {
      details.push(item.days_left < 0 ? `${Math.abs(item.days_left)} napja lejárt` : `${item.days_left} nap múlva`);
    }
    if (item.km_left !== null) {
      details.push(item.km_left <= 0 ? `${Math.abs(item.km_left)} km-rel túllépve` : `${item.km_left} km múlva`);
    }
    return `${icon} **${item.vehicle_name}${plate}** – ${item.title} (${details.join(' / ')})`;
  });

  const ownerEmails = [...new Set(dueItems.map((i) => i.owner_email).filter(Boolean))];
  const results = await sendWebhookMessage('Közelgő szerviz- és határidő-emlékeztetők', lines, {
    fallbackEmails: ownerEmails
  });
  const anyOk = results.some((r) => r.ok);

  if (anyOk) {
    const mark = db.prepare("UPDATE reminders SET last_notified_at = datetime('now') WHERE id = ?");
    for (const item of dueItems) mark.run(item.id);
  }

  return { checked: rows.length, sent: anyOk ? dueItems.length : 0, results };
}

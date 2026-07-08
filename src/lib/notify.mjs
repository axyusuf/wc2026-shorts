// Failure-alert email for the nightly batch. Reuses the same Gmail SMTP pattern
// as the outreach project (nodemailer + Gmail App Password). If SMTP creds are
// not configured this is a SILENT no-op, so a missing key never breaks a batch.
import nodemailer from "nodemailer";
import "./config.mjs"; // side-effect: dotenv loads .env so process.env is populated

// Shared transport. Returns false (silent no-op) when SMTP creds aren't set,
// so a missing key never breaks a batch.
async function send({ subject, body }) {
  const user = process.env.SMTP_EMAIL;
  const pass = process.env.SMTP_PASSWORD;
  if (!user || !pass) return false; // mail not configured -> no-op
  const to = process.env.ALERT_TO || user;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: false,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"WC2026 Shorts" <${user}>`,
    to,
    subject,
    text: body,
  });
  return true;
}

// Failure alert (sent whenever a batch produced fewer shorts than requested).
export async function sendAlert({ subject, body }) {
  return send({ subject, body });
}

// Daily heartbeat summary (sent on success too, so silence reliably means the
// scheduler/Node never ran). Honors ALERT_ON_SUCCESS=0 to opt out of the
// success email; failure emails go via sendAlert regardless.
export async function sendSummary({ subject, body }) {
  if (process.env.ALERT_ON_SUCCESS === "0") return false;
  return send({ subject, body });
}

// Standalone test:  node src/lib/notify.mjs
if (process.argv[1]?.endsWith("notify.mjs")) {
  Promise.all([
    sendAlert({
      subject: "✅ WC2026 Shorts alert test",
      body: "If you received this, failure alerting is configured correctly.",
    }),
    sendSummary({
      subject: "✅ WC2026 Shorts summary test",
      body: "If you received this, daily summary email is configured correctly.",
    }),
  ])
    .then(([alert, summary]) => {
      console.log(alert ? "alert sent" : "no-op: SMTP_EMAIL/SMTP_PASSWORD not set");
      console.log(
        summary ? "summary sent" : "no-op: summary off (ALERT_ON_SUCCESS=0 or no creds)",
      );
    })
    .catch((e) => {
      console.error("alert FAILED:", e?.message || e);
      process.exit(1);
    });
}

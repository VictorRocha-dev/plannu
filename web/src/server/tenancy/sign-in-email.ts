import "server-only";
import { brand } from "@/config/brand";

// The e-mail with the sign-in link, sent over SMTP (Hostinger by default). In development without SMTP_USER/SMTP_PASS, the
// link goes to the server console instead.

export type SmtpConfig = { host: string; port: number; secure: boolean; user: string; pass: string; fromEmail: string; fromName: string };

/** SMTP_HOST (smtp.hostinger.com), SMTP_PORT (465), SMTP_SECURE (true on 465), SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL, SMTP_FROM_NAME. Null without user and password. */
function smtpConfig(): SmtpConfig | null {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE.trim().toLowerCase() === "true" : port === 465;
  return { host: process.env.SMTP_HOST?.trim() || "smtp.hostinger.com", port, secure, user, pass, fromEmail: process.env.SMTP_FROM_EMAIL?.trim() || user, fromName: process.env.SMTP_FROM_NAME?.trim() || "Plannu" };
}

/** Whether the magic link can be used here: SMTP configured, or a development server that prints the link. */
export const emailSignInAvailable = () => smtpConfig() !== null || process.env.NODE_ENV !== "production";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function signInEmail(url: string) {
  const subject = `Seu link de acesso ao ${brand.name}`;
  const text = `Use este link para entrar no ${brand.name}:\n\n${url}\n\nEle vale por 24 horas e só pode ser usado uma vez. Se você não pediu este acesso, ignore este e-mail.\n`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f5f8;font-family:Arial,Helvetica,sans-serif;color:#1b2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;color:#101e4c">${escapeHtml(brand.name)}</td></tr>
<tr><td style="padding-top:16px;font-size:15px;line-height:1.5">Use o botão abaixo para entrar. O link vale por 24 horas e só pode ser usado uma vez.</td></tr>
<tr><td style="padding:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#f06424;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">Entrar no ${escapeHtml(brand.name)}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#5b6280">Se você não pediu este acesso, ignore este e-mail.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export async function sendSignInEmail({ to, url }: { to: string; url: string }) {
  const smtp = smtpConfig();
  if (!smtp) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_USER e SMTP_PASS não estão configurados.");
    console.info(`\n[login] Link de acesso para ${to}:\n${url}\n`);
    return;
  }
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({ host: smtp.host, port: smtp.port, secure: smtp.secure, auth: { user: smtp.user, pass: smtp.pass } });
  const { subject, text, html } = signInEmail(url);
  const result = await transport.sendMail({ to, from: { name: smtp.fromName, address: smtp.fromEmail }, subject, text, html });
  const failed = [...(result.rejected ?? []), ...((result as { pending?: unknown[] }).pending ?? [])].filter(Boolean);
  if (failed.length) throw new Error(`E-mail de acesso não enviado para ${failed.length} destinatário(s).`);
}

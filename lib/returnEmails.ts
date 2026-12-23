// Emails for return requests. Uses the shared SMTP helper from lib/email.ts.
// Everything typed by a customer is escaped before it goes into HTML.
import { createSmtpTransporter } from './email';

export const escapeHtml = (value: unknown): string =>
    String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function shortOrderId(orderId: string): string {
    return String(orderId || '').slice(0, 8).toUpperCase();
}

export interface ReturnEmailData {
    claimId: string;
    orderId: string;
    customerName: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    items: string;
    reason: string;
    description: string;
    requestedAt: string; // ISO
    photoUrls: string[];
}

function formatTime(iso: string): string {
    try {
        return new Date(iso).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
        }) + ' IST';
    } catch {
        return iso;
    }
}

function layout(title: string, body: string): string {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#1e293b;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f8fafc;padding:30px 15px;"><tr><td align="center">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
<tr><td align="center" style="background-color:#09090b;padding:28px 20px;"><h1 style="margin:0;font-size:24px;font-weight:900;letter-spacing:2px;color:#ffffff;text-transform:uppercase;">MARKLINE</h1></td></tr>
<tr><td style="padding:32px 30px;font-size:14px;line-height:1.6;color:#334155;">${body}</td></tr>
</table></td></tr></table></body></html>`;
}

function row(labelText: string, value: string): string {
    return `<tr><td style="padding:6px 0;color:#64748b;width:140px;vertical-align:top;">${escapeHtml(labelText)}</td><td style="padding:6px 0;color:#0f172a;font-weight:600;">${value}</td></tr>`;
}

// Only https links are put into the email.
function safePhotoLinks(urls: string[]): string {
    const links = urls
        .filter((u) => /^https:\/\//i.test(u))
        .map((u, i) => `<li><a href="${escapeHtml(u)}" style="color:#2563eb;">Photo ${i + 1}</a></li>`);
    return links.length ? `<ul style="margin:0;padding-left:18px;">${links.join('')}</ul>` : 'None';
}

export function getAdminReturnEmail(d: ReturnEmailData): { subject: string; html: string } {
    const subject = `New return request – Order #${shortOrderId(d.orderId)}`;
    const body = `
<h2 style="margin:0 0 16px 0;font-size:18px;color:#0f172a;">New return request</h2>
<table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px;">
${row('Claim ID', escapeHtml(d.claimId))}
${row('Order ID', escapeHtml(d.orderId))}
${row('Customer', escapeHtml(d.customerName))}
${row('Email', escapeHtml(d.customerEmail || 'N/A'))}
${row('Phone', escapeHtml(d.customerPhone || 'N/A'))}
${row('Items', escapeHtml(d.items))}
${row('Reason', escapeHtml(d.reason))}
${row('Requested at', escapeHtml(formatTime(d.requestedAt)))}
</table>
<p style="margin:20px 0 6px 0;font-weight:700;color:#0f172a;">Description</p>
<p style="margin:0;white-space:pre-wrap;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;">${escapeHtml(d.description)}</p>
<p style="margin:20px 0 6px 0;font-weight:700;color:#0f172a;">Photos</p>
${safePhotoLinks(d.photoUrls)}`;
    return { subject, html: layout(subject, body) };
}

export function getCustomerReturnEmail(d: ReturnEmailData): { subject: string; html: string } {
    const subject = 'We received your return request';
    const body = `
<h2 style="margin:0 0 16px 0;font-size:18px;color:#0f172a;">We received your return request</h2>
<p style="margin:0 0 16px 0;">Hi <strong>${escapeHtml(d.customerName)}</strong>,</p>
<p style="margin:0 0 16px 0;">Thank you. We have received your return request.</p>
<table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px;">
${row('Request ID', escapeHtml(d.claimId))}
${row('Order', `#Ord-${escapeHtml(shortOrderId(d.orderId))}`)}
${row('Reason', escapeHtml(d.reason))}
</table>
<p style="margin:20px 0 0 0;">We will review it within 24–48 hours and email you the result.</p>
<p style="margin:16px 0 0 0;color:#64748b;font-size:12px;">You can also see the status on your order page under My Orders.</p>`;
    return { subject, html: layout(subject, body) };
}

export const DEFAULT_RETURN_ADMIN_EMAIL = 'stylemarkline@gmail.com';

// Sends both emails. Never throws. Returns whether the customer email was sent.
export async function sendReturnRequestEmails(d: ReturnEmailData): Promise<{ customerSent: boolean; adminSent: boolean }> {
    let customerSent = false;
    let adminSent = false;
    try {
        const transporter = createSmtpTransporter();
        const fromAddress = process.env.SMTP_USER || process.env.ADMIN_EMAIL || 'no-reply@shopmarkline.in';
        const adminEmail = (process.env.RETURN_ADMIN_EMAIL || '').trim() || DEFAULT_RETURN_ADMIN_EMAIL;

        const admin = getAdminReturnEmail(d);
        const tasks: Promise<void>[] = [
            transporter
                .sendMail({ from: `"Markline System" <${fromAddress}>`, to: adminEmail, subject: admin.subject, html: admin.html })
                .then(() => { adminSent = true; })
                .catch((err: any) => { console.error('[Return Email] Admin email failed:', err?.message || err); }),
        ];

        if (d.customerEmail && d.customerEmail.trim()) {
            const customer = getCustomerReturnEmail(d);
            tasks.push(
                transporter
                    .sendMail({ from: `"Markline" <${fromAddress}>`, to: d.customerEmail.trim(), subject: customer.subject, html: customer.html })
                    .then(() => { customerSent = true; })
                    .catch((err: any) => { console.error('[Return Email] Customer email failed:', err?.message || err); })
            );
        }

        await Promise.allSettled(tasks);
    } catch (err: any) {
        console.error('[Return Email] Could not send emails:', err?.message || err);
    }
    return { customerSent, adminSent };
}

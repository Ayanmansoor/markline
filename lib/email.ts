import nodemailer from "nodemailer";
import {
  getUserCancellationEmailTemplate,
  getAdminCancellationEmailTemplate,
  getUserConfirmationEmailTemplate,
  getAdminConfirmationEmailTemplate,
} from "./email-templates";

export interface SendCancellationEmailsParams {
  orderId: string;
  reason?: string;
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  grandTotal?: number | string;
  createdDate?: string;
}

export interface SendConfirmationEmailsParams {
  orderId: string;
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  productNames?: string[];
  quantity?: number[];
  grandTotal?: number | string;
  address?: string;
  city?: string;
  state?: string;
  pin?: string;
  createdDate?: string;
  isCod?: boolean;
}

export function createSmtpTransporter() {
  const rawUser = process.env.SMTP_USER || process.env.ADMIN_EMAIL || '';
  const rawPass = process.env.SMTP_PASS || '';

  const smtpUser = rawUser.replace(/^['"]|['"]$/g, '').trim();
  const smtpPass = rawPass.replace(/^['"]|['"]$/g, '').trim();

  if (!smtpPass || !smtpUser) {
    console.warn("[Email Service] Missing SMTP_PASS or SMTP_USER/ADMIN_EMAIL environment variables.");
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true", // false for 587, true for 465
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    // Always encrypt and check the mail server's certificate, so the password and the
    // customer details cannot be read or redirected on the way.
    requireTLS: process.env.SMTP_SECURE !== "true", // on port 587, refuse to send without encryption
    tls: {
      minVersion: "TLSv1.2",
    },
  });
}

export async function sendCancellationEmails({
  orderId,
  reason = "Requested by customer",
  userEmail,
  userName = "Valued Customer",
  userPhone = "N/A",
  grandTotal,
  createdDate,
}: SendCancellationEmailsParams) {
  try {
    const transporter = createSmtpTransporter();
    const fromAddress = process.env.SMTP_USER || process.env.ADMIN_EMAIL || "no-reply@shopmarkline.in";
    const adminEmail = process.env.ADMIN_EMAIL;

    const emailTasks: Promise<any>[] = [];

    // 1. Send Email to Customer
    if (userEmail && userEmail.trim()) {
      const userTemplate = getUserCancellationEmailTemplate({
        orderId,
        userName,
        reason,
        grandTotal,
        createdDate,
      });

      emailTasks.push(
        transporter.sendMail({
          from: `"Markline" <${fromAddress}>`,
          to: userEmail.trim(),
          subject: userTemplate.subject,
          html: userTemplate.html,
        }).then(() => {
          console.log(`[Email Service] Customer cancellation email sent successfully to ${userEmail}`);
        }).catch((err) => {
          console.error(`[Email Service Error] Failed to send customer email to ${userEmail}:`, err?.message || err);
        })
      );
    }

    // 2. Send Email to Admin
    if (adminEmail && adminEmail.trim()) {
      const adminTemplate = getAdminCancellationEmailTemplate({
        orderId,
        userName,
        userEmail,
        userPhone,
        reason,
        grandTotal,
        createdDate,
      });

      emailTasks.push(
        transporter.sendMail({
          from: `"Markline System" <${fromAddress}>`,
          to: adminEmail.trim(),
          subject: adminTemplate.subject,
          html: adminTemplate.html,
        }).then(() => {
          console.log(`[Email Service] Admin cancellation alert sent successfully to ${adminEmail}`);
        }).catch((err) => {
          console.error(`[Email Service Error] Failed to send admin alert to ${adminEmail}:`, err?.message || err);
        })
      );
    }

    await Promise.allSettled(emailTasks);
  } catch (error: any) {
    console.error("[Email Service Critical Error]:", error?.message || error);
  }
}

// Names and addresses are typed by customers, so they must not be treated as HTML
const escapeHtml = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendOrderConfirmationEmails({
  orderId,
  userEmail,
  userName = "Valued Customer",
  userPhone = "N/A",
  productNames = [],
  quantity = [],
  grandTotal,
  address = "",
  city = "",
  state = "",
  pin = "",
  createdDate,
  isCod = false,
}: SendConfirmationEmailsParams) {
  try {
    const transporter = createSmtpTransporter();
    const fromAddress = process.env.ADMIN_EMAIL || "no-reply@shopmarkline.in";
    const adminEmail = process.env.ADMIN_EMAIL;

    const details = {
      orderId,
      userName: escapeHtml(userName),
      productNames: productNames.map(escapeHtml),
      quantity,
      grandTotal,
      address: escapeHtml(address),
      city: escapeHtml(city),
      state: escapeHtml(state),
      pin: escapeHtml(pin),
      isCod,
    };

    const emailTasks: Promise<any>[] = [];

    // 1. Send Email to Customer
    if (userEmail && userEmail.trim()) {
      const userTemplate = getUserConfirmationEmailTemplate({ ...details, createdDate });

      emailTasks.push(
        transporter.sendMail({
          from: `"Markline" <${fromAddress}>`,
          to: userEmail.trim(),
          subject: userTemplate.subject,
          html: userTemplate.html,
        }).then(() => {
          console.log(`[Email Service] Order confirmation email sent to customer ${userEmail}`);
        }).catch((err) => {
          console.error(`[Email Service Error] Failed to send confirmation email to ${userEmail}:`, err?.message || err);
        })
      );
    }

    // 2. Send Email to Admin
    if (adminEmail && adminEmail.trim()) {
      const adminTemplate = getAdminConfirmationEmailTemplate({
        ...details,
        userEmail: escapeHtml(userEmail || "N/A"),
        userPhone: escapeHtml(userPhone),
      });

      emailTasks.push(
        transporter.sendMail({
          from: `"Markline Orders" <${fromAddress}>`,
          to: adminEmail.trim(),
          subject: adminTemplate.subject,
          html: adminTemplate.html,
        }).then(() => {
          console.log(`[Email Service] New order confirmation alert sent to admin ${adminEmail}`);
        }).catch((err) => {
          console.error(`[Email Service Error] Failed to send admin new order alert to ${adminEmail}:`, err?.message || err);
        })
      );
    }

    await Promise.allSettled(emailTasks);
  } catch (error: any) {
    console.error("[Email Service Order Confirmation Error]:", error?.message || error);
  }
}

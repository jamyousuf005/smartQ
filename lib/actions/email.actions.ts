'use server';

import { resend } from '@/lib/resend';

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

export async function sendEmail({ to, subject, html, text }: SendEmailParams) {
  try {
    const from = process.env.RESEND_FROM_EMAIL || 'SmartQ <team@jamyousuf.me>';

    const response = await resend.emails.send({
      from,
      to,
      subject,
      html,
      text: text || '',
    });

    if (response.error) {
      console.error('Resend email error:', response.error);
      return { success: false, error: response.error.message };
    }

    return { success: true, data: response.data };
  } catch (error: any) {
    console.error('Failed to send email:', error);
    return { success: false, error: error?.message || 'Failed to send email' };
  }
}

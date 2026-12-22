import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase.ts';

export interface EmailDispatchParams {
  notificationId?: string;
  recipientUid: string;
  recipientEmail?: string;
  subject: string;
  body: string;
  eventType: string;
}

export interface EmailDispatchResult {
  deliveryStatus: 'sent' | 'queued_no_provider' | 'failed';
  providerMessage: string;
}

export async function dispatchEmailNotification(params: EmailDispatchParams): Promise<EmailDispatchResult> {
  const sender = auth.currentUser;
  if (!sender) {
    return { deliveryStatus: 'queued_no_provider', providerMessage: 'Not signed in.' };
  }

  let deliveryStatus: 'sent' | 'queued_no_provider' | 'failed' = 'queued_no_provider';
  let providerMessage = 'Saved in-app notification.';

  try {
    const token = await sender.getIdToken();
    const res = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: (params.recipientEmail || '').trim(),
        subject: params.subject,
        body: params.body,
        eventType: params.eventType,
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as { deliveryStatus?: string; providerMessage?: string };
      if (json.deliveryStatus === 'sent' || json.deliveryStatus === 'queued_no_provider' || json.deliveryStatus === 'failed') {
        deliveryStatus = json.deliveryStatus;
      }
      if (json.providerMessage) providerMessage = json.providerMessage;
    } else if (res.ok) {
      deliveryStatus = 'queued_no_provider';
      providerMessage = 'Saved in-app notification (email API unavailable on static host).';
    } else {
      deliveryStatus = 'queued_no_provider';
      providerMessage = `Saved in-app notification (email endpoint returned HTTP ${res.status}).`;
    }
  } catch (err: unknown) {
    deliveryStatus = 'failed';
    providerMessage = err instanceof Error ? err.message : 'Network error calling email route.';
  }

  // Record honest audit log in Firestore (non-blocking)
  try {
    const logId = `elog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const payload: Record<string, unknown> = {
      id: logId,
      senderUid: sender.uid,
      recipientUid: params.recipientUid,
      subject: params.subject.slice(0, 200),
      eventType: params.eventType.slice(0, 80),
      status: deliveryStatus,
      providerMessage: providerMessage.slice(0, 500),
      createdAt: serverTimestamp(),
    };
    if (params.notificationId) payload.notificationId = params.notificationId;
    if (params.recipientEmail && params.recipientEmail.trim()) {
      payload.recipientEmail = params.recipientEmail.trim().slice(0, 180);
    }
    await setDoc(doc(db, 'email_logs', logId), payload);
  } catch {
    // Do not block the primary user action if audit log write fails
  }

  return { deliveryStatus, providerMessage };
}

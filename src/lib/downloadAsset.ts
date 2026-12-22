import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase.ts';

function triggerBlobDownload(blob: Blob, fileName: string) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}

function base64ToBlob(base64Data: string, mimeType: string): Blob {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function downloadStoredAsset(params: {
  url: string;
  fileName: string;
  mimeType?: string;
}): Promise<boolean> {
  const { url, fileName, mimeType } = params;
  if (!url) return false;

  // Try direct HTTP endpoint first
  try {
    const fetchUrl = url.startsWith('/api/pdf/') ? `${url}?download=1` : url;
    const res = await fetch(fetchUrl);
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) {
        const blob = await res.blob();
        triggerBlobDownload(blob, fileName);
        return true;
      }
    }
  } catch {
    // Fall back to authenticated Firestore read
  }

  // Firestore fallback for /api/pdf/{id} and /api/media/{id}
  if (url.startsWith('/api/pdf/')) {
    const pdfId = url.slice('/api/pdf/'.length).split('?')[0];
    if (pdfId) {
      const snap = await getDoc(doc(db, 'pdf_assets', pdfId));
      if (snap.exists()) {
        const data = snap.data() as { base64Data?: string; mimeType?: string; isActive?: boolean };
        if (data.isActive !== false && data.base64Data) {
          triggerBlobDownload(base64ToBlob(data.base64Data, data.mimeType || 'application/pdf'), fileName);
          return true;
        }
      }
    }
    return false;
  }

  if (url.startsWith('/api/media/')) {
    const mediaId = url.slice('/api/media/'.length).split('?')[0];
    if (mediaId) {
      const snap = await getDoc(doc(db, 'media_assets', mediaId));
      if (snap.exists()) {
        const data = snap.data() as { base64Data?: string; mimeType?: string; isActive?: boolean };
        if (data.isActive !== false && data.base64Data) {
          triggerBlobDownload(base64ToBlob(data.base64Data, data.mimeType || mimeType || 'image/jpeg'), fileName);
          return true;
        }
      }
    }
    return false;
  }

  return false;
}

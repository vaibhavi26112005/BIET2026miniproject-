import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase.ts';

export interface UploadedImageItem {
  imageUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  provider: 'firestore' | 'local' | 'cloudinary';
}

const MAX_BINARY_BYTES = 660_000;
const MAX_BASE64_LEN = 900_000;

function makeMediaId(
  scope: 'businesses' | 'products' | 'job_seekers',
  imageType: 'logo' | 'shop' | 'product' | 'profile_photo' | 'certificate',
): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const tag =
    scope === 'businesses'
      ? imageType === 'logo'
        ? 'mlogo'
        : 'mbiz'
      : scope === 'job_seekers'
        ? imageType === 'certificate'
          ? 'mcert'
          : 'mprof'
        : 'mprod';
  return `${tag}_${Date.now().toString(36)}_${rand}`;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

function readFileAsBase64(file: File): Promise<{ base64Data: string; sizeBytes: number; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64Data = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64Data) {
        reject(new Error(`Could not read image "${file.name}".`));
        return;
      }
      const mimeType =
        file.type === 'image/jpg' ? 'image/jpeg' : file.type || 'image/jpeg';
      resolve({ base64Data, sizeBytes: file.size, mimeType });
    };
    reader.onerror = () => reject(new Error(`Failed to read image file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not decode image "${file.name}". Please choose a valid JPG, PNG, or WEBP file.`));
    };
    img.src = objectUrl;
  });
}

function canvasToBase64(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<{ base64Data: string; sizeBytes: number; mimeType: string }> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Image optimization failed in browser canvas.'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = res.indexOf(',');
          const base64Data = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
          if (!base64Data) {
            reject(new Error('Failed to encode optimized image.'));
            return;
          }
          resolve({
            base64Data,
            sizeBytes: blob.size,
            mimeType: blob.type || mimeType,
          });
        };
        reader.onerror = () => reject(new Error('Failed to encode optimized image bytes.'));
        reader.readAsDataURL(blob);
      },
      mimeType,
      quality,
    );
  });
}

async function optimizeImageForFirestore(
  file: File,
  imageType: 'logo' | 'shop' | 'product' | 'profile_photo' | 'certificate',
): Promise<{ base64Data: string; sizeBytes: number; mimeType: string; fileName: string }> {
  const normalizedInputMime =
    file.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.type.toLowerCase();
  const isAllowedDirect =
    ['image/jpeg', 'image/png', 'image/webp'].includes(normalizedInputMime) &&
    file.size > 0 &&
    file.size <= 450_000;

  // Preserve small PNG/WebP/JPEG originals untouched (great for crisp transparent logos)
  if (isAllowedDirect) {
    const direct = await readFileAsBase64(file);
    if (direct.base64Data.length <= MAX_BASE64_LEN && direct.sizeBytes <= MAX_BINARY_BYTES) {
      return {
        ...direct,
        fileName: (file.name || 'image.webp').slice(0, 200),
      };
    }
  }

  const img = await loadHtmlImage(file);
  const srcWidth = img.naturalWidth || img.width || 1000;
  const srcHeight = img.naturalHeight || img.height || 1000;

  const preferredDims =
    imageType === 'logo' || imageType === 'profile_photo' ? [640, 512, 384, 256] : [1280, 1024, 800, 640];
  const preferredQualities = [0.82, 0.74, 0.65, 0.55];
  const targetMimes =
    normalizedInputMime === 'image/png'
      ? ['image/webp', 'image/jpeg']
      : ['image/webp', 'image/jpeg'];

  for (const maxDim of preferredDims) {
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable for image compression.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of targetMimes) {
      for (const quality of preferredQualities) {
        try {
          const encoded = await canvasToBase64(canvas, mime, quality);
          if (
            encoded.sizeBytes > 0 &&
            encoded.sizeBytes <= MAX_BINARY_BYTES &&
            encoded.base64Data.length <= MAX_BASE64_LEN
          ) {
            return {
              ...encoded,
              fileName: (file.name || 'image.webp').slice(0, 200),
            };
          }
        } catch {
          // Try next MIME/quality
        }
      }
    }
  }

  throw new Error(
    `Image "${file.name}" is too large to compress below the cloud storage limit. Please try a smaller photo.`,
  );
}

async function saveFilesToFirestoreMedia(params: {
  scope: 'businesses' | 'products' | 'job_seekers';
  entityId: string;
  imageType: 'logo' | 'shop' | 'product' | 'profile_photo' | 'certificate';
  files: File[];
  onProgress?: (pct: number) => void;
}): Promise<UploadedImageItem[]> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to upload images.');
  if (params.files.length === 0) return [];

  const uploaded: UploadedImageItem[] = [];
  const total = params.files.length;

  for (let idx = 0; idx < total; idx++) {
    const file = params.files[idx];
    const basePct = Math.round((idx / total) * 100);
    if (params.onProgress) params.onProgress(Math.max(5, basePct + 10));

    const optimized = await optimizeImageForFirestore(file, params.imageType);
    if (params.onProgress) params.onProgress(Math.min(90, basePct + Math.round(50 / total)));

    const mediaId = makeMediaId(params.scope, params.imageType);
    await setDoc(doc(db, 'media_assets', mediaId), {
      id: mediaId,
      scope: params.scope,
      entityId: params.entityId,
      ownerId: user.uid,
      imageType: params.imageType,
      fileName: optimized.fileName,
      mimeType: optimized.mimeType,
      sizeBytes: optimized.sizeBytes,
      base64Data: optimized.base64Data,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    uploaded.push({
      imageUrl: `/api/media/${mediaId}`,
      fileName: optimized.fileName,
      mimeType: optimized.mimeType,
      sizeBytes: optimized.sizeBytes,
      provider: 'firestore',
    });

    if (params.onProgress) params.onProgress(Math.round(((idx + 1) / total) * 100));
  }

  return uploaded;
}

export async function uploadBusinessImageFiles(params: {
  businessId: string;
  imageType: 'logo' | 'shop';
  files: File[];
  onProgress?: (pct: number) => void;
}): Promise<UploadedImageItem[]> {
  return saveFilesToFirestoreMedia({
    scope: 'businesses',
    entityId: params.businessId,
    imageType: params.imageType,
    files: params.files,
    onProgress: params.onProgress,
  });
}

export async function uploadProductImageFiles(params: {
  productId: string;
  files: File[];
  onProgress?: (pct: number) => void;
}): Promise<UploadedImageItem[]> {
  return saveFilesToFirestoreMedia({
    scope: 'products',
    entityId: params.productId,
    imageType: 'product',
    files: params.files,
    onProgress: params.onProgress,
  });
}

export async function deleteUploadedImageFile(params: {
  scope: 'businesses' | 'products';
  entityId: string;
  imageId: string;
  imageUrl: string;
}): Promise<void> {
  if (!params.imageUrl) return;

  if (params.imageUrl.startsWith('/api/media/')) {
    const mediaId = params.imageUrl.slice('/api/media/'.length).split('?')[0];
    if (mediaId) {
      try {
        await deleteDoc(doc(db, 'media_assets', mediaId));
      } catch (err) {
        console.warn('Could not delete media asset doc (may already be removed):', err);
      }
    }
    try {
      const headers = await getAuthHeaders();
      await fetch(
        `/api/${params.scope}/${encodeURIComponent(params.entityId)}/images/${encodeURIComponent(params.imageId)}`,
        {
          method: 'DELETE',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ imageUrl: params.imageUrl }),
        },
      );
    } catch {
      // Cache eviction is best-effort
    }
    return;
  }

  // Legacy local disk uploads (/uploads/...): clean up if present, never fail if already gone
  if (params.imageUrl.startsWith('/uploads/')) {
    try {
      const headers = await getAuthHeaders();
      await fetch(
        `/api/${params.scope}/${encodeURIComponent(params.entityId)}/images/${encodeURIComponent(params.imageId)}`,
        {
          method: 'DELETE',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ imageUrl: params.imageUrl }),
        },
      );
    } catch {
      // Safe to ignore missing legacy files
    }
  }
}

export interface UploadedPdfItem {
  pdfId: string;
  pdfUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const MAX_PDF_BINARY_BYTES = 650_000;
const MAX_PDF_BASE64_LEN = 900_000;

export function validatePdfFile(file: File): string | null {
  const nameLower = (file.name || '').toLowerCase();
  const typeLower = (file.type || '').toLowerCase();
  if (!nameLower.endsWith('.pdf') && typeLower !== 'application/pdf') {
    return `"${file.name}" is not a PDF document. Only .pdf files are allowed.`;
  }
  if (typeLower && typeLower !== 'application/pdf') {
    return `"${file.name}" has unsupported MIME type (${file.type}). Upload a valid PDF file.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" appears to be empty.`;
  }
  if (file.size > MAX_PDF_BINARY_BYTES) {
    return `"${file.name}" is ${(file.size / 1024).toFixed(0)} KB. Maximum allowed PDF size for permanent cloud storage is 650 KB — please compress or export a lighter PDF.`;
  }
  return null;
}

export async function uploadOpportunityPdfFile(params: {
  businessId: string;
  file: File;
  visibility: 'public' | 'connected_only';
  onProgress?: (pct: number) => void;
}): Promise<UploadedPdfItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to upload a PDF proposal.');
  const validationErr = validatePdfFile(params.file);
  if (validationErr) throw new Error(validationErr);

  if (params.onProgress) params.onProgress(15);

  const encoded = await readFileAsBase64(params.file);
  if (encoded.base64Data.length > MAX_PDF_BASE64_LEN || encoded.sizeBytes > MAX_PDF_BINARY_BYTES) {
    throw new Error('PDF exceeds permanent cloud storage size limit (650 KB). Please compress and retry.');
  }

  // Verify %PDF- header signature in browser
  const head = atob(encoded.base64Data.slice(0, 12));
  if (!head.startsWith('%PDF-')) {
    throw new Error(`"${params.file.name}" is not a valid PDF document (invalid file header).`);
  }

  if (params.onProgress) params.onProgress(55);

  const rand = Math.random().toString(36).slice(2, 10);
  const pdfId = `pdf_${Date.now().toString(36)}_${rand}`;
  const cleanName = (params.file.name || 'proposal.pdf').replace(/[^\w.\- ()]/g, '_').slice(0, 200);

  await setDoc(doc(db, 'pdf_assets', pdfId), {
    id: pdfId,
    businessId: params.businessId,
    ownerId: user.uid,
    fileName: cleanName,
    mimeType: 'application/pdf',
    sizeBytes: encoded.sizeBytes,
    visibility: params.visibility,
    base64Data: encoded.base64Data,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.onProgress) params.onProgress(100);

  return {
    pdfId,
    pdfUrl: `/api/pdf/${pdfId}`,
    fileName: cleanName,
    mimeType: 'application/pdf',
    sizeBytes: encoded.sizeBytes,
  };
}

export async function deleteUploadedPdfFile(pdfUrl?: string): Promise<void> {
  if (!pdfUrl || !pdfUrl.startsWith('/api/pdf/')) return;
  const pdfId = pdfUrl.slice('/api/pdf/'.length).split('?')[0];
  if (!pdfId) return;
  try {
    await deleteDoc(doc(db, 'pdf_assets', pdfId));
  } catch (err) {
    console.warn('Could not delete PDF asset doc (may already be removed):', err);
  }
}

export async function uploadProfilePhotoFile(file: File, onProgress?: (pct: number) => void): Promise<UploadedImageItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to upload a profile photo.');
  const ext = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const okMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime);
  const okExt = /\.(jpg|jpeg|png|webp)$/.test(ext);
  if (!okMime && !okExt) {
    throw new Error('Only JPG, JPEG, PNG, and WEBP images are supported for profile photos.');
  }
  const uploaded = await saveFilesToFirestoreMedia({
    scope: 'job_seekers',
    entityId: `profile_${user.uid.slice(0, 24)}`,
    imageType: 'profile_photo',
    files: [file],
    onProgress,
  });
  return uploaded[0];
}

export async function deleteMediaAssetByUrl(url?: string): Promise<void> {
  if (!url) return;
  if (url.startsWith('/api/media/')) {
    const mediaId = url.slice('/api/media/'.length).split('?')[0];
    if (!mediaId) return;
    try {
      await deleteDoc(doc(db, 'media_assets', mediaId));
    } catch (err) {
      console.warn('Could not delete media asset doc:', err);
    }
  } else if (url.startsWith('/api/pdf/')) {
    await deleteUploadedPdfFile(url);
  }
}

export interface UploadedCertificateResult {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'image';
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
}

export function validateCertificateFile(file: File): string | null {
  const nameLower = (file.name || '').toLowerCase();
  const typeLower = (file.type || '').toLowerCase();
  const isPdf = nameLower.endsWith('.pdf') || typeLower === 'application/pdf';
  const isImg =
    /\.(png|jpg|jpeg)$/.test(nameLower) ||
    ['image/png', 'image/jpeg', 'image/jpg'].includes(typeLower);
  if (!isPdf && !isImg) {
    return `"${file.name}" is not supported. Upload PDF, PNG, JPG, or JPEG files only.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" appears to be empty.`;
  }
  if (isPdf) {
    return validatePdfFile(file);
  }
  if (file.size > 5 * 1024 * 1024) {
    return `"${file.name}" exceeds the 5 MB image limit.`;
  }
  return null;
}

export async function uploadCertificateFile(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<UploadedCertificateResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to upload certificates.');
  const validationErr = validateCertificateFile(file);
  if (validationErr) throw new Error(validationErr);

  const nameLower = (file.name || '').toLowerCase();
  const typeLower = (file.type || '').toLowerCase();
  const isPdf = nameLower.endsWith('.pdf') || typeLower === 'application/pdf';
  const uploadedAt = new Date().toISOString();

  if (isPdf) {
    if (onProgress) onProgress(15);
    const encoded = await readFileAsBase64(file);
    if (encoded.base64Data.length > MAX_PDF_BASE64_LEN || encoded.sizeBytes > MAX_PDF_BINARY_BYTES) {
      throw new Error('PDF exceeds permanent cloud storage size limit (650 KB). Please compress and retry.');
    }
    const head = atob(encoded.base64Data.slice(0, 12));
    if (!head.startsWith('%PDF-')) {
      throw new Error(`"${file.name}" is not a valid PDF document.`);
    }
    if (onProgress) onProgress(55);
    const rand = Math.random().toString(36).slice(2, 10);
    const pdfId = `certpdf_${Date.now().toString(36)}_${rand}`;
    const cleanName = (file.name || 'certificate.pdf').replace(/[^\w.\- ()]/g, '_').slice(0, 200);
    await setDoc(doc(db, 'pdf_assets', pdfId), {
      id: pdfId,
      businessId: `cert_${user.uid.slice(0, 24)}`,
      ownerId: user.uid,
      fileName: cleanName,
      mimeType: 'application/pdf',
      sizeBytes: encoded.sizeBytes,
      visibility: 'connected_only',
      base64Data: encoded.base64Data,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (onProgress) onProgress(100);
    return {
      id: pdfId,
      fileName: cleanName,
      fileType: 'pdf',
      mimeType: 'application/pdf',
      sizeBytes: encoded.sizeBytes,
      url: `/api/pdf/${pdfId}`,
      uploadedAt,
    };
  }

  // Image certificate (PNG/JPG/JPEG)
  const items = await saveFilesToFirestoreMedia({
    scope: 'job_seekers',
    entityId: `cert_${user.uid.slice(0, 24)}`,
    imageType: 'certificate',
    files: [file],
    onProgress,
  });
  const saved = items[0];
  const certId = saved.imageUrl.slice('/api/media/'.length).split('?')[0] || `cert_${Date.now().toString(36)}`;
  return {
    id: certId,
    fileName: saved.fileName,
    fileType: 'image',
    mimeType: saved.mimeType,
    sizeBytes: saved.sizeBytes,
    url: saved.imageUrl,
    uploadedAt,
  };
}

export async function deleteCertificateFile(item: { url: string }): Promise<void> {
  await deleteMediaAssetByUrl(item.url);
}

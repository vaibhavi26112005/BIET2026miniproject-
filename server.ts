import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { fileURLToPath } from 'url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  analyzeUniversalCsvWithAI,
  computeComprehensiveBusinessAnalytics,
  computeCustomerDemandAnalytics,
  computeDemandForecast,
  computeInventoryInsights,
  computeSalesMetrics,
  generateGeminiNarrative,
  type ContactEventInput,
  type ExpenseInputRecord,
  type InventoryInputRecord,
  type ProductInputRecord,
  type SalesInputRecord,
  type SearchEventInput,
  type ViewEventInput,
} from './src/server/biztwinEngine.ts';
import {
  parseExpenseCsv,
  parseProductCostCsv,
  parseSalesCsv,
  type BizTwinCsvType,
} from './src/lib/biztwinCsv.ts';
import {
  buildHeuristicColumnAnalysis,
  extractDataWithMapping,
  extractUniversalCsvTable,
  type CanonicalField,
  type ColumnMapping,
  type UniversalDatasetType,
} from './src/lib/biztwinUniversalCsv.ts';
import {
  normalizeText,
  searchAndRankProducts,
  tokenizeAndLemmatize,
} from './src/lib/searchNormalize.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
const firebaseConfig = JSON.parse(firebaseConfigRaw) as {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
};

if (getApps().length === 0) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const ADMIN_EMAIL = 'v9612466@gmail.com';
const UPLOAD_DIR = path.resolve(__dirname, 'uploads');
const BUSINESS_UPLOAD_DIR = path.join(UPLOAD_DIR, 'businesses');
const PRODUCT_UPLOAD_DIR = path.join(UPLOAD_DIR, 'products');

fs.mkdirSync(BUSINESS_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(PRODUCT_UPLOAD_DIR, { recursive: true });

interface AuthedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    isAdmin: boolean;
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authentication token.' });
    return;
  }
  try {
    const decoded = await getAuth().verifyIdToken(token);
    if (decoded.email && decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified email required to perform this action.' });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email || '',
      isAdmin: decoded.email === ADMIN_EMAIL,
    };
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.authUser?.isAdmin) {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per file

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(new Error('Only JPG, JPEG, PNG, and WEBP image files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function detectImageTypeByMagicBytes(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function sanitizePathSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned || 'item';
}

async function persistImageBuffer(params: {
  scope: 'businesses' | 'products';
  entityId: string;
  originalName: string;
  buffer: Buffer;
}) {
  const detected = detectImageTypeByMagicBytes(params.buffer);
  if (!detected) {
    throw new Error(`File "${params.originalName}" failed image signature verification. Only valid JPG, PNG, or WEBP images are permitted.`);
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const isRealCloudinaryConfig =
    Boolean(cloudName && apiKey && apiSecret) &&
    !cloudName!.startsWith('MY_') &&
    !apiKey!.startsWith('MY_') &&
    !apiSecret!.startsWith('MY_');

  if (isRealCloudinaryConfig) {
    try {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const folder = `bizconnect/${params.scope}/${sanitizePathSegment(params.entityId)}`;
      const sigPayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
      const signature = crypto.createHash('sha1').update(sigPayload).digest('hex');

      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(params.buffer)], { type: detected.mime }), params.originalName);
      form.append('api_key', apiKey!);
      form.append('timestamp', timestamp);
      form.append('folder', folder);
      form.append('signature', signature);

      const cloudRes = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName!)}/image/upload`, {
        method: 'POST',
        body: form,
      });
      const cloudJson = (await cloudRes.json()) as { secure_url?: string; error?: { message?: string } };
      if (cloudRes.ok && cloudJson.secure_url) {
        return {
          imageUrl: cloudJson.secure_url,
          fileName: params.originalName.slice(0, 200),
          mimeType: detected.mime,
          sizeBytes: params.buffer.length,
          provider: 'cloudinary' as const,
        };
      }
      console.warn('Cloudinary rejected upload; falling back to persistent local disk storage:', cloudJson.error?.message || cloudRes.status);
    } catch (cloudErr) {
      console.warn('Cloudinary upload unavailable; falling back to persistent local disk storage:', cloudErr);
    }
  }

  const safeId = sanitizePathSegment(params.entityId);
  const uniqueName = `${safeId}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
  const targetDir = params.scope === 'businesses' ? BUSINESS_UPLOAD_DIR : PRODUCT_UPLOAD_DIR;
  const fullPath = path.resolve(targetDir, uniqueName);
  if (!fullPath.startsWith(targetDir + path.sep)) {
    throw new Error('Invalid destination file path.');
  }
  await fs.promises.writeFile(fullPath, params.buffer);

  return {
    imageUrl: `/uploads/${params.scope}/${uniqueName}`,
    fileName: params.originalName.slice(0, 200),
    mimeType: detected.mime,
    sizeBytes: params.buffer.length,
    provider: 'local' as const,
  };
}

function safeRemoveLocalUpload(imageUrl: string): boolean {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return false;
  const rel = imageUrl.slice('/uploads/'.length);
  const resolved = path.resolve(UPLOAD_DIR, rel);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return false;
  }
  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
    return true;
  }
  return false;
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '5mb' }));

// Legacy local media route (returns 404 cleanly if ephemeral container file was cleared)
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: '30d',
    fallthrough: false,
  }),
);
app.use('/uploads', (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  res.status(404).json({ error: 'Legacy temporary image file not found. Please re-upload to store permanently.' });
});

// Permanent Firestore-backed media cache & proxy route (survives restarts, logouts, and Dev/Preview switches)
const MEDIA_CACHE_MAX = 120;
const mediaCache = new Map<string, { buf: Buffer; mime: string; etag: string }>();

function cacheMediaEntry(mediaId: string, entry: { buf: Buffer; mime: string; etag: string }) {
  if (mediaCache.has(mediaId)) {
    mediaCache.delete(mediaId);
  } else if (mediaCache.size >= MEDIA_CACHE_MAX) {
    const oldestKey = mediaCache.keys().next().value;
    if (oldestKey) mediaCache.delete(oldestKey);
  }
  mediaCache.set(mediaId, entry);
}

app.get('/api/media/:mediaId', async (req: Request, res: Response) => {
  const mediaId = String(req.params.mediaId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(mediaId)) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }

  const cached = mediaCache.get(mediaId);
  if (cached) {
    if (req.headers['if-none-match'] === cached.etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', cached.mime);
    res.setHeader('ETag', cached.etag);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(cached.buf);
    return;
  }

  try {
    const restUrl =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}` +
      `/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}` +
      `/documents/media_assets/${encodeURIComponent(mediaId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

    const docRes = await fetch(restUrl);
    if (docRes.status === 404 || docRes.status === 403) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    if (!docRes.ok) {
      res.status(502).json({ error: 'Failed to retrieve media asset.' });
      return;
    }

    const docJson = (await docRes.json()) as {
      fields?: {
        isActive?: { booleanValue?: boolean };
        mimeType?: { stringValue?: string };
        base64Data?: { stringValue?: string };
      };
    };

    const fields = docJson.fields;
    if (!fields || fields.isActive?.booleanValue === false || !fields.base64Data?.stringValue) {
      res.status(404).json({ error: 'Media asset unavailable.' });
      return;
    }

    const mime = fields.mimeType?.stringValue || 'image/webp';
    const buf = Buffer.from(fields.base64Data.stringValue, 'base64');
    if (buf.length === 0) {
      res.status(404).json({ error: 'Media payload empty.' });
      return;
    }

    const etag = `"${crypto.createHash('sha1').update(buf).digest('hex')}"`;
    cacheMediaEntry(mediaId, { buf, mime, etag });

    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (err) {
    console.error('Error serving /api/media asset:', err);
    res.status(500).json({ error: 'Error loading media asset.' });
  }
});

// Permanent Firestore-backed PDF proxy route for Investment Proposal PDFs
const PDF_CACHE_MAX = 40;
const pdfCache = new Map<string, { buf: Buffer; fileName: string; etag: string }>();

function cachePdfEntry(pdfId: string, entry: { buf: Buffer; fileName: string; etag: string }) {
  if (pdfCache.has(pdfId)) {
    pdfCache.delete(pdfId);
  } else if (pdfCache.size >= PDF_CACHE_MAX) {
    const oldestKey = pdfCache.keys().next().value;
    if (oldestKey) pdfCache.delete(oldestKey);
  }
  pdfCache.set(pdfId, entry);
}

app.get('/api/pdf/:pdfId', async (req: Request, res: Response) => {
  const pdfId = String(req.params.pdfId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(pdfId)) {
    res.status(400).json({ error: 'Invalid PDF ID.' });
    return;
  }

  const wantsDownload = req.query.download === '1' || req.query.download === 'true';

  const cached = pdfCache.get(pdfId);
  if (cached) {
    const safeName = cached.fileName.replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${wantsDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('ETag', cached.etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached.buf);
    return;
  }

  try {
    const restUrl =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}` +
      `/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}` +
      `/documents/pdf_assets/${encodeURIComponent(pdfId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

    const docRes = await fetch(restUrl);
    if (docRes.status === 404 || docRes.status === 403) {
      res.status(404).json({ error: 'PDF proposal not found or requires accepted connection.' });
      return;
    }
    if (!docRes.ok) {
      res.status(502).json({ error: 'Failed to retrieve PDF proposal.' });
      return;
    }

    const docJson = (await docRes.json()) as {
      fields?: {
        isActive?: { booleanValue?: boolean };
        visibility?: { stringValue?: string };
        fileName?: { stringValue?: string };
        base64Data?: { stringValue?: string };
      };
    };

    const fields = docJson.fields;
    if (!fields || fields.isActive?.booleanValue === false || !fields.base64Data?.stringValue) {
      res.status(404).json({ error: 'PDF proposal unavailable.' });
      return;
    }

    const fileName = (fields.fileName?.stringValue || 'investment-proposal.pdf').replace(/["\\\r\n]/g, '_');
    const buf = Buffer.from(fields.base64Data.stringValue, 'base64');
    if (buf.length < 5 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(404).json({ error: 'Stored PDF payload is invalid.' });
      return;
    }

    const etag = `"${crypto.createHash('sha1').update(buf).digest('hex')}"`;
    if (fields.visibility?.stringValue !== 'connected_only') {
      cachePdfEntry(pdfId, { buf, fileName, etag });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${wantsDownload ? 'attachment' : 'inline'}; filename="${fileName}"`);
    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', fields.visibility?.stringValue === 'connected_only' ? 'private, no-store' : 'public, max-age=86400');
    res.send(buf);
  } catch (err) {
    console.error('Error serving /api/pdf asset:', err);
    res.status(500).json({ error: 'Error loading PDF proposal.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'bizconnect-ai-server', currency: 'INR' });
});

// ---------- PERSISTENT IMAGE UPLOAD & DELETE ENDPOINTS ----------
async function handleBusinessImageUpload(req: AuthedRequest, res: Response) {
  try {
    const businessId = req.params.id;
    const files = (req.files as Express.Multer.File[]) || [];
    if (!businessId || files.length === 0) {
      res.status(400).json({ error: 'At least one JPG, JPEG, PNG, or WEBP image file is required.' });
      return;
    }
    const uploaded = [];
    for (const file of files) {
      const saved = await persistImageBuffer({
        scope: 'businesses',
        entityId: businessId,
        originalName: file.originalname,
        buffer: file.buffer,
      });
      uploaded.push(saved);
    }
    res.json({ ok: true, businessId, uploaded });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Business image upload failed.';
    res.status(400).json({ error: msg });
  }
}

async function handleProductImageUpload(req: AuthedRequest, res: Response) {
  try {
    const productId = req.params.id;
    const files = (req.files as Express.Multer.File[]) || [];
    if (!productId || files.length === 0) {
      res.status(400).json({ error: 'At least one JPG, JPEG, PNG, or WEBP image file is required.' });
      return;
    }
    const uploaded = [];
    for (const file of files) {
      const saved = await persistImageBuffer({
        scope: 'products',
        entityId: productId,
        originalName: file.originalname,
        buffer: file.buffer,
      });
      uploaded.push(saved);
    }
    res.json({ ok: true, productId, uploaded });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Product image upload failed.';
    res.status(400).json({ error: msg });
  }
}

app.post('/api/businesses/:id/images', requireAuth, uploadMiddleware.array('images', 10), handleBusinessImageUpload);
app.post('/businesses/:id/images', requireAuth, uploadMiddleware.array('images', 10), handleBusinessImageUpload);

app.post('/api/products/:id/images', requireAuth, uploadMiddleware.array('images', 10), handleProductImageUpload);
app.post('/products/:id/images', requireAuth, uploadMiddleware.array('images', 10), handleProductImageUpload);

function evictMediaCacheByUrl(imageUrl: string) {
  if (imageUrl.startsWith('/api/media/')) {
    const id = imageUrl.slice('/api/media/'.length).split('?')[0];
    if (id) mediaCache.delete(id);
  }
}

app.delete('/api/businesses/:id/images/:imageId', requireAuth, (req: AuthedRequest, res: Response) => {
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  evictMediaCacheByUrl(imageUrl);
  const removed = imageUrl ? safeRemoveLocalUpload(imageUrl) : false;
  res.json({ ok: true, businessId: req.params.id, imageId: req.params.imageId, fileRemoved: removed });
});
app.delete('/businesses/:id/images/:imageId', requireAuth, (req: AuthedRequest, res: Response) => {
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  evictMediaCacheByUrl(imageUrl);
  const removed = imageUrl ? safeRemoveLocalUpload(imageUrl) : false;
  res.json({ ok: true, businessId: req.params.id, imageId: req.params.imageId, fileRemoved: removed });
});

app.delete('/api/products/:id/images/:imageId', requireAuth, (req: AuthedRequest, res: Response) => {
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  evictMediaCacheByUrl(imageUrl);
  const removed = imageUrl ? safeRemoveLocalUpload(imageUrl) : false;
  res.json({ ok: true, productId: req.params.id, imageId: req.params.imageId, fileRemoved: removed });
});
app.delete('/products/:id/images/:imageId', requireAuth, (req: AuthedRequest, res: Response) => {
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  evictMediaCacheByUrl(imageUrl);
  const removed = imageUrl ? safeRemoveLocalUpload(imageUrl) : false;
  res.json({ ok: true, productId: req.params.id, imageId: req.params.imageId, fileRemoved: removed });
});

// Handle multer errors cleanly in JSON
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (err && (req.path.includes('/images') || err instanceof multer.MulterError)) {
    const msg = err instanceof Error ? err.message : 'File upload error.';
    res.status(400).json({ error: msg });
    return;
  }
  next(err);
});

// ---------- PRODUCT SEARCH & ANALYTICS API ----------
app.post('/api/products/search', (req, res) => {
  const products: Array<ProductInputRecord & { description?: string; businessLocation?: string }> = Array.isArray(req.body?.products)
    ? req.body.products
    : [];
  const keyword = typeof req.body?.q === 'string' ? req.body.q : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'All';
  const location = typeof req.body?.location === 'string' ? req.body.location : '';
  const minPrice = Number(req.body?.minPrice);
  const maxPrice = Number(req.body?.maxPrice);
  const sortRaw = typeof req.body?.sort === 'string' ? req.body.sort : 'relevance';
  const sort = (['relevance', 'price_asc', 'price_desc', 'rating'] as const).includes(
    sortRaw as 'relevance' | 'price_asc' | 'price_desc' | 'rating',
  )
    ? (sortRaw as 'relevance' | 'price_asc' | 'price_desc' | 'rating')
    : 'relevance';

  const result = searchAndRankProducts({
    products: products.map((p) => ({
      ...p,
      description: typeof p.description === 'string' ? p.description : '',
      businessLocation: typeof p.businessLocation === 'string' ? p.businessLocation : '',
    })),
    q: keyword,
    category,
    location,
    minPrice: Number.isNaN(minPrice) ? null : minPrice,
    maxPrice: Number.isNaN(maxPrice) ? null : maxPrice,
    sort,
  });

  res.json(result);
});

app.post('/api/analytics/product-search', requireAuth, (req: AuthedRequest, res: Response) => {
  const keyword = typeof req.body?.searchKeyword === 'string' ? req.body.searchKeyword.trim() : '';
  if (!keyword) {
    res.status(400).json({ error: 'searchKeyword is required.' });
    return;
  }
  const normalized = normalizeText(keyword);
  const { lemmas } = tokenizeAndLemmatize(normalized);
  res.json({
    ok: true,
    validated: {
      searchKeyword: keyword.slice(0, 200),
      normalizedKeyword: (lemmas.join(' ') || normalized || keyword.toLowerCase()).slice(0, 200),
      searchedDate: new Date().toISOString().slice(0, 10),
    },
  });
});

app.post('/api/analytics/product-view', requireAuth, (req: AuthedRequest, res: Response) => {
  const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
  if (!productId) {
    res.status(400).json({ error: 'productId is required.' });
    return;
  }
  res.json({
    ok: true,
    validated: {
      productId,
      viewedDate: new Date().toISOString().slice(0, 10),
    },
  });
});

app.post('/api/analytics/product-contact', requireAuth, (req: AuthedRequest, res: Response) => {
  const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
  if (!productId) {
    res.status(400).json({ error: 'productId is required.' });
    return;
  }
  res.json({
    ok: true,
    validated: {
      productId,
      actionDate: new Date().toISOString().slice(0, 10),
    },
  });
});

// ---------- BIZTWIN AI & CUSTOMER DEMAND ENDPOINTS ----------
app.post('/api/ai/sales-analysis', async (req, res) => {
  try {
    const businessName = typeof req.body?.businessName === 'string' && req.body.businessName.trim() ? req.body.businessName.trim() : 'Your Business';
    const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];
    const expenseRecords: ExpenseInputRecord[] = Array.isArray(req.body?.expenseRecords) ? req.body.expenseRecords : [];

    const metrics = computeSalesMetrics(salesRecords, expenseRecords);
    if (salesRecords.length === 0) {
      res.json({
        metrics,
        insufficientData: true,
        message: 'No sales records found yet. Enter sales entries or upload a sales CSV to run BizTwin AI Sales Analysis.',
        aiNarrative: null,
      });
      return;
    }

    const aiNarrative = await generateGeminiNarrative('sales-analysis', businessName, metrics);
    res.json({
      metrics,
      insufficientData: !metrics.sufficientData,
      message: metrics.sufficientData
        ? 'Analysis generated from your recorded sales and expense dataset (INR).'
        : 'Limited data available (fewer than 3 records). Add more sales entries for deeper trend accuracy.',
      aiNarrative,
    });
  } catch (err: unknown) {
    console.error('Sales analysis error:', err);
    const message = err instanceof Error ? err.message : 'Failed to run sales analysis.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/demand-forecast', async (req, res) => {
  try {
    const businessName = typeof req.body?.businessName === 'string' && req.body.businessName.trim() ? req.body.businessName.trim() : 'Your Business';
    const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];

    const forecast = computeDemandForecast(salesRecords);
    if (!forecast.sufficientData) {
      res.json({
        forecast,
        insufficientData: true,
        message: forecast.message,
        aiNarrative: null,
      });
      return;
    }

    const aiNarrative = await generateGeminiNarrative('demand-forecast', businessName, forecast);
    res.json({
      forecast,
      insufficientData: false,
      message: 'Demand forecast computed using linear trend regression on your historical sales dates.',
      aiNarrative,
    });
  } catch (err: unknown) {
    console.error('Demand forecast error:', err);
    const message = err instanceof Error ? err.message : 'Failed to run demand forecast.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/inventory-insights', async (req, res) => {
  try {
    const businessName = typeof req.body?.businessName === 'string' && req.body.businessName.trim() ? req.body.businessName.trim() : 'Your Business';
    const inventoryRecords: InventoryInputRecord[] = Array.isArray(req.body?.inventoryRecords) ? req.body.inventoryRecords : [];
    const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];

    const insights = computeInventoryInsights(inventoryRecords, salesRecords);
    if (!insights.sufficientData) {
      res.json({
        insights,
        insufficientData: true,
        message: insights.message,
        aiNarrative: null,
      });
      return;
    }

    const aiNarrative = await generateGeminiNarrative('inventory-insights', businessName, insights);
    res.json({
      insights,
      insufficientData: false,
      message: 'Inventory health analyzed against your recorded stock thresholds and sales velocity.',
      aiNarrative,
    });
  } catch (err: unknown) {
    console.error('Inventory insights error:', err);
    const message = err instanceof Error ? err.message : 'Failed to run inventory insights.';
    res.status(500).json({ error: message });
  }
});

function buildDemandAnalyticsFromBody(req: Request) {
  const products: ProductInputRecord[] = Array.isArray(req.body?.products) ? req.body.products : [];
  const searchEvents: SearchEventInput[] = Array.isArray(req.body?.searchEvents) ? req.body.searchEvents : [];
  const viewEvents: ViewEventInput[] = Array.isArray(req.body?.viewEvents) ? req.body.viewEvents : [];
  const contactEvents: ContactEventInput[] = Array.isArray(req.body?.contactEvents) ? req.body.contactEvents : [];
  const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];
  const inventoryRecords: InventoryInputRecord[] = Array.isArray(req.body?.inventoryRecords) ? req.body.inventoryRecords : [];
  const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : undefined;
  const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate.trim() : undefined;

  return computeCustomerDemandAnalytics({
    products,
    searchEvents,
    viewEvents,
    contactEvents,
    salesRecords,
    inventoryRecords,
    startDate,
    endDate,
  });
}

app.post('/api/biztwin/customer-demand', async (req, res) => {
  try {
    const businessName = typeof req.body?.businessName === 'string' && req.body.businessName.trim() ? req.body.businessName.trim() : 'Your Business';
    const includeNarrative = Boolean(req.body?.includeNarrative);
    const demand = buildDemandAnalyticsFromBody(req);

    if (!includeNarrative || demand.summary.insufficientData) {
      res.json({ ...demand, aiNarrative: null });
      return;
    }

    const aiNarrative = await generateGeminiNarrative('customer-demand', businessName, {
      summary: demand.summary,
      mostSearched: demand.mostSearched.slice(0, 5),
      mostViewed: demand.mostViewed.slice(0, 5),
      highSearchLowSales: demand.highSearchLowSales.slice(0, 5),
      topKeywords: demand.topKeywords.slice(0, 6),
    });
    res.json({ ...demand, aiNarrative });
  } catch (err: unknown) {
    console.error('Customer demand analytics error:', err);
    const message = err instanceof Error ? err.message : 'Failed to compute customer demand analytics.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/biztwin/most-searched-products', (req, res) => {
  const demand = buildDemandAnalyticsFromBody(req);
  res.json({ mostSearched: demand.mostSearched, topKeywords: demand.topKeywords, summary: demand.summary });
});

app.post('/api/biztwin/product-view-analytics', (req, res) => {
  const demand = buildDemandAnalyticsFromBody(req);
  res.json({ mostViewed: demand.mostViewed, mostContacted: demand.mostContacted, summary: demand.summary });
});

app.post('/api/biztwin/demand-vs-sales', (req, res) => {
  const demand = buildDemandAnalyticsFromBody(req);
  res.json({
    whatCustomersWant: demand.whatCustomersWant,
    highSearchLowSales: demand.highSearchLowSales,
    demandVsSalesInsights: demand.demandVsSalesInsights,
  });
});

app.post('/api/biztwin/demand-trends', (req, res) => {
  const demand = buildDemandAnalyticsFromBody(req);
  res.json({
    increasingDemand: demand.increasingDemand,
    decliningDemand: demand.decliningDemand,
    dailySearchTrends: demand.dailySearchTrends,
    weeklySearchTrends: demand.weeklySearchTrends,
    monthlySearchTrends: demand.monthlySearchTrends,
  });
});

const csvMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const okMime =
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/csv' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.mimetype === 'text/plain' ||
      file.mimetype === 'application/octet-stream';
    if (ext === '.csv' || okMime) {
      cb(null, true);
    } else {
      cb(new Error('Only .csv files are supported for BizTwin AI import.'));
    }
  },
});

function parseJsonStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === 'string');
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }
  return [];
}

app.post('/api/biztwin/parse-csv', requireAuth, (req: AuthedRequest, res: Response) => {
  const handleParse = () => {
    try {
      const body = req.body ?? {};
      const csvTypeRaw = String(body.type || body.csvType || 'product_costs').trim().toLowerCase();
      const csvType: BizTwinCsvType =
        csvTypeRaw === 'sales' ? 'sales' : csvTypeRaw === 'expenses' || csvTypeRaw === 'expense' ? 'expenses' : 'product_costs';

      const file = (req as Request & { file?: Express.Multer.File }).file;
      let csvText = '';
      let fileName = typeof body.fileName === 'string' && body.fileName.trim() ? body.fileName.trim() : `${csvType}.csv`;

      if (file) {
        csvText = file.buffer.toString('utf8');
        fileName = file.originalname || fileName;
      } else if (typeof body.csvText === 'string') {
        csvText = body.csvText;
      } else {
        res.status(400).json({ error: 'Please attach a CSV file to parse.' });
        return;
      }

      if (!csvText.trim()) {
        res.status(400).json({ error: 'The uploaded CSV file is empty.' });
        return;
      }

      const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
      const defaultStoreName = typeof body.defaultStoreName === 'string' && body.defaultStoreName.trim()
        ? body.defaultStoreName.trim()
        : 'Store';

      if (csvType === 'product_costs') {
        const existingProductKeys = parseJsonStringArray(body.existingProductKeys);
        const result = parseProductCostCsv({
          csvText,
          fileName,
          defaultStoreName,
          existingProductKeys,
        });
        res.json({ ok: true, ...result });
        return;
      }

      if (csvType === 'sales') {
        const existingDedupeKeys = parseJsonStringArray(body.existingDedupeKeys);
        const result = parseSalesCsv({
          csvText,
          fileName,
          businessId,
          existingDedupeKeys,
        });
        res.json({ ok: true, ...result });
        return;
      }

      const existingDedupeKeys = parseJsonStringArray(body.existingDedupeKeys);
      const result = parseExpenseCsv({
        csvText,
        fileName,
        businessId,
        existingDedupeKeys,
      });
      res.json({ ok: true, ...result });
    } catch (err: unknown) {
      console.error('CSV parse error:', err);
      const message = err instanceof Error ? err.message : 'Failed to parse CSV file.';
      res.status(400).json({ error: message });
    }
  };

  if (req.is('multipart/form-data')) {
    csvMemoryUpload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'CSV upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      handleParse();
    });
    return;
  }

  handleParse();
});

app.post('/api/biztwin/analyze-universal-csv', requireAuth, (req: AuthedRequest, res: Response) => {
  const handleAnalyze = async () => {
    try {
      const body = req.body ?? {};
      const file = (req as Request & { file?: Express.Multer.File }).file;
      let csvText = '';
      let fileName = typeof body.fileName === 'string' && body.fileName.trim() ? body.fileName.trim() : 'business_data.csv';

      if (file) {
        csvText = file.buffer.toString('utf8');
        fileName = file.originalname || fileName;
      } else if (typeof body.csvText === 'string') {
        csvText = body.csvText;
      } else {
        res.status(400).json({ error: 'Please attach a CSV file to analyze.' });
        return;
      }

      if (!csvText.trim()) {
        res.status(400).json({ error: 'The uploaded CSV file is empty.' });
        return;
      }

      const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
      const defaultStoreName =
        typeof body.defaultStoreName === 'string' && body.defaultStoreName.trim()
          ? body.defaultStoreName.trim()
          : 'Store';

      const existingSalesDedupeKeys = parseJsonStringArray(body.existingSalesDedupeKeys);
      const existingExpenseDedupeKeys = parseJsonStringArray(body.existingExpenseDedupeKeys);
      const existingProductKeys = parseJsonStringArray(body.existingProductKeys);

      const { headers, rows, parseErrors } = extractUniversalCsvTable(csvText);
      if (headers.length === 0 || rows.length === 0) {
        res.status(400).json({
          error:
            parseErrors[0] ||
            'Could not find header columns and data rows in this CSV file.',
        });
        return;
      }

      const heuristic = buildHeuristicColumnAnalysis(headers, rows);

      // Parse manual override if user confirmed/adjusted column mapping in UI
      let mappingOverride: ColumnMapping | null = null;
      if (body.columnMappingOverride) {
        try {
          const parsedOverride =
            typeof body.columnMappingOverride === 'string'
              ? JSON.parse(body.columnMappingOverride)
              : body.columnMappingOverride;
          if (parsedOverride && typeof parsedOverride === 'object') {
            mappingOverride = {};
            const headerSet = new Set(headers);
            for (const [k, v] of Object.entries(parsedOverride as Record<string, unknown>)) {
              mappingOverride[k as CanonicalField] =
                typeof v === 'string' && headerSet.has(v) ? v : null;
            }
          }
        } catch {
          mappingOverride = null;
        }
      }

      const rawTypeOverride = typeof body.datasetTypeOverride === 'string' ? body.datasetTypeOverride.trim() : '';
      const validTypes: UniversalDatasetType[] = ['sales', 'expenses', 'product_costs', 'inventory', 'mixed', 'unknown'];
      const typeOverride = validTypes.includes(rawTypeOverride as UniversalDatasetType)
        ? (rawTypeOverride as UniversalDatasetType)
        : null;

      let finalMapping: ColumnMapping = heuristic.columnMapping;
      let finalDatasetType: UniversalDatasetType = heuristic.datasetType;
      let finalConfidence: 'high' | 'medium' | 'low' = heuristic.confidence;
      let finalUncertain: CanonicalField[] = heuristic.uncertainFields;
      let finalSummaryNote = heuristic.summaryNote;
      let mappingSource: 'ai' | 'heuristic' | 'manual_override' = 'heuristic';
      let aiNote: string | undefined;

      if (mappingOverride) {
        finalMapping = mappingOverride;
        finalDatasetType = typeOverride ?? heuristic.datasetType;
        finalConfidence = 'high';
        finalUncertain = [];
        mappingSource = 'manual_override';
        finalSummaryNote = `Using your confirmed column mapping (${finalDatasetType.replace('_', ' ')}).`;
      } else {
        const useAi = body.skipAi !== true && body.skipAi !== 'true';
        if (useAi && process.env.GEMINI_API_KEY) {
          try {
            const aiResult = await analyzeUniversalCsvWithAI({
              fileName,
              headers,
              columnProfiles: heuristic.columnProfiles.map((p) => ({
                header: p.header,
                sampleValues: p.sampleValues,
                numericRatio: p.numericRatio,
                dateRatio: p.dateRatio,
                currencyLikeRatio: p.currencyLikeRatio,
              })),
              sampleRows: rows.slice(0, 6),
            });
            const mappedCount = Object.values(aiResult.columnMapping).filter(Boolean).length;
            if (mappedCount > 0) {
              const profileByHeader = new Map(heuristic.columnProfiles.map((p) => [p.header, p]));
              const numericFields = new Set<CanonicalField>([
                'quantity',
                'unitPrice',
                'totalAmount',
                'costPrice',
                'expenseAmount',
                'availableStock',
                'minimumStockLevel',
                'reorderQuantity',
              ]);
              const validated: ColumnMapping = {};
              const usedHeaders = new Set<string>();
              for (const [rawKey, rawVal] of Object.entries(aiResult.columnMapping)) {
                const field = rawKey as CanonicalField;
                if (!rawVal || usedHeaders.has(rawVal)) {
                  validated[field] = null;
                  continue;
                }
                const prof = profileByHeader.get(rawVal);
                if (field === 'date' && prof && prof.nonEmptyCount > 0 && prof.dateRatio < 0.25) {
                  validated[field] = null;
                  continue;
                }
                if (numericFields.has(field) && prof && prof.nonEmptyCount > 0 && prof.numericRatio < 0.4) {
                  validated[field] = null;
                  continue;
                }
                validated[field] = rawVal;
                usedHeaders.add(rawVal);
              }
              // Fill critical unmapped fields from heuristic if header isn't already taken
              for (const key of ['date', 'paymentStatus', 'quantity'] as CanonicalField[]) {
                const fallbackCol = heuristic.columnMapping[key];
                if (!validated[key] && fallbackCol && !usedHeaders.has(fallbackCol)) {
                  validated[key] = fallbackCol;
                  usedHeaders.add(fallbackCol);
                }
              }
              finalMapping = validated;
              finalDatasetType = aiResult.datasetType;
              finalConfidence = aiResult.confidence;
              finalUncertain = aiResult.uncertainFields as CanonicalField[];
              finalSummaryNote = aiResult.summaryNote || heuristic.summaryNote;
              mappingSource = 'ai';
            } else {
              aiNote = 'AI could not confidently match columns; fell back to heuristic header matching.';
            }
          } catch (aiErr: unknown) {
            const msg = aiErr instanceof Error ? aiErr.message : 'AI mapping unavailable.';
            aiNote = `Smart column recognition used header heuristics (${msg.slice(0, 120)}). You can adjust any column below.`;
          }
        } else if (!process.env.GEMINI_API_KEY) {
          aiNote = 'Column recognition used automatic header & sample-value analysis. Review or adjust mappings if needed.';
        }
      }

      const result = extractDataWithMapping({
        fileName,
        headers,
        rows,
        columnProfiles: heuristic.columnProfiles,
        datasetType: finalDatasetType,
        columnMapping: finalMapping,
        confidence: finalConfidence,
        mappingSource,
        aiNote,
        summaryNote: finalSummaryNote,
        uncertainFields: finalUncertain,
        businessId,
        defaultStoreName,
        existingSalesDedupeKeys,
        existingExpenseDedupeKeys,
        existingProductKeys,
        parseWarnings: parseErrors,
      });

      res.json({ ok: true, ...result });
    } catch (err: unknown) {
      console.error('Universal CSV analyze error:', err);
      const message = err instanceof Error ? err.message : 'Failed to analyze CSV file.';
      res.status(400).json({ error: message });
    }
  };

  if (req.is('multipart/form-data')) {
    csvMemoryUpload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'CSV upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      void handleAnalyze();
    });
    return;
  }

  void handleAnalyze();
});

app.post('/api/biztwin/analytics', (req: Request, res: Response) => {
  try {
    const products: ProductInputRecord[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];
    const expenseRecords: ExpenseInputRecord[] = Array.isArray(req.body?.expenseRecords) ? req.body.expenseRecords : [];
    const inventoryRecords: InventoryInputRecord[] = Array.isArray(req.body?.inventoryRecords) ? req.body.inventoryRecords : [];
    const startDate = typeof req.body?.startDate === 'string' && req.body.startDate.trim() ? req.body.startDate.trim() : undefined;
    const endDate = typeof req.body?.endDate === 'string' && req.body.endDate.trim() ? req.body.endDate.trim() : undefined;

    const analytics = computeComprehensiveBusinessAnalytics({
      products,
      salesRecords,
      expenseRecords,
      inventoryRecords,
      startDate,
      endDate,
    });
    res.json({ ok: true, ...analytics });
  } catch (err: unknown) {
    console.error('Comprehensive analytics error:', err);
    const message = err instanceof Error ? err.message : 'Failed to compute business analytics.';
    res.status(500).json({ error: message });
  }
});

async function handleRecommendations(req: Request, res: Response) {
  try {
    const businessName = typeof req.body?.businessName === 'string' && req.body.businessName.trim() ? req.body.businessName.trim() : 'Your Business';
    const products: ProductInputRecord[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const salesRecords: SalesInputRecord[] = Array.isArray(req.body?.salesRecords) ? req.body.salesRecords : [];
    const expenseRecords: ExpenseInputRecord[] = Array.isArray(req.body?.expenseRecords) ? req.body.expenseRecords : [];
    const inventoryRecords: InventoryInputRecord[] = Array.isArray(req.body?.inventoryRecords) ? req.body.inventoryRecords : [];
    const startDate = typeof req.body?.startDate === 'string' && req.body.startDate.trim() ? req.body.startDate.trim() : undefined;
    const endDate = typeof req.body?.endDate === 'string' && req.body.endDate.trim() ? req.body.endDate.trim() : undefined;

    const salesMetrics = computeSalesMetrics(salesRecords, expenseRecords);
    const comprehensiveAnalytics = computeComprehensiveBusinessAnalytics({
      products,
      salesRecords,
      expenseRecords,
      inventoryRecords,
      startDate,
      endDate,
    });
    const forecast = computeDemandForecast(salesRecords);
    const inventory = computeInventoryInsights(inventoryRecords, salesRecords);
    const customerDemand = buildDemandAnalyticsFromBody(req);

    const hasDemandSignals = !customerDemand.summary.insufficientData;
    const hasProductCosts = comprehensiveAnalytics.productCostCatalog.totalProducts > 0;
    const hasExpenses = expenseRecords.length > 0;

    if (
      salesRecords.length === 0 &&
      !hasExpenses &&
      !hasProductCosts &&
      inventoryRecords.length === 0 &&
      !hasDemandSignals
    ) {
      res.json({
        insufficientData: true,
        message: 'Upload a Product Cost CSV, Sales CSV, Expense CSV, or gather customer product searches first so BizTwin AI can generate actionable insights.',
        salesMetrics,
        comprehensiveAnalytics,
        forecast,
        inventory,
        customerDemand,
        aiNarrative: null,
      });
      return;
    }

    const analysisKind =
      salesRecords.length === 0 && !hasExpenses && hasProductCosts
        ? 'product-cost-analysis'
        : 'business-recommendations';

    const fo = comprehensiveAnalytics.financialOverview;
    const combinedPayload = {
      currency: 'INR',
      dataScenario: comprehensiveAnalytics.dataScenario,
      dataReadiness: comprehensiveAnalytics.dataReadiness,
      financialOverviewCOGSvsOpEx: {
        totalRevenueINR: fo.revenueStatus === 'unavailable' ? null : fo.totalRevenue,
        revenueStatus: fo.revenueStatus,
        effectiveCOGS_INR: fo.cogsSource === 'none' ? null : fo.effectiveCOGS,
        cogsSource: fo.cogsSource,
        doubleCountPrevented: fo.doubleCountPrevented,
        grossProfitINR: fo.grossProfitStatus === 'unavailable' ? null : fo.grossProfit,
        grossProfitStatus: fo.grossProfitStatus,
        grossMarginPct: fo.grossProfitStatus === 'unavailable' ? null : fo.grossMarginPct,
        operatingExpensesINR: comprehensiveAnalytics.dataReadiness.hasExpenses ? fo.totalOperatingExpenses : null,
        totalExpensesCombinedINR: fo.expensesStatus === 'unavailable' ? null : fo.totalExpensesCombined,
        expensesStatus: fo.expensesStatus,
        netProfitINR: fo.netProfitStatus === 'unavailable' ? null : fo.netProfit,
        netProfitStatus: fo.netProfitStatus,
        netProfitMarginPct: fo.netProfitStatus === 'unavailable' ? null : fo.netProfitMarginPct,
        totalTransactions: fo.totalTransactions,
        totalUnitsSold: fo.totalUnitsSold,
        productsMissingCostCount: fo.productsMissingCostCount,
        hasPotentialRawMaterialOverlap: fo.hasPotentialRawMaterialOverlap,
      },
      productCostCatalogSummary: {
        totalProducts: comprehensiveAnalytics.productCostCatalog.totalProducts,
        totalSellingValueINR: comprehensiveAnalytics.productCostCatalog.totalSellingValueINR,
        totalEstimatedExpensesINR: comprehensiveAnalytics.productCostCatalog.totalEstimatedExpensesINR,
        averageProfitMarginPct: comprehensiveAnalytics.productCostCatalog.averageProfitMarginPct,
        highestProfitProduct: comprehensiveAnalytics.productCostCatalog.highestProfitProduct,
        lowestProfitProduct: comprehensiveAnalytics.productCostCatalog.lowestProfitProduct,
        negativeMarginProducts: comprehensiveAnalytics.productCostCatalog.negativeMarginProducts.slice(0, 5),
      },
      salesAnalytics: {
        bestSellingProduct: comprehensiveAnalytics.salesAnalytics.bestSellingProduct,
        lowestSellingProduct: comprehensiveAnalytics.salesAnalytics.lowestSellingProduct,
        salesGrowthPct: comprehensiveAnalytics.salesAnalytics.salesGrowthPct,
        topSoldProducts: comprehensiveAnalytics.salesAnalytics.productSales.slice(0, 6),
      },
      expenseAnalytics: {
        highestExpenseCategory: comprehensiveAnalytics.expenseAnalytics.highestExpenseCategory,
        categoryBreakdown: comprehensiveAnalytics.expenseAnalytics.categoryBreakdown.slice(0, 8),
      },
      demandForecast: forecast.sufficientData
        ? {
            overallTrend: forecast.overallTrend,
            productForecasts: forecast.productForecasts.slice(0, 5),
          }
        : { note: forecast.message },
      inventorySummary: {
        outOfStockCount: inventory.outOfStockItems.length,
        lowStockItems: inventory.lowStockItems.map((i) => ({ name: i.productName, stock: i.availableStock, min: i.minimumStockLevel, reorder: i.reorderQuantity })),
        slowMovingItems: inventory.slowMovingItems.map((i) => ({ name: i.productName, stock: i.availableStock, soldUnits: i.soldUnits })),
      },
      customerActivitySignals: {
        totalSearches: customerDemand.summary.totalSearches,
        totalProductViews: customerDemand.summary.totalViews,
        totalContactClicks: customerDemand.summary.totalContacts,
        uniqueCustomerSessions: customerDemand.summary.uniqueCustomerSessions,
        mostSearchedProducts: customerDemand.mostSearched.slice(0, 5),
        highSearchLowSales: customerDemand.highSearchLowSales.slice(0, 5),
        topUnmetKeywords: customerDemand.topKeywords.filter((k) => k.unmetDemand).slice(0, 4),
      },
    };

    const aiNarrative = await generateGeminiNarrative(analysisKind, businessName, combinedPayload);
    res.json({
      insufficientData: false,
      salesMetrics,
      comprehensiveAnalytics,
      forecast,
      inventory,
      customerDemand,
      aiNarrative,
    });
  } catch (err: unknown) {
    console.error('Business recommendations error:', err);
    const message = err instanceof Error ? err.message : 'Failed to generate business recommendations.';
    res.status(500).json({ error: message });
  }
}

app.post('/api/ai/business-recommendations', handleRecommendations);
app.post('/api/biztwin/business-recommendations', handleRecommendations);

// ---------- ADMIN DIRECTORY VALIDATION ENDPOINTS ----------
app.post('/api/admin/businesses', requireAdmin, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
  if (!name || !location) {
    res.status(400).json({ error: 'Business name and location are required.' });
    return;
  }
  res.json({ ok: true, adminEmail: req.authUser?.email, validated: true });
});

app.put('/api/admin/businesses/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  res.json({ ok: true, businessId: req.params.id, adminEmail: req.authUser?.email });
});

app.delete('/api/admin/businesses/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  res.json({ ok: true, businessId: req.params.id, mode: 'soft-delete-cascade' });
});

// ---------- EMAIL NOTIFICATION DISPATCH ENDPOINT ----------
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 180;
}

app.post('/api/notifications/email', requireAuth, async (req: AuthedRequest, res: Response) => {
  const recipientEmail = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 180) : '';
  const bodyText = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
  const eventType = typeof req.body?.eventType === 'string' ? req.body.eventType.trim().slice(0, 80) : 'notification';

  if (!subject || !bodyText) {
    res.status(400).json({ error: 'Email subject and body are required.' });
    return;
  }

  if (!recipientEmail || !isValidEmailAddress(recipientEmail)) {
    res.json({
      ok: true,
      deliveryStatus: 'queued_no_provider',
      providerMessage: 'Recipient email not available; saved as in-app notification only.',
    });
    return;
  }

  const emailFrom = (process.env.EMAIL_FROM || '').trim() || 'notifications@bizconnect-ai.local';
  const safeSubject = escapeHtml(subject);
  const safeBodyHtml = escapeHtml(bodyText).replace(/\n/g, '<br/>');
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
      <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#4f46e5;margin:0 0 8px;">BIZCONNECT AI</p>
      <h2 style="font-size:18px;margin:0 0 12px;color:#0f172a;">${safeSubject}</h2>
      <p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 20px;">${safeBodyHtml}</p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
      <p style="font-size:12px;color:#64748b;margin:0;">Event: ${escapeHtml(eventType)} · Sign in to your BIZCONNECT AI dashboard to respond.</p>
    </div>
  `.trim();

  // 1. Prefer Resend HTTPS API if configured
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey && process.env.EMAIL_FROM?.trim()) {
    try {
      const apiRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM.trim(),
          to: [recipientEmail],
          subject,
          text: bodyText,
          html,
        }),
      });
      if (!apiRes.ok) {
        const errText = await apiRes.text();
        console.error('Resend API error:', apiRes.status, errText);
        res.json({
          ok: true,
          deliveryStatus: 'failed',
          providerMessage: `Resend API rejected request (HTTP ${apiRes.status}).`,
        });
        return;
      }
      res.json({
        ok: true,
        deliveryStatus: 'sent',
        providerMessage: 'Sent via Resend email API.',
      });
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Resend request failed.';
      console.error('Resend dispatch error:', msg);
      res.json({
        ok: true,
        deliveryStatus: 'failed',
        providerMessage: msg.slice(0, 200),
      });
      return;
    }
  }

  // 2. Otherwise try SMTP via Nodemailer if configured
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');

  if (smtpHost && smtpUser && smtpPass && Number.isFinite(smtpPort) && smtpPort > 0) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: emailFrom,
        to: recipientEmail,
        subject,
        text: bodyText,
        html,
      });
      res.json({
        ok: true,
        deliveryStatus: 'sent',
        providerMessage: `Sent via SMTP (${smtpHost}).`,
      });
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
      console.error('SMTP dispatch error:', msg);
      res.json({
        ok: true,
        deliveryStatus: 'failed',
        providerMessage: msg.slice(0, 200),
      });
      return;
    }
  }

  // 3. Honest fallback when no provider credentials are set in environment
  res.json({
    ok: true,
    deliveryStatus: 'queued_no_provider',
    providerMessage: 'Email provider not configured (set RESEND_API_KEY + EMAIL_FROM or SMTP_HOST/USER/PASS). In-app notification delivered.',
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BIZCONNECT AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

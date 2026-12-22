import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  Download,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  History,
  Languages,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ApplicationStatus,
  BusinessImage,
  BusinessOpportunity,
  BusinessProfile,
  Connection,
  ConnectionRequest,
  ConnectionRequestStatus,
  CustomerOrder,
  EmailDeliveryLog,
  ExpenseRecord,
  InventoryRecord,
  InvestorProfile,
  Job,
  JobApplication,
  Message,
  OrderStatus,
  Product,
  ProductContactEvent,
  ProductImage,
  ProductSearchEvent,
  ProductViewEvent,
  SalesRecord,
  UserProfile,
} from '../../types/index.ts';
import {
  archiveBusinessCascade,
  createBusiness,
  createJob,
  createOpportunity,
  createProduct,
  deleteBusinessImageRecord,
  deleteConnectionRequest,
  deleteCustomerOrder,
  deleteJob,
  deleteJobApplication,
  deleteOpportunity,
  deleteProduct,
  deleteProductImageRecord,
  ensureConnectionAndSendMessage,
  formatRequestStatusLabel,
  listBusinessImages,
  listProductImages,
  respondToConnectionRequest,
  saveBusinessImageRecord,
  saveProductImageRecord,
  sendConnectionRequest,
  sendDirectMessage,
  setConnectionRequestCleared,
  setCustomerOrderCleared,
  setJobApplicationCleared,
  updateApplicationStatus,
  updateBusiness,
  updateCustomerOrderStatus,
  updateOpportunity,
  updateProduct,
} from '../../services/firestoreService.ts';
import {
  deleteUploadedImageFile,
  deleteUploadedPdfFile,
  uploadBusinessImageFiles,
  uploadOpportunityPdfFile,
  uploadProductImageFiles,
  validatePdfFile,
} from '../../lib/uploadClient.ts';
import { formatINR } from '../../lib/currency.ts';
import { downloadStoredAsset } from '../../lib/downloadAsset.ts';
import { SafeImage } from '../BrandLogo.tsx';
import { ImageUploader } from '../ImageUploader.tsx';
import { ImageLightbox, LandscapeImage16x9, type LightboxImageState } from '../ImageLightbox.tsx';
import { PdfViewerModal } from '../PdfViewerModal.tsx';
import { PlayNestCatalogImporter } from '../PlayNestCatalogImporter.tsx';
import { MissingProductImagesImporter } from '../MissingProductImagesImporter.tsx';
import { BizTwinAIModule } from './BizTwinAIModule.tsx';

function formatDateTime(val: unknown): string {
  if (!val) return 'Just now';
  if (typeof val === 'object' && val !== null) {
    const rec = val as { toDate?: () => Date; seconds?: number };
    if (typeof rec.toDate === 'function') {
      try {
        return rec.toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
      } catch {
        return '—';
      }
    }
    if (typeof rec.seconds === 'number') {
      return new Date(rec.seconds * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    }
  }
  return '—';
}

const APPLICATION_STATUS_OPTIONS: ApplicationStatus[] = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Accepted',
  'Rejected',
];

const REQUEST_STATUS_OPTIONS: ConnectionRequestStatus[] = [
  'pending_review',
  'accepted',
  'discussion',
  'confirmed',
  'rejected',
];

const ORDER_STATUS_OPTIONS: OrderStatus[] = [
  'Order Placed',
  'Accepted',
  'Preparing',
  'Ready for Pickup',
  'Out for Delivery',
  'Delivered',
  'Completed',
  'Cancelled',
];

function appStatusBadge(status: ApplicationStatus): string {
  switch (status) {
    case 'Selected':
    case 'Accepted':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Interview Scheduled':
      return 'bg-indigo-50 text-[#4F46E5] border-indigo-200';
    case 'Shortlisted':
      return 'bg-violet-50 text-[#5B21B6] border-violet-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}

function reqStatusBadge(status: ConnectionRequestStatus): string {
  switch (status) {
    case 'confirmed':
    case 'accepted':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'discussion':
      return 'bg-indigo-50 text-[#4F46E5] border-indigo-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}

function orderStatusBadge(status: OrderStatus): string {
  switch (status) {
    case 'Delivered':
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Preparing':
    case 'Ready for Pickup':
    case 'Out for Delivery':
    case 'Accepted':
      return 'bg-indigo-50 text-[#4F46E5] border-indigo-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}

type OwnerSubTab =
  | 'overview'
  | 'biztwin'
  | 'profile'
  | 'products'
  | 'jobs'
  | 'opportunities'
  | 'investor_requests'
  | 'orders'
  | 'network'
  | 'history';

interface BusinessOwnerDashboardProps {
  user: UserProfile;
  businesses: BusinessProfile[];
  products: Product[];
  jobs: Job[];
  applications: JobApplication[];
  opportunities: BusinessOpportunity[];
  investors: InvestorProfile[];
  incomingRequests: ConnectionRequest[];
  outgoingRequests: ConnectionRequest[];
  connections: Connection[];
  messages: Message[];
  orders: CustomerOrder[];
  emailLogs: EmailDeliveryLog[];
  requestedTab?: { tab: string; nonce: number } | null;
  salesRecords: SalesRecord[];
  expenseRecords: ExpenseRecord[];
  inventoryRecords: InventoryRecord[];
  searchEvents: ProductSearchEvent[];
  viewEvents: ProductViewEvent[];
  contactEvents: ProductContactEvent[];
  onRefresh: () => Promise<void>;
}

export function BusinessOwnerDashboard({
  user,
  businesses,
  products,
  jobs,
  applications,
  opportunities,
  investors,
  incomingRequests,
  outgoingRequests,
  connections,
  messages,
  orders,
  emailLogs,
  requestedTab,
  salesRecords,
  expenseRecords,
  inventoryRecords,
  searchEvents,
  viewEvents,
  contactEvents,
  onRefresh,
}: BusinessOwnerDashboardProps) {
  const [subTab, setSubTab] = useState<OwnerSubTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; fileName: string; title: string } | null>(null);
  const [reqFilter, setReqFilter] = useState<'active' | 'all' | 'history'>('active');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'applications' | 'investors' | 'orders' | 'emails'>('all');
  const [appActionModal, setAppActionModal] = useState<{
    app: JobApplication;
    status: ApplicationStatus;
    ownerResponse: string;
    interviewDate: string;
    interviewNote: string;
  } | null>(null);
  const [applicantProfileModal, setApplicantProfileModal] = useState<JobApplication | null>(null);
  const [reqActionModal, setReqActionModal] = useState<{
    req: ConnectionRequest;
    status: ConnectionRequestStatus;
    ownerResponse: string;
  } | null>(null);
  const [orderActionModal, setOrderActionModal] = useState<{
    order: CustomerOrder;
    status: OrderStatus;
    ownerResponse: string;
  } | null>(null);
  const [confirmClearModal, setConfirmClearModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'neutral' | 'danger';
    action: () => Promise<void>;
  } | null>(null);
  const [clearingBusy, setClearingBusy] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [quickMsgBusy, setQuickMsgBusy] = useState<string | null>(null);

  // Business Form & Image State
  const bizFormRef = useRef<HTMLFormElement>(null);
  const prodFormRef = useRef<HTMLFormElement>(null);
  const [editingBizId, setEditingBizId] = useState<string | null>(null);
  const [creatingNewBiz, setCreatingNewBiz] = useState(false);
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizForm, setBizForm] = useState({
    name: '',
    category: 'Food & Bakery',
    description: '',
    logoUrl: '',
    imageUrls: [] as string[],
    contactPhone: '',
    contactEmail: user.email,
    address: '',
    location: user.location || 'Bengaluru, KA',
    workingHours: 'Mon–Sat · 9:00 AM – 8:00 PM',
    website: '',
    socialLinks: '',
  });
  const [bizImageRecords, setBizImageRecords] = useState<BusinessImage[]>([]);
  const [pendingLogoFiles, setPendingLogoFiles] = useState<File[]>([]);
  const [pendingShopFiles, setPendingShopFiles] = useState<File[]>([]);
  const [uploadingBizImages, setUploadingBizImages] = useState(false);
  const [bizUploadProgress, setBizUploadProgress] = useState(0);
  const [confirmDeleteBiz, setConfirmDeleteBiz] = useState<BusinessProfile | null>(null);

  // Product Form & Image State
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [savingProd, setSavingProd] = useState(false);
  const [prodForm, setProdForm] = useState({
    businessId: businesses[0]?.id ?? '',
    name: '',
    description: '',
    category: 'Cakes & Pastries',
    price: '450',
    costPrice: '',
    stockQuantity: '15',
    availability: 'In Stock' as 'In Stock' | 'Low Stock' | 'Out of Stock',
    imageUrls: [] as string[],
  });
  const [prodImageRecords, setProdImageRecords] = useState<ProductImage[]>([]);
  const [pendingProdFiles, setPendingProdFiles] = useState<File[]>([]);
  const [uploadingProdImages, setUploadingProdImages] = useState(false);
  const [prodUploadProgress, setProdUploadProgress] = useState(0);

  // Job Form State
  const [jobForm, setJobForm] = useState({
    businessId: businesses[0]?.id ?? '',
    title: '',
    description: '',
    skills: 'Customer Service, Inventory Management',
    qualifications: '',
    experience: '1–3 years',
    salaryRange: '₹3,60,000 – ₹5,40,000 / yr',
    employmentType: 'Full-time' as Job['employmentType'],
    category: 'Operations',
    city: 'Bengaluru',
    state: 'Karnataka',
    location: user.location || 'Bengaluru, Karnataka',
    deadline: '2027-03-31',
  });

  // Opportunity Form & PDF State
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [editingOppId, setEditingOppId] = useState<string | null>(null);
  const [pendingOppPdf, setPendingOppPdf] = useState<File | null>(null);
  const [savingOpp, setSavingOpp] = useState(false);
  const [oppPdfProgress, setOppPdfProgress] = useState(0);
  const [oppForm, setOppForm] = useState({
    businessId: businesses[0]?.id ?? '',
    title: '',
    description: '',
    industry: 'Food & Bakery',
    requiredAmountINR: '2500000',
    fundingRequirement: '₹25,00,000',
    partnershipType: 'Equity Partner',
    pdfVisibility: 'public' as 'public' | 'connected_only',
    pdfUrl: '',
    pdfFileName: '',
    pdfSizeBytes: 0,
    contactDetails: user.email,
    confidentialNotes: '',
  });

  // Messaging state
  const [activeConnId, setActiveConnId] = useState<string>(connections[0]?.id ?? '');
  const [chatInput, setChatInput] = useState('');

  const myBusinesses = useMemo(() => businesses.filter((b) => b.ownerId === user.uid && !b.isDeleted), [businesses, user.uid]);
  const myProducts = useMemo(() => products.filter((p) => p.ownerId === user.uid && !p.isDeleted), [products, user.uid]);
  const myJobs = useMemo(() => jobs.filter((j) => j.ownerId === user.uid && !j.isDeleted), [jobs, user.uid]);
  const myOpportunities = useMemo(() => opportunities.filter((o) => o.ownerId === user.uid && !o.isDeleted), [opportunities, user.uid]);

  const totalViews = useMemo(() => myBusinesses.reduce((acc, b) => acc + (b.viewsCount || 0), 0), [myBusinesses]);
  const totalRevenue = useMemo(() => salesRecords.reduce((acc, s) => acc + (s.totalRevenue || 0), 0), [salesRecords]);

  const activeApplications = useMemo(
    () => applications.filter((a) => !a.ownerCleared),
    [applications],
  );
  const resolvedActiveApplications = useMemo(
    () => activeApplications.filter((a) => ['Selected', 'Accepted', 'Rejected'].includes(a.status)),
    [activeApplications],
  );
  const activeIncomingRequests = useMemo(
    () => incomingRequests.filter((r) => !r.ownerCleared),
    [incomingRequests],
  );
  const resolvedActiveRequests = useMemo(
    () => activeIncomingRequests.filter((r) => ['accepted', 'confirmed', 'rejected'].includes(r.status)),
    [activeIncomingRequests],
  );
  const activeOrdersList = useMemo(
    () => orders.filter((o) => !o.ownerCleared),
    [orders],
  );
  const completedActiveOrders = useMemo(
    () => activeOrdersList.filter((o) => ['Delivered', 'Completed', 'Cancelled'].includes(o.status)),
    [activeOrdersList],
  );

  const pendingAppsCount = useMemo(
    () => activeApplications.filter((a) => a.status === 'Submitted' || a.status === 'Under Review').length,
    [activeApplications],
  );
  const pendingReqCount = useMemo(
    () => activeIncomingRequests.filter((r) => r.status === 'pending' || r.status === 'pending_review').length,
    [activeIncomingRequests],
  );
  const activeOrdersCount = useMemo(
    () => activeOrdersList.filter((o) => !['Delivered', 'Completed', 'Cancelled'].includes(o.status)).length,
    [activeOrdersList],
  );

  // Sync activeConnId when new connections arrive in real time
  useEffect(() => {
    if (!activeConnId && connections.length > 0) {
      setActiveConnId(connections[0].id);
    }
  }, [activeConnId, connections]);

  // Honor external notification / shell navigation requests
  useEffect(() => {
    if (!requestedTab?.tab) return;
    const map: Record<string, OwnerSubTab> = {
      overview: 'overview',
      biztwin: 'biztwin',
      profile: 'profile',
      products: 'products',
      jobs: 'jobs',
      applications: 'jobs',
      opportunities: 'opportunities',
      investor_requests: 'investor_requests',
      requests: 'investor_requests',
      orders: 'orders',
      network: 'network',
      messages: 'network',
      notifications: 'network',
      history: 'history',
    };
    const next = map[requestedTab.tab];
    if (next) setSubTab(next);
  }, [requestedTab]);

  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  const resetBizForm = (asNew = false) => {
    setEditingBizId(null);
    setCreatingNewBiz(asNew);
    setBizImageRecords([]);
    setPendingLogoFiles([]);
    setPendingShopFiles([]);
    setBizForm({
      name: '',
      category: 'Food & Bakery',
      description: '',
      logoUrl: '',
      imageUrls: [],
      contactPhone: '',
      contactEmail: user.email,
      address: '',
      location: user.location || 'Bengaluru, KA',
      workingHours: 'Mon–Sat · 9:00 AM – 8:00 PM',
      website: '',
      socialLinks: '',
    });
  };

  const resetProdForm = () => {
    setEditingProdId(null);
    setProdImageRecords([]);
    setPendingProdFiles([]);
    setProdForm({
      businessId: myBusinesses[0]?.id ?? '',
      name: '',
      description: '',
      category: 'Cakes & Pastries',
      price: '450',
      costPrice: '',
      stockQuantity: '15',
      availability: 'In Stock',
      imageUrls: [],
    });
  };

  const startEditBusiness = async (biz: BusinessProfile, scroll = true) => {
    setCreatingNewBiz(false);
    setEditingBizId(biz.id);
    setPendingLogoFiles([]);
    setPendingShopFiles([]);
    setBizForm({
      name: biz.name,
      category: biz.category,
      description: biz.description,
      logoUrl: biz.logoUrl || '',
      imageUrls: biz.imageUrls || [],
      contactPhone: biz.contactPhone || '',
      contactEmail: biz.contactEmail || '',
      address: biz.address || '',
      location: biz.location,
      workingHours: biz.workingHours || '',
      website: biz.website || '',
      socialLinks: biz.socialLinks || '',
    });
    if (scroll) {
      bizFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const imgs = await listBusinessImages(biz.id);
    setBizImageRecords(imgs);
  };

  // Automatically load the owner's primary business profile when opening the Profile tab
  useEffect(() => {
    if (subTab === 'profile' && !editingBizId && !creatingNewBiz && myBusinesses.length > 0) {
      void startEditBusiness(myBusinesses[0], false);
    }
  }, [subTab, editingBizId, creatingNewBiz, myBusinesses]);

  const uploadAndPersistBizImages = async (
    businessId: string,
    imageType: 'logo' | 'shop',
    files: File[],
  ): Promise<string[]> => {
    if (files.length === 0) return [];
    setUploadingBizImages(true);
    setBizUploadProgress(5);
    try {
      const uploaded = await uploadBusinessImageFiles({
        businessId,
        imageType,
        files,
        onProgress: setBizUploadProgress,
      });
      const savedRecords: BusinessImage[] = [];
      for (const item of uploaded) {
        const recId = await saveBusinessImageRecord({
          businessId,
          ownerId: user.uid,
          imageType,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
        });
        savedRecords.push({
          id: recId,
          businessId,
          ownerId: user.uid,
          imageType,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          isActive: true,
        });
      }
      setBizImageRecords((prev) => [...prev, ...savedRecords]);
      return uploaded.map((u) => u.imageUrl);
    } finally {
      setUploadingBizImages(false);
      setBizUploadProgress(0);
    }
  };

  const handleDeleteExistingBizImage = async (imageType: 'logo' | 'shop', url: string) => {
    if (!editingBizId) return;
    const match = bizImageRecords.find((r) => r.imageUrl === url && r.imageType === imageType) ??
      bizImageRecords.find((r) => r.imageUrl === url);

    await deleteUploadedImageFile({
      scope: 'businesses',
      entityId: editingBizId,
      imageId: match?.id || 'file',
      imageUrl: url,
    });
    if (match) {
      await deleteBusinessImageRecord(match.id);
      setBizImageRecords((prev) => prev.filter((r) => r.id !== match.id));
    }

    if (imageType === 'logo') {
      await updateBusiness(editingBizId, { logoUrl: '' });
      setBizForm((prev) => ({ ...prev, logoUrl: '' }));
    } else {
      const nextImgs = bizForm.imageUrls.filter((u) => u !== url);
      await updateBusiness(editingBizId, { imageUrls: nextImgs });
      setBizForm((prev) => ({ ...prev, imageUrls: nextImgs }));
    }
    await onRefresh();
  };

  const handleReplaceExistingBizImage = async (imageType: 'logo' | 'shop', oldUrl: string, file: File) => {
    if (!editingBizId) return;
    const [newUrl] = await uploadAndPersistBizImages(editingBizId, imageType, [file]);
    if (!newUrl) return;

    const oldMatch = bizImageRecords.find((r) => r.imageUrl === oldUrl && r.imageType === imageType) ??
      bizImageRecords.find((r) => r.imageUrl === oldUrl);
    await deleteUploadedImageFile({
      scope: 'businesses',
      entityId: editingBizId,
      imageId: oldMatch?.id || 'file',
      imageUrl: oldUrl,
    });
    if (oldMatch) {
      await deleteBusinessImageRecord(oldMatch.id);
      setBizImageRecords((prev) => prev.filter((r) => r.id !== oldMatch.id));
    }

    if (imageType === 'logo') {
      await updateBusiness(editingBizId, { logoUrl: newUrl });
      setBizForm((prev) => ({ ...prev, logoUrl: newUrl }));
    } else {
      const nextImgs = bizForm.imageUrls.map((u) => (u === oldUrl ? newUrl : u));
      await updateBusiness(editingBizId, { imageUrls: nextImgs });
      setBizForm((prev) => ({ ...prev, imageUrls: nextImgs }));
    }
    await onRefresh();
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizForm.name.trim() || !bizForm.location.trim()) {
      notify('err', 'Business name and location are required.');
      return;
    }

    setSavingBiz(true);
    try {
      if (editingBizId) {
        // Save text fields permanently first so edits are never lost
        await updateBusiness(editingBizId, {
          name: bizForm.name.trim(),
          category: bizForm.category.trim(),
          description: bizForm.description.trim(),
          contactPhone: bizForm.contactPhone.trim(),
          contactEmail: bizForm.contactEmail.trim(),
          address: bizForm.address.trim(),
          location: bizForm.location.trim(),
          workingHours: bizForm.workingHours.trim(),
          website: bizForm.website.trim(),
          socialLinks: bizForm.socialLinks.trim(),
        });

        let nextLogo = bizForm.logoUrl;
        let nextShopUrls = [...bizForm.imageUrls];

        if (pendingLogoFiles.length > 0 || pendingShopFiles.length > 0) {
          if (pendingLogoFiles.length > 0) {
            const uploadedLogos = await uploadAndPersistBizImages(editingBizId, 'logo', pendingLogoFiles);
            if (uploadedLogos[0]) nextLogo = uploadedLogos[0];
          }
          if (pendingShopFiles.length > 0) {
            const uploadedShop = await uploadAndPersistBizImages(editingBizId, 'shop', pendingShopFiles);
            nextShopUrls = [...nextShopUrls, ...uploadedShop].slice(0, 10);
          }
          await updateBusiness(editingBizId, {
            logoUrl: nextLogo,
            imageUrls: nextShopUrls,
          });
          setBizForm((prev) => ({ ...prev, logoUrl: nextLogo, imageUrls: nextShopUrls }));
          setPendingLogoFiles([]);
          setPendingShopFiles([]);
        }

        await onRefresh();
        notify('ok', 'Business profile updated and saved permanently.');
      } else {
        const newBizId = await createBusiness({
          ownerId: user.uid,
          name: bizForm.name.trim(),
          category: bizForm.category.trim(),
          description: bizForm.description.trim(),
          logoUrl: '',
          imageUrls: [],
          contactPhone: bizForm.contactPhone.trim(),
          contactEmail: bizForm.contactEmail.trim(),
          address: bizForm.address.trim(),
          location: bizForm.location.trim(),
          workingHours: bizForm.workingHours.trim(),
          website: bizForm.website.trim(),
          socialLinks: bizForm.socialLinks.trim(),
          isSample: false,
        });

        let finalLogoUrl = '';
        let finalShopUrls: string[] = [];
        if (newBizId) {
          if (pendingLogoFiles.length > 0) {
            const uploadedLogos = await uploadAndPersistBizImages(newBizId, 'logo', pendingLogoFiles);
            finalLogoUrl = uploadedLogos[0] || '';
          }
          if (pendingShopFiles.length > 0) {
            finalShopUrls = (await uploadAndPersistBizImages(newBizId, 'shop', pendingShopFiles)).slice(0, 10);
          }
          if (finalLogoUrl || finalShopUrls.length > 0) {
            await updateBusiness(newBizId, {
              logoUrl: finalLogoUrl,
              imageUrls: finalShopUrls,
            });
          }
          setEditingBizId(newBizId);
          setCreatingNewBiz(false);
          setBizForm((prev) => ({ ...prev, logoUrl: finalLogoUrl, imageUrls: finalShopUrls }));
        }
        setPendingLogoFiles([]);
        setPendingShopFiles([]);
        await onRefresh();
        notify('ok', 'Business profile saved permanently and published live.');
      }
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to save business profile.');
    } finally {
      setSavingBiz(false);
    }
  };

  const startEditProduct = async (prod: Product) => {
    setEditingProdId(prod.id);
    setPendingProdFiles([]);
    setProdForm({
      businessId: prod.businessId,
      name: prod.name,
      description: prod.description || '',
      category: prod.category,
      price: String(prod.price),
      costPrice: prod.costPrice !== undefined ? String(prod.costPrice) : '',
      stockQuantity: String(prod.stockQuantity),
      availability: prod.availability,
      imageUrls: prod.imageUrls || [],
    });
    prodFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const imgs = await listProductImages(prod.id);
    setProdImageRecords(imgs);
  };

  const uploadAndPersistProductImages = async (
    productId: string,
    businessId: string,
    files: File[],
    startingOrder = 0,
  ): Promise<string[]> => {
    if (files.length === 0) return [];
    setUploadingProdImages(true);
    setProdUploadProgress(5);
    try {
      const uploaded = await uploadProductImageFiles({
        productId,
        files,
        onProgress: setProdUploadProgress,
      });
      const savedRecords: ProductImage[] = [];
      for (let idx = 0; idx < uploaded.length; idx++) {
        const item = uploaded[idx];
        const recId = await saveProductImageRecord({
          productId,
          businessId,
          ownerId: user.uid,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          sortOrder: startingOrder + idx,
        });
        savedRecords.push({
          id: recId,
          productId,
          businessId,
          ownerId: user.uid,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          sortOrder: startingOrder + idx,
          isActive: true,
        });
      }
      setProdImageRecords((prev) => [...prev, ...savedRecords]);
      return uploaded.map((u) => u.imageUrl);
    } finally {
      setUploadingProdImages(false);
      setProdUploadProgress(0);
    }
  };

  const handleDeleteExistingProdImage = async (url: string) => {
    if (!editingProdId) return;
    const match = prodImageRecords.find((r) => r.imageUrl === url);
    await deleteUploadedImageFile({
      scope: 'products',
      entityId: editingProdId,
      imageId: match?.id || 'file',
      imageUrl: url,
    });
    if (match) {
      await deleteProductImageRecord(match.id);
      setProdImageRecords((prev) => prev.filter((r) => r.id !== match.id));
    }
    const nextImgs = prodForm.imageUrls.filter((u) => u !== url);
    await updateProduct(editingProdId, { imageUrls: nextImgs });
    setProdForm((prev) => ({ ...prev, imageUrls: nextImgs }));
    await onRefresh();
  };

  const handleReplaceExistingProdImage = async (oldUrl: string, file: File) => {
    if (!editingProdId) return;
    const [newUrl] = await uploadAndPersistProductImages(
      editingProdId,
      prodForm.businessId || myBusinesses[0]?.id || '',
      [file],
      prodForm.imageUrls.indexOf(oldUrl),
    );
    if (!newUrl) return;
    const oldMatch = prodImageRecords.find((r) => r.imageUrl === oldUrl);
    await deleteUploadedImageFile({
      scope: 'products',
      entityId: editingProdId,
      imageId: oldMatch?.id || 'file',
      imageUrl: oldUrl,
    });
    if (oldMatch) {
      await deleteProductImageRecord(oldMatch.id);
      setProdImageRecords((prev) => prev.filter((r) => r.id !== oldMatch.id));
    }
    const nextImgs = prodForm.imageUrls.map((u) => (u === oldUrl ? newUrl : u));
    await updateProduct(editingProdId, { imageUrls: nextImgs });
    setProdForm((prev) => ({ ...prev, imageUrls: nextImgs }));
    await onRefresh();
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBiz = myBusinesses.find((b) => b.id === prodForm.businessId) ?? myBusinesses[0];
    if (!targetBiz) {
      notify('err', 'Create a Business Profile first before adding products.');
      return;
    }
    const price = Number(prodForm.price);
    const stock = Number(prodForm.stockQuantity);
    const hasCostInput = prodForm.costPrice.trim() !== '';
    const parsedCostPrice = hasCostInput ? Number(prodForm.costPrice) : undefined;
    if (!prodForm.name.trim() || Number.isNaN(price) || price < 0 || Number.isNaN(stock) || stock < 0) {
      notify('err', 'Enter a valid product name, INR price, and stock quantity.');
      return;
    }
    if (hasCostInput && (parsedCostPrice === undefined || Number.isNaN(parsedCostPrice) || parsedCostPrice < 0)) {
      notify('err', 'Cost Price / Production Expense must be ₹0 or higher.');
      return;
    }

    setSavingProd(true);
    try {
      if (editingProdId) {
        await updateProduct(editingProdId, {
          name: prodForm.name.trim(),
          description: prodForm.description.trim(),
          category: prodForm.category.trim(),
          price,
          ...(parsedCostPrice !== undefined ? { costPrice: parsedCostPrice } : {}),
          stockQuantity: stock,
          availability: prodForm.availability,
        });

        let nextImgs = [...prodForm.imageUrls];
        if (pendingProdFiles.length > 0) {
          const uploaded = await uploadAndPersistProductImages(
            editingProdId,
            targetBiz.id,
            pendingProdFiles,
            nextImgs.length,
          );
          nextImgs = [...nextImgs, ...uploaded].slice(0, 10);
          await updateProduct(editingProdId, { imageUrls: nextImgs });
        }
        notify('ok', 'Product updated permanently and synced to Customer Dashboard & BizTwin AI.');
      } else {
        const newProdId = await createProduct({
          businessId: targetBiz.id,
          businessName: targetBiz.name,
          businessLocation: targetBiz.location,
          ownerId: user.uid,
          name: prodForm.name.trim(),
          description: prodForm.description.trim(),
          category: prodForm.category.trim(),
          price,
          ...(parsedCostPrice !== undefined ? { costPrice: parsedCostPrice } : {}),
          stockQuantity: stock,
          availability: prodForm.availability,
          imageUrls: [],
          isSample: false,
        });
        if (newProdId && pendingProdFiles.length > 0) {
          const uploaded = await uploadAndPersistProductImages(newProdId, targetBiz.id, pendingProdFiles, 0);
          if (uploaded.length > 0) {
            await updateProduct(newProdId, { imageUrls: uploaded.slice(0, 10) });
          }
        }
        notify('ok', 'Product saved permanently in ₹ INR and synced to Customer Discovery & BizTwin AI.');
      }
      resetProdForm();
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProd(false);
    }
  };

  const handlePostJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBiz = myBusinesses.find((b) => b.id === jobForm.businessId) ?? myBusinesses[0];
    if (!targetBiz) {
      notify('err', 'Create a Business Profile first before posting vacancies.');
      return;
    }
    if (!jobForm.title.trim() || !jobForm.description.trim()) {
      notify('err', 'Job title and description are required.');
      return;
    }
    try {
      const cityVal = jobForm.city.trim();
      const stateVal = jobForm.state.trim();
      const composedLocation =
        [cityVal, stateVal].filter(Boolean).join(', ') || jobForm.location.trim() || 'India';
      await createJob({
        businessId: targetBiz.id,
        businessName: targetBiz.name,
        ownerId: user.uid,
        title: jobForm.title.trim(),
        description: jobForm.description.trim(),
        skills: jobForm.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20),
        qualifications: jobForm.qualifications.trim(),
        experience: jobForm.experience.trim(),
        salaryRange: jobForm.salaryRange.trim(),
        employmentType: jobForm.employmentType,
        category: jobForm.category.trim(),
        city: cityVal,
        state: stateVal,
        location: composedLocation,
        deadline: jobForm.deadline,
        isSample: false,
      });
      setJobForm({ ...jobForm, title: '', description: '', qualifications: '' });
      notify('ok', 'Job vacancy published to the Job Seeker board with city & skill matching.');
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to post job.');
    }
  };

  const resetOppForm = () => {
    setEditingOppId(null);
    setPendingOppPdf(null);
    setOppPdfProgress(0);
    setOppForm({
      businessId: myBusinesses[0]?.id ?? '',
      title: '',
      description: '',
      industry: 'Food & Bakery',
      requiredAmountINR: '2500000',
      fundingRequirement: '₹25,00,000',
      partnershipType: 'Equity Partner',
      pdfVisibility: 'public',
      pdfUrl: '',
      pdfFileName: '',
      pdfSizeBytes: 0,
      contactDetails: user.email,
      confidentialNotes: '',
    });
  };

  const startEditOpportunity = (opp: BusinessOpportunity) => {
    setEditingOppId(opp.id);
    setPendingOppPdf(null);
    setOppForm({
      businessId: opp.businessId,
      title: opp.title,
      description: opp.description || '',
      industry: opp.industry,
      requiredAmountINR: opp.requiredAmountINR ? String(opp.requiredAmountINR) : '',
      fundingRequirement: opp.fundingRequirement || '',
      partnershipType: opp.partnershipType,
      pdfVisibility: opp.pdfVisibility || 'public',
      pdfUrl: opp.pdfUrl || '',
      pdfFileName: opp.pdfFileName || '',
      pdfSizeBytes: opp.pdfSizeBytes || 0,
      contactDetails: opp.contactDetails || user.email,
      confidentialNotes: '',
    });
  };

  const handlePostOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBiz = myBusinesses.find((b) => b.id === oppForm.businessId) ?? myBusinesses[0];
    if (!targetBiz) {
      notify('err', 'Create a Business Profile first before publishing an investment.');
      return;
    }
    if (!oppForm.title.trim()) {
      notify('err', 'Investment title is required.');
      return;
    }
    if (!pendingOppPdf && !oppForm.pdfUrl && !oppForm.description.trim()) {
      notify('err', 'Upload an Investment Proposal PDF (or add a short summary note).');
      return;
    }

    setSavingOpp(true);
    try {
      let pdfUrl = oppForm.pdfUrl;
      let pdfFileName = oppForm.pdfFileName;
      let pdfSizeBytes = oppForm.pdfSizeBytes;

      if (pendingOppPdf) {
        const uploaded = await uploadOpportunityPdfFile({
          businessId: targetBiz.id,
          file: pendingOppPdf,
          visibility: oppForm.pdfVisibility,
          onProgress: setOppPdfProgress,
        });
        if (oppForm.pdfUrl && oppForm.pdfUrl !== uploaded.pdfUrl) {
          await deleteUploadedPdfFile(oppForm.pdfUrl);
        }
        pdfUrl = uploaded.pdfUrl;
        pdfFileName = uploaded.fileName;
        pdfSizeBytes = uploaded.sizeBytes;
      }

      const amountNum = oppForm.requiredAmountINR.trim() ? Number(oppForm.requiredAmountINR) : undefined;
      const fundingLabel =
        amountNum !== undefined && !Number.isNaN(amountNum) && amountNum > 0
          ? formatINR(amountNum)
          : oppForm.fundingRequirement.trim() || 'Flexible INR';

      const payload: Partial<BusinessOpportunity> = {
        title: oppForm.title.trim(),
        description: oppForm.description.trim(),
        industry: oppForm.industry.trim(),
        fundingRequirement: fundingLabel,
        partnershipType: oppForm.partnershipType.trim(),
        contactDetails: oppForm.contactDetails.trim(),
        pdfVisibility: oppForm.pdfVisibility,
      };
      if (amountNum !== undefined && !Number.isNaN(amountNum) && amountNum >= 0) {
        payload.requiredAmountINR = amountNum;
      }
      if (pdfUrl) {
        payload.pdfUrl = pdfUrl;
        payload.pdfFileName = pdfFileName;
        payload.pdfSizeBytes = pdfSizeBytes;
        payload.pdfMimeType = 'application/pdf';
      }

      if (editingOppId) {
        await updateOpportunity(editingOppId, payload);
        notify('ok', 'Investment listing updated permanently.');
      } else {
        await createOpportunity(
          {
            businessId: targetBiz.id,
            businessName: targetBiz.name,
            ownerId: user.uid,
            title: oppForm.title.trim(),
            description: oppForm.description.trim(),
            industry: oppForm.industry.trim(),
            fundingRequirement: fundingLabel,
            requiredAmountINR: amountNum !== undefined && !Number.isNaN(amountNum) ? amountNum : undefined,
            partnershipType: oppForm.partnershipType.trim(),
            contactDetails: oppForm.contactDetails.trim(),
            pdfUrl: pdfUrl || undefined,
            pdfFileName: pdfFileName || undefined,
            pdfSizeBytes: pdfSizeBytes || undefined,
            pdfMimeType: pdfUrl ? 'application/pdf' : undefined,
            pdfVisibility: oppForm.pdfVisibility,
            isSample: false,
          },
          oppForm.confidentialNotes,
        );
        notify('ok', 'Investment & proposal PDF published to the Investor Dashboard.');
      }
      resetOppForm();
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to publish investment.');
    } finally {
      setSavingOpp(false);
      setOppPdfProgress(0);
    }
  };

  const handleApplicationStatusChange = async (
    app: JobApplication,
    status: ApplicationStatus,
    extras?: { ownerResponse?: string; interviewDate?: string; interviewNote?: string },
  ) => {
    try {
      await updateApplicationStatus(app.id, status, app.applicantId, app.jobTitle, {
        applicantEmail: app.applicantEmail,
        businessName: app.businessName,
        ownerResponse: extras?.ownerResponse,
        interviewDate: extras?.interviewDate,
        interviewNote: extras?.interviewNote,
      });
      notify('ok', `Application updated to "${status}" and ${app.applicantName} notified.`);
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Could not update application status.');
    }
  };

  const handleOpenDirectThread = async (params: {
    key: string;
    receiverId: string;
    receiverName: string;
    introText: string;
  }) => {
    setQuickMsgBusy(params.key);
    try {
      const connId = await ensureConnectionAndSendMessage({
        senderId: user.uid,
        senderName: user.fullName,
        receiverId: params.receiverId,
        receiverName: params.receiverName,
        text: params.introText,
      });
      setActiveConnId(connId);
      setSubTab('network');
      notify('ok', `Direct message thread opened with ${params.receiverName}.`);
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Could not open message thread.');
    } finally {
      setQuickMsgBusy(null);
    }
  };

  const handleSaveAppModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appActionModal) return;
    setSavingAction(true);
    try {
      await handleApplicationStatusChange(appActionModal.app, appActionModal.status, {
        ownerResponse: appActionModal.ownerResponse,
        interviewDate: appActionModal.interviewDate,
        interviewNote: appActionModal.interviewNote,
      });
      setAppActionModal(null);
    } finally {
      setSavingAction(false);
    }
  };

  const handleSaveReqModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqActionModal) return;
    setSavingAction(true);
    try {
      await respondToConnectionRequest(reqActionModal.req, reqActionModal.status, reqActionModal.ownerResponse);
      notify(
        'ok',
        `Request from ${reqActionModal.req.senderName} updated to "${formatRequestStatusLabel(reqActionModal.status)}".`,
      );
      setReqActionModal(null);
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleSaveOrderModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderActionModal) return;
    setSavingAction(true);
    try {
      await updateCustomerOrderStatus(orderActionModal.order, orderActionModal.status, orderActionModal.ownerResponse);
      const kind = orderActionModal.order.orderType === 'enquiry' ? 'Enquiry' : 'Order';
      notify('ok', `${kind} updated to "${orderActionModal.status}" and customer notified.`);
      setOrderActionModal(null);
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Could not update enquiry.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleConnectInvestor = async (inv: InvestorProfile) => {
    try {
      await sendConnectionRequest({
        senderId: user.uid,
        senderName: user.fullName,
        senderRole: 'Business Owner',
        receiverId: inv.uid,
        receiverName: inv.fullName,
        businessId: myBusinesses[0]?.id,
        businessName: myBusinesses[0]?.name,
        message: `Hello ${inv.fullName}, I'd love to discuss partnership opportunities for ${myBusinesses[0]?.name || 'my business'}.`,
      });
      notify('ok', `Connection request sent to ${inv.fullName}.`);
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to send request.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const conn = connections.find((c) => c.id === activeConnId);
    if (!conn || !chatInput.trim()) return;
    const receiverId = conn.userA === user.uid ? conn.userB : conn.userA;
    try {
      await sendDirectMessage({
        connectionId: conn.id,
        senderId: user.uid,
        senderName: user.fullName,
        receiverId,
        text: chatInput.trim(),
      });
      setChatInput('');
      await onRefresh();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const activeMessages = useMemo(
    () => messages.filter((m) => m.connectionId === activeConnId),
    [messages, activeConnId],
  );

  const visibleInvestorRequests = useMemo(() => {
    if (reqFilter === 'active') {
      return activeIncomingRequests.filter(
        (r) => r.status === 'pending' || r.status === 'pending_review' || r.status === 'discussion',
      );
    }
    if (reqFilter === 'history') {
      return activeIncomingRequests.filter(
        (r) => r.status === 'accepted' || r.status === 'confirmed' || r.status === 'rejected',
      );
    }
    return activeIncomingRequests;
  }, [activeIncomingRequests, reqFilter]);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'biztwin', label: 'BizTwin AI' },
            { id: 'profile', label: 'Business Profile' },
            { id: 'products', label: 'Products & Services' },
            { id: 'jobs', label: `Job Applications (${pendingAppsCount > 0 ? pendingAppsCount : activeApplications.length})` },
            { id: 'opportunities', label: 'Publish Investment' },
            { id: 'investor_requests', label: `Investor Requests (${pendingReqCount})` },
            { id: 'orders', label: `Customer Enquiries (${activeOrdersCount})` },
            { id: 'network', label: `Messages (${connections.length})` },
            { id: 'history', label: 'Activity History' },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as OwnerSubTab)}
                className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#0F172A]' : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="owner-tab-bg"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Smooth animated section wrapper */}
      <motion.div
        key={subTab}
        initial={{ opacity: 0, y: 12, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Live Incoming Activity Alert Strip */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => setSubTab('jobs')}
              className="card-cute-float text-left bg-white border border-slate-200 hover:border-[#4F46E5] rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Job Applications</p>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${pendingAppsCount > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                  {pendingAppsCount} Pending
                </span>
              </div>
              <p className="font-mono text-2xl font-bold text-[#4F46E5] tabular-nums mt-1">{activeApplications.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Review resumes &amp; schedule interviews →</p>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('investor_requests')}
              className="card-cute-float text-left bg-white border border-slate-200 hover:border-[#4F46E5] rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Investor Requests</p>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${pendingReqCount > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                  {pendingReqCount} Pending
                </span>
              </div>
              <p className="font-mono text-2xl font-bold text-[#5B21B6] tabular-nums mt-1">{activeIncomingRequests.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Respond &amp; confirm partnerships →</p>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className="card-cute-float text-left bg-white border border-slate-200 hover:border-[#4F46E5] rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Customer Enquiries</p>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${activeOrdersCount > 0 ? 'bg-indigo-50 text-[#4F46E5] border-indigo-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                  {activeOrdersCount} Active
                </span>
              </div>
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-1">{activeOrdersList.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Review &amp; reply to enquiries →</p>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('network')}
              className="card-cute-float text-left bg-white border border-slate-200 hover:border-[#4F46E5] rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Messages</p>
                <MessageSquare className="w-4 h-4 text-[#4F46E5]" />
              </div>
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-1">{connections.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Chat with customers &amp; partners →</p>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total Products</p>
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-1">{myProducts.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Jobs Posted</p>
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-1">{myJobs.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Job Applications</p>
              <p className="font-mono text-2xl font-bold text-[#4F46E5] tabular-nums mt-1">{activeApplications.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Customer Searches</p>
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-1">{searchEvents.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Shop Views</p>
              <p className="font-mono text-2xl font-bold text-[#5B21B6] tabular-nums mt-1">{totalViews + viewEvents.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Recorded Sales</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {formatINR(totalRevenue)}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display font-bold text-base text-[#0F172A]">Your Business Storefronts</h3>
                <button
                  onClick={() => setSubTab('profile')}
                  className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                >
                  Manage Profiles →
                </button>
              </div>
              {myBusinesses.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500 space-y-3">
                  <p>No business profile registered yet. Create your shop profile and upload storefront photos to get discovered.</p>
                  <button
                    onClick={() => setSubTab('profile')}
                    className="px-4 py-2 bg-[#0F172A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Create Business Profile
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {myBusinesses.map((biz) => (
                    <div key={biz.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center gap-3.5">
                      <SafeImage
                        src={biz.logoUrl || biz.imageUrls?.[0]}
                        alt={biz.name}
                        className="w-14 h-14 rounded-lg object-cover shrink-0"
                        fallbackTitle={biz.name}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-bold text-sm text-[#0F172A] truncate">{biz.name}</p>
                        <p className="text-xs text-slate-500">
                          {biz.category} · {biz.location} · {biz.viewsCount} views
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-[#0F172A] mb-2">
                  BizTwin AI Quick Status
                </h3>
                <p className="text-sm text-slate-600 mb-4">
                  Tracking <span className="font-mono font-semibold">{salesRecords.length}</span> sales logs,{' '}
                  <span className="font-mono font-semibold">{expenseRecords.length}</span> expense logs,{' '}
                  <span className="font-mono font-semibold">{inventoryRecords.length}</span> inventory SKUs, and{' '}
                  <span className="font-mono font-semibold">{searchEvents.length + viewEvents.length}</span> live customer demand signals (all in ₹ INR).
                </p>
              </div>
              <button
                onClick={() => setSubTab('biztwin')}
                className="self-start px-4 py-2.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
              >
                Open BizTwin AI Analytics
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'biztwin' && (
        <BizTwinAIModule
          ownerId={user.uid}
          ownerName={user.fullName}
          ownerEmail={user.email}
          onOpenSettings={() => setSubTab('profile')}
          businesses={myBusinesses}
          products={myProducts}
          salesRecords={salesRecords}
          expenseRecords={expenseRecords}
          inventoryRecords={inventoryRecords}
          searchEvents={searchEvents}
          viewEvents={viewEvents}
          contactEvents={contactEvents}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'profile' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form ref={bizFormRef} onSubmit={handleSaveBusiness} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-lg text-[#0F172A]">
                {editingBizId ? 'Edit Business Profile' : 'Create Business Profile'}
              </h3>
              {myBusinesses.length > 0 && (
                <button
                  type="button"
                  onClick={() => resetBizForm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Business
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                <input
                  type="text"
                  value={bizForm.name}
                  onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Bengaluru Artisan Roasters"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  value={bizForm.category}
                  onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                value={bizForm.description}
                onChange={(e) => setBizForm({ ...bizForm, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Describe your products, specialties, and local story..."
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={bizForm.contactPhone}
                  onChange={(e) => setBizForm({ ...bizForm, contactPhone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Business Email</label>
                <input
                  type="email"
                  value={bizForm.contactEmail}
                  onChange={(e) => setBizForm({ ...bizForm, contactEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City / Location</label>
                <input
                  type="text"
                  value={bizForm.location}
                  onChange={(e) => setBizForm({ ...bizForm, location: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Working Hours</label>
                <input
                  type="text"
                  value={bizForm.workingHours}
                  onChange={(e) => setBizForm({ ...bizForm, workingHours: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
              <input
                type="text"
                value={bizForm.address}
                onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })}
                placeholder="100 Feet Road, Indiranagar, Bengaluru"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Website</label>
                <input
                  type="text"
                  value={bizForm.website}
                  onChange={(e) => setBizForm({ ...bizForm, website: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Social Links</label>
                <input
                  type="text"
                  value={bizForm.socialLinks}
                  onChange={(e) => setBizForm({ ...bizForm, socialLinks: e.target.value })}
                  placeholder="@handle"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-5">
              <ImageUploader
                label="Business Logo"
                helperText="Upload a square logo from computer or mobile gallery (JPG, JPEG, PNG, WEBP)."
                multiple={false}
                existingUrls={bizForm.logoUrl ? [bizForm.logoUrl] : []}
                pendingFiles={pendingLogoFiles}
                onPendingFilesChange={setPendingLogoFiles}
                uploading={uploadingBizImages}
                progressPct={bizUploadProgress}
                onUploadExistingFiles={
                  editingBizId
                    ? async (files) => {
                        const urls = await uploadAndPersistBizImages(editingBizId, 'logo', files);
                        if (urls[0]) {
                          await updateBusiness(editingBizId, { logoUrl: urls[0] });
                          setBizForm((prev) => ({ ...prev, logoUrl: urls[0] }));
                          await onRefresh();
                        }
                      }
                    : undefined
                }
                onReplaceExistingUrl={
                  editingBizId ? (oldUrl, file) => handleReplaceExistingBizImage('logo', oldUrl, file) : undefined
                }
                onDeleteExistingUrl={
                  editingBizId ? (url) => handleDeleteExistingBizImage('logo', url) : undefined
                }
              />

              <ImageUploader
                label="Shop Gallery Images (Multiple)"
                helperText="Upload multiple storefront/interior photos directly from your device. Images persist permanently across refreshes and logouts."
                multiple={true}
                maxFiles={8}
                existingUrls={bizForm.imageUrls}
                pendingFiles={pendingShopFiles}
                onPendingFilesChange={setPendingShopFiles}
                uploading={uploadingBizImages}
                progressPct={bizUploadProgress}
                onUploadExistingFiles={
                  editingBizId
                    ? async (files) => {
                        const urls = await uploadAndPersistBizImages(editingBizId, 'shop', files);
                        const next = [...bizForm.imageUrls, ...urls].slice(0, 10);
                        await updateBusiness(editingBizId, { imageUrls: next });
                        setBizForm((prev) => ({ ...prev, imageUrls: next }));
                        await onRefresh();
                      }
                    : undefined
                }
                onReplaceExistingUrl={
                  editingBizId ? (oldUrl, file) => handleReplaceExistingBizImage('shop', oldUrl, file) : undefined
                }
                onDeleteExistingUrl={
                  editingBizId ? (url) => handleDeleteExistingBizImage('shop', url) : undefined
                }
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                disabled={savingBiz || uploadingBizImages}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {(savingBiz || uploadingBizImages) && <Loader2 className="w-4 h-4 animate-spin" />}
                {uploadingBizImages
                  ? 'Uploading Media...'
                  : savingBiz
                    ? 'Saving Permanently...'
                    : editingBizId
                      ? 'Save Changes Permanently'
                      : 'Save Business Profile'}
              </button>
              {(editingBizId || creatingNewBiz) && myBusinesses.length > 0 && (
                <button
                  type="button"
                  onClick={() => resetBizForm(true)}
                  className="px-4 py-2.5 border border-slate-300 text-sm rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Clear Form
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 space-y-4">
            {myBusinesses.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                No registered businesses yet. Submit the form to create your storefront and upload permanent shop photos.
              </div>
            ) : (
              myBusinesses.map((biz) => (
                <div
                  key={biz.id}
                  className={`bg-white border rounded-xl p-5 space-y-3 ${
                    editingBizId === biz.id ? 'border-[#4F46E5] ring-1 ring-[#4F46E5]/20' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={biz.logoUrl || biz.imageUrls?.[0]}
                        alt={biz.name}
                        className="w-12 h-12 rounded-lg object-cover shrink-0 border border-slate-200"
                        fallbackTitle={biz.name}
                      />
                      <div className="min-w-0">
                        <h4 className="font-display font-bold text-base text-[#0F172A] truncate">{biz.name}</h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {biz.category} · {biz.location}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void startEditBusiness(biz)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                        aria-label="Edit business"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBiz(biz)}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        aria-label="Delete business"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600">{biz.description}</p>
                  {(biz.imageUrls?.length ?? 0) > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {biz.imageUrls!.map((url, idx) => (
                        <div key={`${biz.id}_img_${idx}`} className="group rounded-lg overflow-hidden border border-slate-200">
                          <LandscapeImage16x9
                            src={url}
                            alt={`${biz.name} shop ${idx + 1}`}
                            fallbackTitle={biz.name}
                            onExpand={setLightboxImg}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-500">
                    {biz.address || biz.location} · {biz.workingHours}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'products' && (
        <div className="space-y-6">
          <MissingProductImagesImporter
            businesses={myBusinesses}
            products={myProducts}
            currentUserUid={user.uid}
            onComplete={onRefresh}
          />
          <PlayNestCatalogImporter
            businesses={myBusinesses}
            products={myProducts}
            currentUserUid={user.uid}
            onComplete={onRefresh}
          />
        <div className="grid lg:grid-cols-12 gap-6">
          <form ref={prodFormRef} onSubmit={handleSaveProduct} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display font-bold text-lg text-[#0F172A]">
              {editingProdId ? 'Edit Product' : 'Add New Product'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business</label>
              <select
                value={prodForm.businessId || myBusinesses[0]?.id || ''}
                onChange={(e) => setProdForm({ ...prodForm, businessId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {myBusinesses.length === 0 ? (
                  <option value="">Create a Business Profile first</option>
                ) : (
                  myBusinesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
              <input
                type="text"
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Belgian Dark Truffle Cake (500g)"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Description</label>
              <textarea
                rows={2}
                value={prodForm.description}
                onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price (₹ INR)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={prodForm.price}
                  onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cost Price / Prod. Exp (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={prodForm.costPrice}
                  onChange={(e) => setProdForm({ ...prodForm, costPrice: e.target.value })}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock Qty</label>
                <input
                  type="number"
                  min="0"
                  value={prodForm.stockQuantity}
                  onChange={(e) => setProdForm({ ...prodForm, stockQuantity: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
            {prodForm.costPrice.trim() !== '' && Number.isFinite(Number(prodForm.price)) && Number.isFinite(Number(prodForm.costPrice)) && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                  Number(prodForm.price) - Number(prodForm.costPrice) >= 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span className="font-medium">
                  Profit Per Unit:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatINR(Number(prodForm.price) - Number(prodForm.costPrice))}
                  </strong>
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  Margin:{' '}
                  {Number(prodForm.price) > 0
                    ? (((Number(prodForm.price) - Number(prodForm.costPrice)) / Number(prodForm.price)) * 100).toFixed(1)
                    : '0.0'}
                  %
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  value={prodForm.category}
                  onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Availability</label>
                <select
                  value={prodForm.availability}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, availability: e.target.value as 'In Stock' | 'Low Stock' | 'Out of Stock' })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="In Stock">In Stock</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <ImageUploader
                label="Product Photographs (Single or Multiple)"
                helperText="Upload real product photos from computer or mobile gallery (JPG, JPEG, PNG, WEBP)."
                multiple={true}
                maxFiles={6}
                existingUrls={prodForm.imageUrls}
                pendingFiles={pendingProdFiles}
                onPendingFilesChange={setPendingProdFiles}
                uploading={uploadingProdImages}
                progressPct={prodUploadProgress}
                onUploadExistingFiles={
                  editingProdId
                    ? async (files) => {
                        const urls = await uploadAndPersistProductImages(
                          editingProdId,
                          prodForm.businessId || myBusinesses[0]?.id || '',
                          files,
                          prodForm.imageUrls.length,
                        );
                        const next = [...prodForm.imageUrls, ...urls].slice(0, 10);
                        await updateProduct(editingProdId, { imageUrls: next });
                        setProdForm((prev) => ({ ...prev, imageUrls: next }));
                        await onRefresh();
                      }
                    : undefined
                }
                onReplaceExistingUrl={
                  editingProdId ? handleReplaceExistingProdImage : undefined
                }
                onDeleteExistingUrl={
                  editingProdId ? handleDeleteExistingProdImage : undefined
                }
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingProd || uploadingProdImages}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {(savingProd || uploadingProdImages) && <Loader2 className="w-4 h-4 animate-spin" />}
                {uploadingProdImages
                  ? 'Uploading Photos...'
                  : savingProd
                    ? 'Saving Permanently...'
                    : editingProdId
                      ? 'Update Product'
                      : 'Publish Product'}
              </button>
              {editingProdId && (
                <button
                  type="button"
                  onClick={resetProdForm}
                  className="px-4 py-2.5 border border-slate-300 text-sm rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {myProducts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                No products listed yet. Add your first product in ₹ INR to publish it live to Customer Discovery.
              </div>
            ) : (
              myProducts.map((prod) => (
                <div key={prod.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="group w-full sm:w-36 aspect-video rounded-lg overflow-hidden shrink-0 border border-slate-200">
                    <LandscapeImage16x9
                      src={prod.imageUrls?.[0]}
                      alt={prod.name}
                      fallbackTitle={prod.name}
                      onExpand={setLightboxImg}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-slate-500">
                      {prod.businessName} · {prod.category} · {prod.availability} · Stock: <span className="font-mono">{prod.stockQuantity}</span>
                      {(prod.imageUrls?.length ?? 0) > 1 && ` · ${prod.imageUrls!.length} photos`}
                    </div>
                    <h4 className="font-display font-bold text-sm text-[#0F172A] truncate">{prod.name}</h4>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                      <p className="font-mono font-semibold text-sm text-[#4F46E5] tabular-nums">
                        {formatINR(prod.price)}
                      </p>
                      {typeof prod.costPrice === 'number' && Number.isFinite(prod.costPrice) && (
                        <>
                          <span className="text-xs text-slate-500 font-mono tabular-nums">
                            Cost: {formatINR(prod.costPrice)}
                          </span>
                          <span
                            className={`text-xs font-semibold font-mono tabular-nums ${
                              prod.price - prod.costPrice >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            Profit/unit: {formatINR(prod.price - prod.costPrice)} (
                            {prod.price > 0 ? (((prod.price - prod.costPrice) / prod.price) * 100).toFixed(1) : '0.0'}%)
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => startEditProduct(prod)}
                      className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                      aria-label="Edit product"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={async () => {
                        await deleteProduct(prod.id);
                        await onRefresh();
                        notify('ok', 'Product archived and hidden from Customer Dashboard.');
                      }}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      aria-label="Delete product"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        </div>
      )}

      {subTab === 'jobs' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handlePostJob} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5">
            <h3 className="font-display font-bold text-lg text-[#0F172A]">Post Job Vacancy</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business</label>
              <select
                value={jobForm.businessId || myBusinesses[0]?.id || ''}
                onChange={(e) => setJobForm({ ...jobForm, businessId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {myBusinesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
              <input
                type="text"
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Store Operations Lead"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                value={jobForm.description}
                onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Required Skills (comma separated)</label>
              <input
                type="text"
                value={jobForm.skills}
                onChange={(e) => setJobForm({ ...jobForm, skills: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Salary Range (₹ INR)</label>
                <input
                  type="text"
                  value={jobForm.salaryRange}
                  onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })}
                  placeholder="₹4,50,000 – ₹6,50,000 / yr"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
                <select
                  value={jobForm.employmentType}
                  onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value as Job['employmentType'] })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Contract">Contract</option>
                  <option value="Internship">Internship</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Job City</label>
                <input
                  type="text"
                  required
                  value={jobForm.city}
                  onChange={(e) => setJobForm({ ...jobForm, city: e.target.value })}
                  placeholder="Bengaluru"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                <input
                  type="text"
                  value={jobForm.state}
                  onChange={(e) => setJobForm({ ...jobForm, state: e.target.value })}
                  placeholder="Karnataka"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Qualification</label>
                <input
                  type="text"
                  value={jobForm.qualifications}
                  onChange={(e) => setJobForm({ ...jobForm, qualifications: e.target.value })}
                  placeholder="B.Com / Graduate"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Required Experience</label>
                <input
                  type="text"
                  value={jobForm.experience}
                  onChange={(e) => setJobForm({ ...jobForm, experience: e.target.value })}
                  placeholder="1–3 years"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Job Category</label>
                <input
                  type="text"
                  value={jobForm.category}
                  onChange={(e) => setJobForm({ ...jobForm, category: e.target.value })}
                  placeholder="Operations / Sales"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Deadline</label>
                <input
                  type="date"
                  value={jobForm.deadline}
                  onChange={(e) => setJobForm({ ...jobForm, deadline: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
            >
              Publish Job Vacancy
            </button>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-base text-[#0F172A]">
                    Incoming Job Applications ({activeApplications.length})
                  </h3>
                  {pendingAppsCount > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                      {pendingAppsCount} awaiting review
                    </span>
                  )}
                </div>
                {activeApplications.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {resolvedActiveApplications.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearModal({
                            title: `Clear ${resolvedActiveApplications.length} resolved applications?`,
                            description:
                              'They will be moved out of your active Job Applications list and safely preserved in History. Job seekers keep their own application history.',
                            confirmLabel: 'Clear Resolved',
                            tone: 'neutral',
                            action: async () => {
                              await Promise.all(
                                resolvedActiveApplications.map((a) => setJobApplicationCleared(a.id, true)),
                              );
                              await onRefresh();
                              notify('ok', `Cleared ${resolvedActiveApplications.length} resolved applications.`);
                            },
                          })
                        }
                        className="px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Clear Resolved ({resolvedActiveApplications.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmClearModal({
                          title: `Clear all ${activeApplications.length} job applications?`,
                          description:
                            'All current applications will be cleared from this inbox and preserved in your History tab so you can restore them anytime. Job seekers keep their history.',
                          confirmLabel: 'Clear All',
                          tone: 'neutral',
                          action: async () => {
                            await Promise.all(activeApplications.map((a) => setJobApplicationCleared(a.id, true)));
                            await onRefresh();
                            notify('ok', 'All job applications cleared from inbox (still available in History).');
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Clear All
                    </button>
                  </div>
                )}
              </div>
              {activeApplications.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No active applications in your inbox.
                  {applications.length > 0 ? ' Cleared applications remain available in the Activity History tab.' : ' Applications submitted by job seekers appear here in real time.'}
                </p>
              ) : (
                <div className="space-y-4">
                  {activeApplications.map((app) => (
                    <div key={app.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-3">
                          {app.applicantPhotoUrl ? (
                            <SafeImage
                              src={app.applicantPhotoUrl}
                              alt={app.applicantName}
                              className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-indigo-50 border border-indigo-200 text-[#4F46E5] flex items-center justify-center font-display font-bold text-sm shrink-0">
                              {app.applicantName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <h4 className="font-display font-bold text-sm text-[#0F172A]">{app.applicantName}</h4>
                            {app.applicantHeadline && (
                              <p className="text-[11px] font-medium text-[#4F46E5]">{app.applicantHeadline}</p>
                            )}
                            <p className="text-xs text-slate-500">
                              Applied for <span className="font-semibold text-slate-700">{app.jobTitle}</span>
                              {app.businessName ? ` · ${app.businessName}` : ''}
                            </p>
                            <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 mt-1">
                              {app.applicantEmail && (
                                <span className="inline-flex items-center gap-1">
                                  <Mail className="w-3 h-3 text-[#4F46E5]" />
                                  {app.applicantEmail}
                                </span>
                              )}
                              {app.applicantPhone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="w-3 h-3 text-[#4F46E5]" />
                                  {app.applicantPhone}
                                </span>
                              )}
                              {(app.applicantCity || app.applicantState) && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-[#4F46E5]" />
                                  {[app.applicantCity, app.applicantState].filter(Boolean).join(', ')}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Calendar className="w-3 h-3" />
                                {formatDateTime(app.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${appStatusBadge(app.status)}`}>
                          {app.status}
                        </span>
                      </div>
                      {(app.experience || app.qualifications) && (
                        <p className="text-xs text-slate-600">
                          {app.qualifications ? `Qualification: ${app.qualifications}` : ''}
                          {app.qualifications && app.experience ? ' · ' : ''}
                          {app.experience ? `Experience: ${app.experience}` : ''}
                        </p>
                      )}
                      {app.skills && app.skills.length > 0 && (
                        <p className="text-xs text-slate-600">Skills: {app.skills.join(' · ')}</p>
                      )}
                      {(app.resumeFileName || app.resumeText) && (
                        <div className="bg-slate-50 border border-slate-200 p-2.5 rounded-lg space-y-1">
                          {app.resumeFileName && (
                            <p className="text-[11px] font-semibold text-[#0F172A] inline-flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5 text-[#4F46E5]" />
                              Resume: {app.resumeFileName}
                            </p>
                          )}
                          {app.resumeText && <p className="text-xs text-slate-600 whitespace-pre-line">{app.resumeText}</p>}
                        </div>
                      )}
                      {app.coverNote && (
                        <p className="text-xs text-slate-600 italic">&ldquo;{app.coverNote}&rdquo;</p>
                      )}
                      {(app.ownerResponse || app.interviewDate) && (
                        <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-2.5 text-xs space-y-1">
                          {app.interviewDate && (
                            <p className="font-semibold text-[#4F46E5]">
                              Interview Scheduled: {app.interviewDate}
                              {app.interviewNote ? ` — ${app.interviewNote}` : ''}
                            </p>
                          )}
                          {app.ownerResponse && (
                            <p className="text-slate-700">Your response: {app.ownerResponse}</p>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                        <select
                          value={app.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as ApplicationStatus;
                            if (nextStatus === 'Interview Scheduled') {
                              setAppActionModal({
                                app,
                                status: nextStatus,
                                ownerResponse: app.ownerResponse || '',
                                interviewDate: app.interviewDate || '',
                                interviewNote: app.interviewNote || '',
                              });
                            } else {
                              void handleApplicationStatusChange(app, nextStatus);
                            }
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                        >
                          {APPLICATION_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setApplicantProfileModal(app)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 text-[#0F172A] bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#4F46E5]" />
                          View Profile
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAppActionModal({
                              app,
                              status: app.status === 'Submitted' ? 'Interview Scheduled' : app.status,
                              ownerResponse: app.ownerResponse || '',
                              interviewDate: app.interviewDate || '',
                              interviewNote: app.interviewNote || '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-indigo-200 text-[#4F46E5] bg-indigo-50 rounded-lg hover:bg-indigo-100 cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Respond / Interview
                        </button>
                        <button
                          type="button"
                          disabled={quickMsgBusy === app.id}
                          onClick={() =>
                            void handleOpenDirectThread({
                              key: app.id,
                              receiverId: app.applicantId,
                              receiverName: app.applicantName,
                              introText: `Hello ${app.applicantName}, regarding your application for ${app.jobTitle}${app.businessName ? ` at ${app.businessName}` : ''}.`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
                        >
                          {quickMsgBusy === app.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5" />
                          )}
                          Message Applicant
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await setJobApplicationCleared(app.id, true);
                              await onRefresh();
                              notify('ok', `Cleared ${app.applicantName}'s application from inbox (kept in History).`);
                            } catch (err: unknown) {
                              notify('err', err instanceof Error ? err.message : 'Could not clear application.');
                            }
                          }}
                          className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                          title="Clear from active inbox (preserved in History)"
                        >
                          <X className="w-3.5 h-3.5" />
                          Clear
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-3">Active Posted Vacancies</h3>
              <div className="space-y-3">
                {myJobs.length === 0 ? (
                  <p className="text-sm text-slate-500">No vacancies posted yet.</p>
                ) : (
                  myJobs.map((j) => (
                    <div key={j.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-display font-bold text-sm text-[#0F172A]">{j.title}</p>
                        <p className="text-xs text-slate-500">
                          {j.employmentType} · {j.location} · {j.salaryRange}
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          await deleteJob(j.id);
                          await onRefresh();
                          notify('ok', 'Job vacancy deleted.');
                        }}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'opportunities' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handlePostOpportunity} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-lg text-[#0F172A]">
                {editingOppId ? 'Edit Investment' : 'Publish Investment'}
              </h3>
              {editingOppId && (
                <button type="button" onClick={resetOppForm} className="text-xs text-slate-500 hover:text-[#0F172A] cursor-pointer">
                  Cancel
                </button>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
              <select
                value={oppForm.businessId || myBusinesses[0]?.id || ''}
                onChange={(e) => setOppForm({ ...oppForm, businessId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {myBusinesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Opportunity Title</label>
              <input
                type="text"
                value={oppForm.title}
                onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Second Location & Wholesale Kitchen Expansion"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Investment Category</label>
                <input
                  type="text"
                  value={oppForm.industry}
                  onChange={(e) => setOppForm({ ...oppForm, industry: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Partnership Type</label>
                <input
                  type="text"
                  value={oppForm.partnershipType}
                  onChange={(e) => setOppForm({ ...oppForm, partnershipType: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Required Amount (₹ INR)</label>
                <input
                  type="number"
                  min="0"
                  value={oppForm.requiredAmountINR}
                  onChange={(e) => setOppForm({ ...oppForm, requiredAmountINR: e.target.value })}
                  placeholder="2500000"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Proposal PDF Visibility</label>
                <select
                  value={oppForm.pdfVisibility}
                  onChange={(e) => setOppForm({ ...oppForm, pdfVisibility: e.target.value as 'public' | 'connected_only' })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="public">Public (All Investors)</option>
                  <option value="connected_only">Connected Investors Only</option>
                </select>
              </div>
            </div>

            {/* PDF Upload Area */}
            <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#4F46E5]" />
                  Upload Investment Proposal PDF
                </label>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-indigo-200 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {pendingOppPdf || oppForm.pdfUrl ? 'Replace PDF' : 'Choose PDF'}
                </button>
              </div>
              <p className="text-[11px] text-slate-600">
                Upload a `.pdf` proposal deck (max 650 KB) saved permanently in cloud storage.
              </p>
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const err = validatePdfFile(file);
                  if (err) {
                    notify('err', err);
                    return;
                  }
                  setPendingOppPdf(file);
                }}
                className="hidden"
              />
              {pendingOppPdf ? (
                <div className="p-2.5 rounded-lg bg-white border border-indigo-200 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[#4F46E5]">
                    Ready: {pendingOppPdf.name} ({Math.round(pendingOppPdf.size / 1024)} KB)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingOppPdf(null)}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : oppForm.pdfUrl ? (
                <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-emerald-700">
                    Saved: {oppForm.pdfFileName || 'proposal.pdf'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPdfPreview({
                          url: oppForm.pdfUrl,
                          fileName: oppForm.pdfFileName || 'proposal.pdf',
                          title: oppForm.title || 'Proposal PDF',
                        })
                      }
                      className="text-[#4F46E5] font-semibold hover:underline cursor-pointer"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteUploadedPdfFile(oppForm.pdfUrl);
                        if (editingOppId) {
                          await updateOpportunity(editingOppId, { pdfUrl: '', pdfFileName: '', pdfSizeBytes: 0 });
                        }
                        setOppForm((prev) => ({ ...prev, pdfUrl: '', pdfFileName: '', pdfSizeBytes: 0 }));
                        notify('ok', 'PDF removed.');
                      }}
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : null}
              {oppPdfProgress > 0 && oppPdfProgress < 100 && (
                <div className="h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#4F46E5] transition-all" style={{ width: `${oppPdfProgress}%` }} />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Short Summary Note (Optional)</label>
              <textarea
                rows={2}
                value={oppForm.description}
                onChange={(e) => setOppForm({ ...oppForm, description: e.target.value })}
                placeholder="Optional quick highlight shown beside the PDF proposal..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confidential Notes (Connected Investors Only)
              </label>
              <textarea
                rows={2}
                value={oppForm.confidentialNotes}
                onChange={(e) => setOppForm({ ...oppForm, confidentialNotes: e.target.value })}
                placeholder="Private unit economics, margins, cap table notes..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={savingOpp}
              className="w-full py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {savingOpp && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingOpp ? 'Saving Proposal...' : editingOppId ? 'Update Investment' : 'Publish Investment'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {myOpportunities.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                No investments published yet. Upload a proposal PDF on the left to reach investors.
              </div>
            ) : (
              myOpportunities.map((opp) => (
                <div key={opp.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 mb-1">
                        {opp.businessName} · {opp.industry} · {opp.partnershipType} ·{' '}
                        <span className="font-mono font-semibold text-[#0F172A]">
                          {opp.requiredAmountINR ? formatINR(opp.requiredAmountINR) : opp.fundingRequirement}
                        </span>
                      </div>
                      <h4 className="font-display font-bold text-base text-[#0F172A]">{opp.title}</h4>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditOpportunity(opp)}
                        className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                        title="Edit investment"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (opp.pdfUrl) await deleteUploadedPdfFile(opp.pdfUrl);
                          await deleteOpportunity(opp.id);
                          await onRefresh();
                          notify('ok', 'Investment listing removed.');
                        }}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Delete investment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {opp.description && <p className="text-sm text-slate-600">{opp.description}</p>}
                  {opp.pdfUrl && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#0F172A] truncate">
                        <FileText className="w-4 h-4 text-[#4F46E5] shrink-0" />
                        {opp.pdfFileName || 'Investment Proposal PDF'}
                        <span className="text-slate-500 font-normal">
                          ({opp.pdfVisibility === 'connected_only' ? 'Connected Only' : 'Public'})
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPdfPreview({
                              url: opp.pdfUrl!,
                              fileName: opp.pdfFileName || 'proposal.pdf',
                              title: opp.title,
                            })
                          }
                          className="font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Preview PDF
                        </button>
                        <a
                          href={`${opp.pdfUrl}?download=1`}
                          download={opp.pdfFileName || 'proposal.pdf'}
                          className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#0F172A]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'investor_requests' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-lg text-[#0F172A]">
                Investor Requests ({visibleInvestorRequests.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'active', label: `Active (${activeIncomingRequests.filter((r) => ['pending', 'pending_review', 'discussion'].includes(r.status)).length})` },
                      { id: 'history', label: `Resolved (${resolvedActiveRequests.length})` },
                      { id: 'all', label: `All (${activeIncomingRequests.length})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setReqFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        reqFilter === f.id ? 'bg-white text-[#0F172A]' : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {resolvedActiveRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmClearModal({
                        title: `Clear ${resolvedActiveRequests.length} resolved investor requests?`,
                        description:
                          'Resolved requests will be cleared from this inbox and kept safely in History. Investors retain their own request history.',
                        confirmLabel: 'Clear Resolved',
                        tone: 'neutral',
                        action: async () => {
                          await Promise.all(resolvedActiveRequests.map((r) => setConnectionRequestCleared(r.id, true)));
                          await onRefresh();
                          notify('ok', `Cleared ${resolvedActiveRequests.length} resolved investor requests.`);
                        },
                      })
                    }
                    className="px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Clear Resolved
                  </button>
                )}
                {activeIncomingRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmClearModal({
                        title: `Clear all ${activeIncomingRequests.length} investor requests?`,
                        description:
                          'All current requests will be cleared from this inbox and preserved in History so you can restore them anytime. Investors retain their history.',
                        confirmLabel: 'Clear All',
                        tone: 'neutral',
                        action: async () => {
                          await Promise.all(activeIncomingRequests.map((r) => setConnectionRequestCleared(r.id, true)));
                          await onRefresh();
                          notify('ok', 'All investor requests cleared from inbox (still available in History).');
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Clear All
                  </button>
                )}
              </div>
            </div>
            {visibleInvestorRequests.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No investor or partner requests in this view right now.
              </p>
            ) : (
              <div className="space-y-4">
                {visibleInvestorRequests.map((req) => (
                  <div key={req.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                        <SafeImage
                          src={req.investorPhotoUrl}
                          alt={req.senderName}
                          fallbackTitle={req.senderName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display font-bold text-base text-[#0F172A]">{req.senderName}</h4>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${reqStatusBadge(req.status)}`}>
                            {formatRequestStatusLabel(req.status)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {req.investorType || req.senderRole || 'Investor / Partner'}
                          {req.investorLocation ? ` · ${req.investorLocation}` : ''}
                          {req.businessName ? ` · For: ${req.businessName}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5">
                          {typeof req.proposedAmountINR === 'number' && req.proposedAmountINR > 0 && (
                            <span className="text-xs font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                              Proposed: {formatINR(req.proposedAmountINR)}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500">{formatDateTime(req.createdAt)}</span>
                        </div>
                        {req.investmentInterest && (
                          <p className="text-xs font-medium text-[#4F46E5] mt-1">{req.investmentInterest}</p>
                        )}
                        {req.message && <p className="text-xs text-slate-600 mt-1.5">{req.message}</p>}
                        {req.ownerResponse && (
                          <div className="mt-2 p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-slate-700">
                            <span className="font-semibold text-[#4F46E5]">Your response:</span> {req.ownerResponse}
                          </div>
                        )}
                        {(req.contactPhone || req.contactEmail) && (
                          <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 mt-2">
                            {req.contactPhone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3 h-3 text-[#4F46E5]" />
                                {req.contactPhone}
                              </span>
                            )}
                            {req.contactEmail && (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="w-3 h-3 text-[#4F46E5]" />
                                {req.contactEmail}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={req.status === 'pending' ? 'pending_review' : req.status}
                        onChange={async (e) => {
                          const next = e.target.value as ConnectionRequestStatus;
                          try {
                            await respondToConnectionRequest(req, next, req.ownerResponse);
                            await onRefresh();
                            notify('ok', `Updated ${req.senderName}'s request to "${formatRequestStatusLabel(next)}".`);
                          } catch (err: unknown) {
                            notify('err', err instanceof Error ? err.message : 'Could not update request.');
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                      >
                        {REQUEST_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {formatRequestStatusLabel(st)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setReqActionModal({
                            req,
                            status: req.status === 'pending' ? 'accepted' : req.status,
                            ownerResponse: req.ownerResponse || '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-indigo-200 bg-indigo-50 text-[#4F46E5] text-xs font-semibold rounded-lg hover:bg-indigo-100 cursor-pointer"
                      >
                        Respond / Update
                      </button>
                      <button
                        type="button"
                        disabled={quickMsgBusy === req.id}
                        onClick={() =>
                          void handleOpenDirectThread({
                            key: req.id,
                            receiverId: req.senderId,
                            receiverName: req.senderName,
                            introText: `Hello ${req.senderName}, thank you for your interest in ${req.businessName || myBusinesses[0]?.name || 'our business'}.`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
                      >
                        {quickMsgBusy === req.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="w-3.5 h-3.5" />
                        )}
                        Message Investor
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await setConnectionRequestCleared(req.id, true);
                            await onRefresh();
                            notify('ok', `Cleared ${req.senderName}'s request from inbox (kept in History).`);
                          } catch (err: unknown) {
                            notify('err', err instanceof Error ? err.message : 'Could not clear request.');
                          }
                        }}
                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                        title="Clear from active inbox (preserved in History)"
                      >
                        <X className="w-3.5 h-3.5" />
                        Clear
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
            <h3 className="font-display font-bold text-lg text-[#0F172A]">
              Connected Investors ({connections.length})
            </h3>
            {connections.length === 0 ? (
              <p className="text-xs text-slate-500">
                Accept an investor request to unlock contact sharing and direct messaging.
              </p>
            ) : (
              <div className="space-y-3">
                {connections.map((c) => {
                  const partnerId = c.userA === user.uid ? c.userB : c.userA;
                  const partnerName = c.userA === user.uid ? c.userBName : c.userAName;
                  const invProf = investors.find((i) => i.uid === partnerId);
                  return (
                    <div key={c.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-[#0F172A]">{partnerName}</p>
                          <p className="text-[11px] text-slate-500">
                            {invProf?.investorType || 'Investor / Partner'}
                            {invProf?.location ? ` · ${invProf.location}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConnId(c.id);
                            setSubTab('network');
                          }}
                          className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Message →
                        </button>
                      </div>
                      {(invProf?.contactPhone || invProf?.contactEmail) && (
                        <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                          {invProf.contactPhone && (
                            <a href={`tel:${invProf.contactPhone}`} className="inline-flex items-center gap-1 hover:text-[#4F46E5]">
                              <Phone className="w-3 h-3" />
                              {invProf.contactPhone}
                            </a>
                          )}
                          {invProf.contactEmail && (
                            <a href={`mailto:${invProf.contactEmail}`} className="inline-flex items-center gap-1 hover:text-[#4F46E5]">
                              <Mail className="w-3 h-3" />
                              {invProf.contactEmail}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-lg text-[#0F172A] flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#4F46E5]" />
                Customer Enquiries ({activeOrdersList.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Product enquiries sent by customers appear here immediately in ₹ INR.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeOrdersCount > 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-indigo-50 text-[#4F46E5] border border-indigo-200">
                  {activeOrdersCount} Active
                </span>
              )}
              {completedActiveOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmClearModal({
                      title: `Clear ${completedActiveOrders.length} completed enquiries?`,
                      description:
                        'Completed and cancelled enquiries will move out of your active list and stay safely in History. Customers retain their own enquiry history.',
                      confirmLabel: 'Clear Completed',
                      tone: 'neutral',
                      action: async () => {
                        await Promise.all(completedActiveOrders.map((o) => setCustomerOrderCleared(o.id, true)));
                        await onRefresh();
                        notify('ok', `Cleared ${completedActiveOrders.length} completed enquiries.`);
                      },
                    })
                  }
                  className="btn-cute-tap px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Clear Completed ({completedActiveOrders.length})
                </button>
              )}
            </div>
          </div>
          {activeOrdersList.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
              No active customer enquiries.
              {orders.length > 0 ? ' Cleared enquiries remain available in the History tab.' : ''}
            </p>
          ) : (
            <div className="space-y-4">
              {activeOrdersList.map((order) => (
                <div key={order.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display font-bold text-sm text-[#0F172A]">{order.customerName}</h4>
                        <span className="text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {order.orderType}
                        </span>
                        <span className="text-xs text-slate-500">· {order.businessName}</span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 mt-1">
                        {order.customerEmail && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#4F46E5]" />
                            {order.customerEmail}
                          </span>
                        )}
                        {order.customerPhone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-[#4F46E5]" />
                            {order.customerPhone}
                          </span>
                        )}
                        <span className="text-slate-500">{formatDateTime(order.createdAt)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${orderStatusBadge(order.status)}`}>
                        {order.status}
                      </span>
                      <p className="font-mono font-bold text-base text-[#0F172A] tabular-nums mt-1">
                        {formatINR(order.totalAmountINR)}
                      </p>
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                    {order.items.map((item, idx) => (
                      <div key={`${order.id}_item_${idx}`} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-700">
                          <span className="font-mono font-semibold">{item.quantity}×</span> {item.productName}
                        </span>
                        <span className="font-mono text-slate-700 tabular-nums">{formatINR(item.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                  {order.notes && (
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">Customer note:</span> {order.notes}
                    </p>
                  )}
                  {order.ownerResponse && (
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-2.5 text-xs text-slate-700">
                      <span className="font-semibold text-[#4F46E5]">Your response:</span> {order.ownerResponse}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <select
                      value={order.status}
                      onChange={async (e) => {
                        const next = e.target.value as OrderStatus;
                        try {
                          await updateCustomerOrderStatus(order, next, order.ownerResponse);
                          const kind = order.orderType === 'enquiry' ? 'Enquiry' : 'Order';
                          await onRefresh();
                          notify('ok', `${kind} updated to "${next}" and ${order.customerName} notified.`);
                        } catch (err: unknown) {
                          notify('err', err instanceof Error ? err.message : 'Could not update enquiry.');
                        }
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                    >
                      {ORDER_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderActionModal({
                          order,
                          status: order.status,
                          ownerResponse: order.ownerResponse || '',
                        })
                      }
                      className="btn-cute-tap px-3 py-1.5 text-xs font-semibold border border-indigo-200 bg-indigo-50 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer"
                    >
                      Add Response / Update
                    </button>
                    <button
                      type="button"
                      disabled={quickMsgBusy === order.id}
                      onClick={() =>
                        void handleOpenDirectThread({
                          key: order.id,
                          receiverId: order.customerId,
                          receiverName: order.customerName,
                          introText: `Hello ${order.customerName}, regarding your ${order.orderType} (${formatINR(order.totalAmountINR)}) with ${order.businessName}.`,
                        })
                      }
                      className="btn-cute-tap inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
                    >
                      {quickMsgBusy === order.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      Message Customer
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await setCustomerOrderCleared(order.id, true);
                          await onRefresh();
                          notify('ok', `Cleared ${order.customerName}'s ${order.orderType} from inbox (kept in History).`);
                        } catch (err: unknown) {
                          notify('err', err instanceof Error ? err.message : 'Could not clear order.');
                        }
                      }}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                      title="Clear from active inbox (preserved in History)"
                    >
                      <X className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-lg text-[#0F172A] flex items-center gap-2">
                <History className="w-5 h-5 text-[#4F46E5]" />
                Activity History
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Unified log of job applications, investor requests, customer enquiries, responses, and outbound email delivery statuses.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'applications', label: `Applications (${applications.length})` },
                  { id: 'investors', label: `Investors (${incomingRequests.length})` },
                  { id: 'orders', label: `Enquiries (${orders.length})` },
                  { id: 'emails', label: `Email Logs (${emailLogs.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                    historyFilter === f.id ? 'bg-white text-[#0F172A]' : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {(historyFilter === 'all' || historyFilter === 'applications') && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Job Applications</h4>
              {applications.length === 0 ? (
                <p className="text-xs text-slate-500">No job application records yet.</p>
              ) : (
                applications.map((a) => (
                  <div key={a.id} className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {a.applicantName} → {a.jobTitle}
                      </p>
                      <p className="text-slate-500">
                        {formatDateTime(a.updatedAt || a.createdAt)}
                        {a.ownerResponse ? ` · Response: ${a.ownerResponse}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {a.ownerCleared && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                          Cleared
                        </span>
                      )}
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${appStatusBadge(a.status)}`}>
                        {a.status}
                      </span>
                      {a.ownerCleared && (
                        <button
                          type="button"
                          onClick={async () => {
                            await setJobApplicationCleared(a.id, false);
                            await onRefresh();
                            notify('ok', `Restored ${a.applicantName}'s application to Job Applications.`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-indigo-200 text-[#4F46E5] rounded-md hover:bg-indigo-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearModal({
                            title: `Permanently delete ${a.applicantName}'s application?`,
                            description: 'This permanently deletes the application record from the database for both you and the applicant.',
                            confirmLabel: 'Delete Permanently',
                            tone: 'danger',
                            action: async () => {
                              await deleteJobApplication(a.id);
                              await onRefresh();
                              notify('ok', `Deleted ${a.applicantName}'s application.`);
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                        title="Delete permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {(historyFilter === 'all' || historyFilter === 'investors') && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Investor &amp; Partner Requests</h4>
              {incomingRequests.length === 0 ? (
                <p className="text-xs text-slate-500">No investor request records yet.</p>
              ) : (
                incomingRequests.map((r) => (
                  <div key={r.id} className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {r.senderName}
                        {typeof r.proposedAmountINR === 'number' && r.proposedAmountINR > 0
                          ? ` · ${formatINR(r.proposedAmountINR)}`
                          : ''}
                      </p>
                      <p className="text-slate-500">
                        {formatDateTime(r.updatedAt || r.createdAt)}
                        {r.ownerResponse ? ` · Response: ${r.ownerResponse}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.ownerCleared && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                          Cleared
                        </span>
                      )}
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${reqStatusBadge(r.status)}`}>
                        {formatRequestStatusLabel(r.status)}
                      </span>
                      {r.ownerCleared && (
                        <button
                          type="button"
                          onClick={async () => {
                            await setConnectionRequestCleared(r.id, false);
                            await onRefresh();
                            notify('ok', `Restored ${r.senderName}'s request to Investor Requests.`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-indigo-200 text-[#4F46E5] rounded-md hover:bg-indigo-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearModal({
                            title: `Permanently delete ${r.senderName}'s request?`,
                            description: 'This permanently deletes the investor request from the database for both parties.',
                            confirmLabel: 'Delete Permanently',
                            tone: 'danger',
                            action: async () => {
                              await deleteConnectionRequest(r.id);
                              await onRefresh();
                              notify('ok', `Deleted ${r.senderName}'s request.`);
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                        title="Delete permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {(historyFilter === 'all' || historyFilter === 'orders') && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer Enquiries</h4>
              {orders.length === 0 ? (
                <p className="text-xs text-slate-500">No customer enquiry records yet.</p>
              ) : (
                orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {o.customerName} · {formatINR(o.totalAmountINR)} ({o.orderType})
                      </p>
                      <p className="text-slate-500">
                        {formatDateTime(o.updatedAt || o.createdAt)}
                        {o.ownerResponse ? ` · Response: ${o.ownerResponse}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {o.ownerCleared && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                          Cleared
                        </span>
                      )}
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${orderStatusBadge(o.status)}`}>
                        {o.status}
                      </span>
                      {o.ownerCleared && (
                        <button
                          type="button"
                          onClick={async () => {
                            await setCustomerOrderCleared(o.id, false);
                            await onRefresh();
                            notify('ok', `Restored ${o.customerName}'s ${o.orderType} to Customer Enquiries.`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-indigo-200 text-[#4F46E5] rounded-md hover:bg-indigo-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearModal({
                            title: `Permanently delete ${o.customerName}'s ${o.orderType}?`,
                            description: 'This permanently deletes the enquiry record from the database for both you and the customer.',
                            confirmLabel: 'Delete Permanently',
                            tone: 'danger',
                            action: async () => {
                              await deleteCustomerOrder(o.id);
                              await onRefresh();
                              notify('ok', `Deleted ${o.customerName}'s ${o.orderType}.`);
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                        title="Delete permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {(historyFilter === 'all' || historyFilter === 'emails') && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email Notification Delivery Logs</h4>
              {emailLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No email notifications logged yet.</p>
              ) : (
                emailLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A] truncate">{log.subject}</p>
                      <p className="text-slate-500">
                        {log.recipientEmail || 'No email on record'} · {log.eventType} · {formatDateTime(log.createdAt)}
                      </p>
                      {log.providerMessage && <p className="text-[11px] text-slate-500 mt-0.5">{log.providerMessage}</p>}
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                        log.status === 'sent'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : log.status === 'failed'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {log.status === 'queued_no_provider' ? 'Queued (No SMTP/API)' : log.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'network' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-3">
                Incoming Requests ({activeIncomingRequests.filter((r) => r.status === 'pending' || r.status === 'pending_review').length})
              </h3>
              <div className="space-y-3">
                {activeIncomingRequests.filter((r) => r.status === 'pending' || r.status === 'pending_review').length === 0 ? (
                  <p className="text-xs text-slate-500">No pending connection requests.</p>
                ) : (
                  activeIncomingRequests
                    .filter((r) => r.status === 'pending' || r.status === 'pending_review')
                    .map((req) => (
                      <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                        <div className="text-xs text-slate-500">{req.senderRole || 'Partner'}</div>
                        <p className="font-semibold text-sm text-[#0F172A]">{req.senderName}</p>
                        {req.message && <p className="text-xs text-slate-600">{req.message}</p>}
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              await respondToConnectionRequest(req, 'accepted');
                              await onRefresh();
                              notify('ok', `Connected with ${req.senderName}.`);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Accept
                          </button>
                          <button
                            onClick={async () => {
                              await respondToConnectionRequest(req, 'rejected');
                              await onRefresh();
                            }}
                            className="px-3 py-1.5 border border-slate-300 text-xs font-medium rounded-lg cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-3">Discover Investors &amp; Partners</h3>
              <div className="space-y-3">
                {investors.filter((inv) => inv.uid !== user.uid).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Registered investor profiles will appear here once investors complete their profile.
                  </p>
                ) : (
                  investors
                    .filter((inv) => inv.uid !== user.uid)
                    .map((inv) => {
                      const alreadyConnected = connections.some((c) => c.participantIds.includes(inv.uid));
                      const alreadyRequested = outgoingRequests.some((r) => r.receiverId === inv.uid && r.status === 'pending');
                      return (
                        <div key={inv.uid} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-sm text-[#0F172A]">{inv.fullName}</p>
                            <p className="text-xs text-slate-500">
                              {inv.organization || 'Independent Investor'} · {inv.ticketSize || 'Flexible'}
                            </p>
                          </div>
                          {alreadyConnected ? (
                            <span className="text-xs font-semibold text-emerald-700">Connected</span>
                          ) : alreadyRequested ? (
                            <span className="text-xs text-slate-500">Pending</span>
                          ) : (
                            <button
                              onClick={() => handleConnectInvestor(inv)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-[#4F46E5] border border-indigo-200 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              Connect
                            </button>
                          )}
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[420px]">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#4F46E5]" />
                <h3 className="font-display font-bold text-sm text-[#0F172A]">Direct Messages</h3>
              </div>
              {connections.length > 0 && (
                <select
                  value={activeConnId || connections[0].id}
                  onChange={(e) => setActiveConnId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {connections.map((c) => {
                    const partner = c.userA === user.uid ? c.userBName : c.userAName;
                    return (
                      <option key={c.id} value={c.id}>
                        {partner}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[320px]">
              {connections.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Accept a connection request or connect with an investor to start messaging.
                </div>
              ) : activeMessages.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No messages yet. Start the conversation below.
                </div>
              ) : (
                activeMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[80%] p-3 rounded-xl text-sm ${
                      m.senderId === user.uid
                        ? 'ml-auto bg-[#0F172A] text-white'
                        : 'bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <p className="text-[11px] opacity-75 mb-0.5">{m.senderName}</p>
                    <p>{m.text}</p>
                  </div>
                ))
              )}
            </div>

            {connections.length > 0 && (
              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a message to your connection..."
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#4F46E5] text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      </motion.div>

      {/* Confirmation Modal for Business Soft Delete */}
      {confirmDeleteBiz && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-[#0F172A]">
                  Remove &ldquo;{confirmDeleteBiz.name}&rdquo;?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  This removes the business storefront and deactivates its listed products, job vacancies, and opportunities from public and customer discovery while safely preserving historical sales, analytics, and job applications.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBiz(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteBiz;
                  setConfirmDeleteBiz(null);
                  await archiveBusinessCascade(target.id, target.ownerId);
                  if (editingBizId === target.id) resetBizForm();
                  await onRefresh();
                  notify('ok', `"${target.name}" removed from public listings (historical analytics preserved).`);
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Job Application Response / Interview Modal */}
      {appActionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveAppModal} className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#0F172A]">
                Update Application — {appActionModal.app.applicantName}
              </h3>
              <button type="button" onClick={() => setAppActionModal(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={appActionModal.status}
                onChange={(e) => setAppActionModal({ ...appActionModal, status: e.target.value as ApplicationStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {APPLICATION_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interview Date &amp; Time (Optional)</label>
              <input
                type="text"
                value={appActionModal.interviewDate}
                onChange={(e) => setAppActionModal({ ...appActionModal, interviewDate: e.target.value })}
                placeholder="e.g. 24 Dec 2026, 11:00 AM IST"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interview Location / Link (Optional)</label>
              <input
                type="text"
                value={appActionModal.interviewNote}
                onChange={(e) => setAppActionModal({ ...appActionModal, interviewNote: e.target.value })}
                placeholder="Store address or video call link"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message / Response to Applicant</label>
              <textarea
                rows={3}
                value={appActionModal.ownerResponse}
                onChange={(e) => setAppActionModal({ ...appActionModal, ownerResponse: e.target.value })}
                placeholder="Share next steps, feedback, or interview instructions..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAppActionModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {savingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save &amp; Notify Applicant
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Investor Request Response Modal */}
      {reqActionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveReqModal} className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#0F172A]">
                Respond to {reqActionModal.req.senderName}
              </h3>
              <button type="button" onClick={() => setReqActionModal(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Request Status</label>
              <select
                value={reqActionModal.status === 'pending' ? 'pending_review' : reqActionModal.status}
                onChange={(e) => setReqActionModal({ ...reqActionModal, status: e.target.value as ConnectionRequestStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {REQUEST_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {formatRequestStatusLabel(st)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Response Message</label>
              <textarea
                rows={3}
                value={reqActionModal.ownerResponse}
                onChange={(e) => setReqActionModal({ ...reqActionModal, ownerResponse: e.target.value })}
                placeholder="Share availability, next steps, or terms to discuss..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReqActionModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {savingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save &amp; Notify Investor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Enquiry Response Modal */}
      {orderActionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveOrderModal} className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#0F172A]">
                Update {orderActionModal.order.orderType === 'enquiry' ? 'Enquiry' : 'Order'} — {orderActionModal.order.customerName}
              </h3>
              <button type="button" onClick={() => setOrderActionModal(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={orderActionModal.status}
                onChange={(e) => setOrderActionModal({ ...orderActionModal, status: e.target.value as OrderStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ORDER_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Note to Customer</label>
              <textarea
                rows={3}
                value={orderActionModal.ownerResponse}
                onChange={(e) => setOrderActionModal({ ...orderActionModal, ownerResponse: e.target.value })}
                placeholder="Share pickup time, delivery estimate, or confirmation details..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOrderActionModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {savingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save &amp; Notify Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal for Clear / Permanent Delete */}
      {confirmClearModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmClearModal.tone === 'danger'
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-indigo-50 text-[#4F46E5]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-[#0F172A]">{confirmClearModal.title}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{confirmClearModal.description}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearingBusy}
                onClick={() => setConfirmClearModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingBusy}
                onClick={async () => {
                  const target = confirmClearModal;
                  setClearingBusy(true);
                  try {
                    await target.action();
                    setConfirmClearModal(null);
                  } catch (err: unknown) {
                    notify('err', err instanceof Error ? err.message : 'Action failed.');
                  } finally {
                    setClearingBusy(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-60 cursor-pointer ${
                  confirmClearModal.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0F172A] hover:bg-[#1E1B4B]'
                }`}
              >
                {clearingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmClearModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Applicant Professional Profile Modal */}
      {applicantProfileModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setApplicantProfileModal(null);
          }}
        >
          <div className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 relative">
            <button
              type="button"
              onClick={() => setApplicantProfileModal(null)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close applicant profile"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-wrap items-center gap-4 pr-8">
              {applicantProfileModal.applicantPhotoUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImg({
                      src: applicantProfileModal.applicantPhotoUrl!,
                      alt: `${applicantProfileModal.applicantName}${applicantProfileModal.applicantHeadline ? ` — ${applicantProfileModal.applicantHeadline}` : ''}`,
                    })
                  }
                  className="shrink-0 rounded-2xl overflow-hidden border border-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                >
                  <SafeImage
                    src={applicantProfileModal.applicantPhotoUrl}
                    alt={applicantProfileModal.applicantName}
                    className="w-20 h-20 object-cover block"
                  />
                </button>
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-indigo-50 border border-indigo-200 text-[#4F46E5] flex items-center justify-center shrink-0">
                  <User className="w-9 h-9" />
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <h3 className="font-display font-bold text-xl text-[#0F172A]">
                  {applicantProfileModal.applicantName}
                </h3>
                {applicantProfileModal.applicantHeadline && (
                  <p className="text-xs font-semibold text-[#4F46E5]">{applicantProfileModal.applicantHeadline}</p>
                )}
                <p className="text-xs text-slate-500">
                  Applied for <strong>{applicantProfileModal.jobTitle}</strong> ·{' '}
                  <span className="font-semibold text-slate-700">{applicantProfileModal.status}</span>
                </p>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 pt-1">
                  {applicantProfileModal.applicantEmail && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3 text-[#4F46E5]" />
                      {applicantProfileModal.applicantEmail}
                    </span>
                  )}
                  {applicantProfileModal.applicantPhone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-[#4F46E5]" />
                      {applicantProfileModal.applicantPhone}
                    </span>
                  )}
                  {(applicantProfileModal.applicantCity || applicantProfileModal.applicantState) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#4F46E5]" />
                      {[applicantProfileModal.applicantCity, applicantProfileModal.applicantState].filter(Boolean).join(', ')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {applicantProfileModal.resumeText && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">About / Summary</h4>
                <p className="text-sm text-slate-700 whitespace-pre-line">{applicantProfileModal.resumeText}</p>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
                <p className="font-bold text-[#0F172A] flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-[#4F46E5]" />
                  Education
                </p>
                <p className="text-slate-700">{applicantProfileModal.qualifications || 'Not specified'}</p>
                {(applicantProfileModal.applicantInstitution || applicantProfileModal.applicantGraduationYear) && (
                  <p className="text-slate-500">
                    {[applicantProfileModal.applicantInstitution, applicantProfileModal.applicantGraduationYear]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
                <p className="font-bold text-[#0F172A]">Experience &amp; Preferences</p>
                <p className="text-slate-700">{applicantProfileModal.experience || 'Open / Entry level'}</p>
                <p className="text-slate-500">
                  {[
                    applicantProfileModal.applicantEmploymentPreference,
                    applicantProfileModal.applicantPreferredLocation
                      ? `Prefers ${applicantProfileModal.applicantPreferredLocation}`
                      : '',
                    applicantProfileModal.applicantExpectedSalaryINR
                      ? `${formatINR(applicantProfileModal.applicantExpectedSalaryINR)}/mo`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No extra preferences listed'}
                </p>
              </div>
            </div>

            {applicantProfileModal.skills && applicantProfileModal.skills.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Skills</h4>
                <div className="flex flex-wrap gap-1.5">
                  {applicantProfileModal.skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-50 text-[#4F46E5] border border-indigo-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {applicantProfileModal.applicantLanguages && applicantProfileModal.applicantLanguages.length > 0 && (
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1">
                  <Languages className="w-3.5 h-3.5 text-[#4F46E5]" />
                  Languages
                </h4>
                <p className="text-xs text-slate-700">{applicantProfileModal.applicantLanguages.join(' · ')}</p>
              </div>
            )}

            {(applicantProfileModal.applicantCertifications ||
              (applicantProfileModal.applicantCertificateItems &&
                applicantProfileModal.applicantCertificateItems.length > 0)) && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-[#4F46E5]" />
                  Certifications
                </h4>
                {applicantProfileModal.applicantCertifications && (
                  <p className="text-xs text-slate-700">{applicantProfileModal.applicantCertifications}</p>
                )}
                {applicantProfileModal.applicantCertificateItems &&
                  applicantProfileModal.applicantCertificateItems.length > 0 && (
                    <div className="space-y-2">
                      {applicantProfileModal.applicantCertificateItems.map((cert) => (
                        <div
                          key={cert.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0F172A] truncate">{cert.fileName}</p>
                            <p className="text-[11px] text-slate-500">
                              {cert.fileType.toUpperCase()} · {Math.max(1, Math.round(cert.sizeBytes / 1024))} KB
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (cert.fileType === 'pdf') {
                                  setPdfPreview({
                                    url: cert.url,
                                    fileName: cert.fileName,
                                    title: `${applicantProfileModal.applicantName} — ${cert.fileName}`,
                                  });
                                } else {
                                  setLightboxImg({
                                    src: cert.url,
                                    alt: `${applicantProfileModal.applicantName} — ${cert.fileName}`,
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#4F46E5]" />
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await downloadStoredAsset({
                                  url: cert.url,
                                  fileName: cert.fileName,
                                  mimeType: cert.mimeType,
                                });
                                if (!ok) notify('err', 'Could not download this certificate.');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {applicantProfileModal.resumeFileName && (
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#4F46E5]" />
                Attached Resume Reference: <strong>{applicantProfileModal.resumeFileName}</strong>
              </p>
            )}

            {applicantProfileModal.coverNote && (
              <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs text-slate-700">
                <span className="font-bold text-[#0F172A]">Cover Note: </span>
                {applicantProfileModal.coverNote}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setApplicantProfileModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
      <PdfViewerModal
        pdfUrl={pdfPreview?.url || null}
        fileName={pdfPreview?.fileName}
        title={pdfPreview?.title}
        onClose={() => setPdfPreview(null)}
      />
    </div>
  );
}

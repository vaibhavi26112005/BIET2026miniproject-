import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  FolderTree,
  LayoutDashboard,
  Link2,
  Menu,
  MessageSquareWarning,
  Package,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AdminAuditLog,
  BusinessImage,
  BusinessOpportunity,
  BusinessProfile,
  CategoryItem,
  Connection,
  ConnectionRequest,
  InvestorProfile,
  Job,
  PlatformSettings,
  Product,
  ProductImage,
  Review,
  UserProfile,
  UserRole,
} from '../../types/index.ts';
import {
  adminCreateBusiness,
  adminModerateReview,
  adminToggleBusinessActive,
  adminToggleUserStatus,
  adminUpdateBusiness,
  adminUpdateUser,
  archiveBusinessCascade,
  createCategory,
  createProduct,
  deleteBusinessImageRecord,
  deleteCategory,
  deleteJob,
  deleteOpportunity,
  deleteProduct,
  deleteProductImageRecord,
  getPlatformSettings,
  listActiveCategories,
  listAdminAllBusinesses,
  listAdminAllConnectionRequests,
  listAdminAllConnections,
  listAdminAllJobs,
  listAdminAllOpportunities,
  listAdminAllProducts,
  listAdminAllReviews,
  listAdminAllUsers,
  listAdminAuditLogs,
  listBusinessImages,
  listProductImages,
  logAdminAction,
  saveBusinessImageRecord,
  savePlatformSettings,
  saveProductImageRecord,
  updateCategory,
  updateJob,
  updateOpportunity,
  updateProduct,
} from '../../services/firestoreService.ts';
import {
  deleteUploadedImageFile,
  uploadBusinessImageFiles,
  uploadProductImageFiles,
} from '../../lib/uploadClient.ts';
import { formatINR } from '../../lib/currency.ts';
import { SafeImage } from '../BrandLogo.tsx';
import { ImageUploader } from '../ImageUploader.tsx';
import { ImageLightbox, LandscapeImage16x9, type LightboxImageState } from '../ImageLightbox.tsx';
import { PdfViewerModal } from '../PdfViewerModal.tsx';
import { PlayNestCatalogImporter } from '../PlayNestCatalogImporter.tsx';
import { MissingProductImagesImporter } from '../MissingProductImagesImporter.tsx';

interface AdminDashboardProps {
  adminUid: string;
  adminEmail: string;
  jobs: Job[];
  investors: InvestorProfile[];
  onRefresh: () => Promise<void>;
}

type AdminSectionId =
  | 'overview'
  | 'users'
  | 'businesses'
  | 'products'
  | 'categories'
  | 'jobs'
  | 'investors'
  | 'opportunities'
  | 'reviews'
  | 'networking'
  | 'reports'
  | 'settings';

const DEFAULT_CATEGORIES = [
  'Food & Bakery',
  'Retail & Fashion',
  'Software & IT Services',
  'Health & Wellness',
  'Manufacturing',
  'Hospitality',
  'Logistics & Supply',
  'Home & Decor',
  'Electronics',
  'Beverages',
];

const SIDEBAR_ITEMS: { id: AdminSectionId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'businesses', label: 'Business Management', icon: Building2 },
  { id: 'products', label: 'Product Management', icon: Package },
  { id: 'categories', label: 'Category Management', icon: FolderTree },
  { id: 'jobs', label: 'Job Management', icon: Briefcase },
  { id: 'investors', label: 'Investor Management', icon: Wallet },
  { id: 'opportunities', label: 'Investment Opportunities', icon: TrendingUp },
  { id: 'reviews', label: 'Reviews and Ratings', icon: MessageSquareWarning },
  { id: 'networking', label: 'Networking Management', icon: Link2 },
  { id: 'reports', label: 'Reports and Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
];

const ALL_ROLES: { id: UserRole; label: string }[] = [
  { id: 'business_owner', label: 'Business Owner' },
  { id: 'customer', label: 'Customer' },
  { id: 'investor', label: 'Investor' },
  { id: 'job_seeker', label: 'Job Seeker' },
];

function formatDate(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string') return ts.slice(0, 10);
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return new Date((ts as { seconds: number }).seconds * 1000).toLocaleDateString('en-IN');
  }
  return '—';
}

export function AdminDashboard({ adminUid, adminEmail, jobs: parentJobs, investors, onRefresh }: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSectionId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [jobs, setJobs] = useState<Job[]>(parentJobs);
  const [opportunities, setOpportunities] = useState<BusinessOpportunity[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [connectionRequests, setConnectionRequests] = useState<ConnectionRequest[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [lightbox, setLightbox] = useState<LightboxImageState | null>(null);
  const [pdfViewer, setPdfViewer] = useState<{ pdfUrl: string; fileName: string; title: string } | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [bizSearch, setBizSearch] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [prodShopFilter, setProdShopFilter] = useState('all');
  const [jobSearch, setJobSearch] = useState('');
  const [jobCityFilter, setJobCityFilter] = useState('');
  const [invSearch, setInvSearch] = useState('');
  const [oppSearch, setOppSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'reported' | 'removed'>('all');
  const [reviewBizFilter, setReviewBizFilter] = useState('all');
  const [netSubTab, setNetSubTab] = useState<'requests' | 'connections'>('requests');
  const [netStatusFilter, setNetStatusFilter] = useState('all');

  // User Edit Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    mobile: '',
    location: '',
    roles: [] as UserRole[],
    status: 'active' as 'active' | 'suspended',
  });
  const [savingUser, setSavingUser] = useState(false);

  // Business Modal
  const [bizModalOpen, setBizModalOpen] = useState(false);
  const [editingBiz, setEditingBiz] = useState<BusinessProfile | null>(null);
  const [savingBiz, setSavingBiz] = useState(false);
  const [uploadingBizImgs, setUploadingBizImgs] = useState(false);
  const [bizUploadProgress, setBizUploadProgress] = useState(0);
  const [pendingLogoFiles, setPendingLogoFiles] = useState<File[]>([]);
  const [pendingShopFiles, setPendingShopFiles] = useState<File[]>([]);
  const [bizImageRecords, setBizImageRecords] = useState<BusinessImage[]>([]);
  const [bizForm, setBizForm] = useState({
    name: '',
    category: 'Food & Bakery',
    description: '',
    logoUrl: '',
    imageUrls: [] as string[],
    contactPhone: '',
    contactEmail: '',
    address: '',
    location: 'Bengaluru, KA',
    workingHours: 'Mon–Sat · 9:00 AM – 8:00 PM',
    website: '',
  });
  const [deleteBizTarget, setDeleteBizTarget] = useState<BusinessProfile | null>(null);
  const [deletingBiz, setDeletingBiz] = useState(false);

  // Product Modal (single complete editable form)
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [savingProd, setSavingProd] = useState(false);
  const [uploadingProdImgs, setUploadingProdImgs] = useState(false);
  const [prodUploadProgress, setProdUploadProgress] = useState(0);
  const [pendingProdFiles, setPendingProdFiles] = useState<File[]>([]);
  const [prodImageRecords, setProdImageRecords] = useState<ProductImage[]>([]);
  const [prodForm, setProdForm] = useState({
    businessId: '',
    name: '',
    description: '',
    category: 'Food & Bakery',
    price: '',
    stockQuantity: '10',
    availability: 'In Stock' as 'In Stock' | 'Low Stock' | 'Out of Stock',
    isActive: true,
    imageUrls: [] as string[],
  });
  const [deleteProdTarget, setDeleteProdTarget] = useState<Product | null>(null);

  // Category Form
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [catForm, setCatForm] = useState({ name: '', scope: 'both' as 'business' | 'product' | 'both', description: '' });

  // Job Edit Modal
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [jobForm, setJobForm] = useState({
    title: '',
    description: '',
    city: '',
    state: '',
    location: '',
    category: '',
    qualifications: '',
    experience: '',
    salaryRange: '',
    employmentType: 'Full-time' as Job['employmentType'],
    skills: '',
    deadline: '',
    isActive: true,
  });

  // Review moderation reason modal
  const [modReviewTarget, setModReviewTarget] = useState<Review | null>(null);
  const [modReason, setModReason] = useState('');

  // Settings Form
  const [settingsForm, setSettingsForm] = useState<Omit<PlatformSettings, 'id' | 'updatedAt'>>({
    platformName: 'BIZCONNECT AI',
    supportEmail: 'support@bizconnect.in',
    defaultCurrency: 'INR',
    maxPdfUploadKB: 650,
    maintenanceMode: false,
    allowNewRegistrations: true,
    autoApproveBusinesses: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [u, b, p, c, j, o, r, reqs, conns, logs, settings] = await Promise.all([
        listAdminAllUsers(),
        listAdminAllBusinesses(),
        listAdminAllProducts(),
        listActiveCategories(),
        listAdminAllJobs(),
        listAdminAllOpportunities(),
        listAdminAllReviews(),
        listAdminAllConnectionRequests(),
        listAdminAllConnections(),
        listAdminAuditLogs(),
        getPlatformSettings(),
      ]);
      setUsers(u);
      setBusinesses(b);
      setProducts(p);
      setCategories(c);
      setJobs(j);
      setOpportunities(o);
      setReviews(r);
      setConnectionRequests(reqs);
      setConnections(conns);
      setAuditLogs(logs);
      if (settings) {
        setSettingsForm({
          platformName: settings.platformName || 'BIZCONNECT AI',
          supportEmail: settings.supportEmail || 'support@bizconnect.in',
          defaultCurrency: 'INR',
          maxPdfUploadKB: settings.maxPdfUploadKB || 650,
          maintenanceMode: Boolean(settings.maintenanceMode),
          allowNewRegistrations: settings.allowNewRegistrations ?? true,
          autoApproveBusinesses: settings.autoApproveBusinesses ?? true,
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Admin query failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const audit = async (
    action: string,
    targetType: AdminAuditLog['targetType'],
    targetId: string,
    summary: string,
  ) => {
    await logAdminAction({
      adminUid,
      adminEmail,
      action,
      targetType,
      targetId,
      summary,
    });
  };

  const categoryOptions = useMemo(() => {
    const names = new Set<string>(DEFAULT_CATEGORIES);
    categories.filter((c) => c.isActive).forEach((c) => names.add(c.name));
    businesses.forEach((b) => names.add(b.category));
    products.forEach((p) => names.add(p.category));
    return Array.from(names).sort();
  }, [categories, businesses, products]);

  const businessById = useMemo(() => {
    const m = new Map<string, BusinessProfile>();
    businesses.forEach((b) => m.set(b.id, b));
    return m;
  }, [businesses]);

  // Computed KPIs
  const kpis = useMemo(() => {
    const owners = users.filter((u) => u.roles.includes('business_owner')).length;
    const customers = users.filter((u) => u.roles.includes('customer')).length;
    const invCount = users.filter((u) => u.roles.includes('investor')).length;
    const seekers = users.filter((u) => u.roles.includes('job_seeker')).length;
    const activeJobs = jobs.filter((j) => j.isActive).length;
    const reportedReviews = reviews.filter((r) => r.reported).length;
    return {
      totalUsers: users.length,
      owners,
      customers,
      invCount,
      seekers,
      totalBusinesses: businesses.length,
      totalProducts: products.length,
      activeJobs,
      totalOpportunities: opportunities.length,
      totalRequests: connectionRequests.length,
      totalConnections: connections.length,
      reportedReviews,
    };
  }, [users, businesses, products, jobs, opportunities, connectionRequests, connections, reviews]);

  // Filtered Lists
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const mQ = !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.roles.join(' ').toLowerCase().includes(q);
      const mR = userRoleFilter === 'all' || u.roles.includes(userRoleFilter as UserRole);
      return mQ && mR;
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredBusinesses = useMemo(() => {
    const q = bizSearch.trim().toLowerCase();
    return businesses.filter(
      (b) => !q || b.name.toLowerCase().includes(q) || b.category.toLowerCase().includes(q) || b.location.toLowerCase().includes(q),
    );
  }, [businesses, bizSearch]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      const mShop = prodShopFilter === 'all' || p.businessId === prodShopFilter;
      const mQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.businessName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      return mShop && mQ;
    });
  }, [products, prodShopFilter, prodSearch]);

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    const cityQ = jobCityFilter.trim().toLowerCase();
    return jobs.filter((j) => {
      const mQ = !q || j.title.toLowerCase().includes(q) || j.businessName.toLowerCase().includes(q) || (j.category || '').toLowerCase().includes(q);
      const mC = !cityQ || `${j.city || ''} ${j.state || ''} ${j.location}`.toLowerCase().includes(cityQ);
      return mQ && mC;
    });
  }, [jobs, jobSearch, jobCityFilter]);

  const filteredInvestors = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return investors.filter(
      (inv) =>
        !q ||
        inv.fullName.toLowerCase().includes(q) ||
        (inv.organization || '').toLowerCase().includes(q) ||
        (inv.location || '').toLowerCase().includes(q) ||
        inv.focusIndustries.join(' ').toLowerCase().includes(q),
    );
  }, [investors, invSearch]);

  const filteredOpportunities = useMemo(() => {
    const q = oppSearch.trim().toLowerCase();
    return opportunities.filter(
      (o) => !q || o.title.toLowerCase().includes(q) || o.businessName.toLowerCase().includes(q) || o.industry.toLowerCase().includes(q),
    );
  }, [opportunities, oppSearch]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      const mBiz = reviewBizFilter === 'all' || r.businessId === reviewBizFilter;
      const mState =
        reviewFilter === 'all' ||
        (reviewFilter === 'reported' && r.reported) ||
        (reviewFilter === 'removed' && !r.isActive);
      return mBiz && mState;
    });
  }, [reviews, reviewBizFilter, reviewFilter]);

  const filteredRequests = useMemo(() => {
    return connectionRequests.filter((r) => netStatusFilter === 'all' || r.status === netStatusFilter);
  }, [connectionRequests, netStatusFilter]);

  // ---------- USER ACTIONS ----------
  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setUserForm({
      fullName: u.fullName,
      mobile: u.mobile || '',
      location: u.location || '',
      roles: [...u.roles],
      status: u.status,
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (userForm.roles.length === 0) {
      setFeedback({ type: 'err', text: 'Select at least one role for the user.' });
      return;
    }
    setSavingUser(true);
    try {
      await adminUpdateUser(editingUser.uid, {
        fullName: userForm.fullName,
        mobile: userForm.mobile,
        location: userForm.location,
        roles: userForm.roles,
        activeRole: userForm.roles.includes(editingUser.activeRole as UserRole) ? editingUser.activeRole : userForm.roles[0],
        status: userForm.status,
      });
      await audit('user_updated', 'user', editingUser.uid, `Updated account "${userForm.fullName}" (${editingUser.email})`);
      setFeedback({ type: 'ok', text: `User "${userForm.fullName}" updated successfully.` });
      setEditingUser(null);
      await loadAdminData();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update user.' });
    } finally {
      setSavingUser(false);
    }
  };

  // ---------- BUSINESS ACTIONS ----------
  const persistBusinessFiles = async (businessId: string, ownerId: string, files: File[], imageType: 'logo' | 'shop') => {
    if (files.length === 0) return [];
    setUploadingBizImgs(true);
    setBizUploadProgress(5);
    try {
      const uploaded = await uploadBusinessImageFiles({
        businessId,
        imageType,
        files,
        onProgress: setBizUploadProgress,
      });
      for (const item of uploaded) {
        await saveBusinessImageRecord({
          businessId,
          ownerId,
          imageType,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
        });
      }
      return uploaded.map((u) => u.imageUrl);
    } finally {
      setUploadingBizImgs(false);
      setBizUploadProgress(0);
    }
  };

  const openAddBusinessModal = () => {
    setEditingBiz(null);
    setBizImageRecords([]);
    setPendingLogoFiles([]);
    setPendingShopFiles([]);
    setBizForm({
      name: '',
      category: categoryOptions[0] || 'Food & Bakery',
      description: '',
      logoUrl: '',
      imageUrls: [],
      contactPhone: '',
      contactEmail: '',
      address: '',
      location: 'Bengaluru, KA',
      workingHours: 'Mon–Sat · 9:00 AM – 8:00 PM',
      website: '',
    });
    setBizModalOpen(true);
  };

  const openEditBusinessModal = async (biz: BusinessProfile) => {
    setEditingBiz(biz);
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
      location: biz.location || '',
      workingHours: biz.workingHours || '',
      website: biz.website || '',
    });
    setBizModalOpen(true);
    setBizImageRecords(await listBusinessImages(biz.id));
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBiz(true);
    setFeedback(null);
    try {
      if (editingBiz) {
        let nextLogoUrl = bizForm.logoUrl;
        let nextShopUrls = [...bizForm.imageUrls];
        if (pendingLogoFiles.length > 0) {
          const uploadedLogos = await persistBusinessFiles(editingBiz.id, editingBiz.ownerId, pendingLogoFiles, 'logo');
          if (uploadedLogos[0]) nextLogoUrl = uploadedLogos[0];
        }
        if (pendingShopFiles.length > 0) {
          const uploadedShops = await persistBusinessFiles(editingBiz.id, editingBiz.ownerId, pendingShopFiles, 'shop');
          nextShopUrls = [...nextShopUrls, ...uploadedShops];
        }
        await adminUpdateBusiness(editingBiz.id, {
          name: bizForm.name.trim(),
          category: bizForm.category,
          description: bizForm.description.trim(),
          logoUrl: nextLogoUrl,
          imageUrls: nextShopUrls,
          contactPhone: bizForm.contactPhone.trim(),
          contactEmail: bizForm.contactEmail.trim(),
          address: bizForm.address.trim(),
          location: bizForm.location.trim(),
          workingHours: bizForm.workingHours.trim(),
          website: bizForm.website.trim(),
        });
        await audit('business_updated', 'business', editingBiz.id, `Updated business "${bizForm.name.trim()}"`);
        setFeedback({ type: 'ok', text: `"${bizForm.name.trim()}" updated successfully.` });
      } else {
        const newId = await adminCreateBusiness({
          ownerId: adminUid,
          name: bizForm.name.trim(),
          category: bizForm.category,
          description: bizForm.description.trim(),
          logoUrl: '',
          imageUrls: [],
          contactPhone: bizForm.contactPhone.trim(),
          contactEmail: bizForm.contactEmail.trim(),
          address: bizForm.address.trim(),
          location: bizForm.location.trim() || 'Bengaluru, KA',
          workingHours: bizForm.workingHours.trim(),
          website: bizForm.website.trim(),
          isSample: false,
        });
        if (newId) {
          const uploadedLogos = await persistBusinessFiles(newId, adminUid, pendingLogoFiles, 'logo');
          const uploadedShops = await persistBusinessFiles(newId, adminUid, pendingShopFiles, 'shop');
          if (uploadedLogos[0] || uploadedShops.length > 0) {
            await adminUpdateBusiness(newId, {
              logoUrl: uploadedLogos[0] || '',
              imageUrls: uploadedShops,
            });
          }
          await audit('business_created', 'business', newId, `Created business "${bizForm.name.trim()}"`);
        }
        setFeedback({ type: 'ok', text: `New business "${bizForm.name.trim()}" added.` });
      }
      setBizModalOpen(false);
      await loadAdminData();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save business.' });
    } finally {
      setSavingBiz(false);
    }
  };

  const handleConfirmDeleteBusiness = async () => {
    if (!deleteBizTarget) return;
    setDeletingBiz(true);
    try {
      await archiveBusinessCascade(deleteBizTarget.id, deleteBizTarget.ownerId);
      await audit('business_archived', 'business', deleteBizTarget.id, `Archived business "${deleteBizTarget.name}"`);
      setFeedback({ type: 'ok', text: `"${deleteBizTarget.name}" archived and hidden from public listings.` });
      setDeleteBizTarget(null);
      await loadAdminData();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to archive business.' });
    } finally {
      setDeletingBiz(false);
    }
  };

  // ---------- PRODUCT ACTIONS (SINGLE COMPLETE FORM) ----------
  const persistProductFiles = async (productId: string, businessId: string, ownerId: string, files: File[]) => {
    if (files.length === 0) return [];
    setUploadingProdImgs(true);
    setProdUploadProgress(5);
    try {
      const uploaded = await uploadProductImageFiles({
        productId,
        files,
        onProgress: setProdUploadProgress,
      });
      for (let i = 0; i < uploaded.length; i++) {
        const item = uploaded[i];
        await saveProductImageRecord({
          productId,
          businessId,
          ownerId,
          imageUrl: item.imageUrl,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          sortOrder: prodImageRecords.length + i,
        });
      }
      return uploaded.map((u) => u.imageUrl);
    } finally {
      setUploadingProdImgs(false);
      setProdUploadProgress(0);
    }
  };

  const openAddProductModal = () => {
    setEditingProd(null);
    setPendingProdFiles([]);
    setProdImageRecords([]);
    setProdForm({
      businessId: businesses[0]?.id || '',
      name: '',
      description: '',
      category: categoryOptions[0] || 'Food & Bakery',
      price: '',
      stockQuantity: '10',
      availability: 'In Stock',
      isActive: true,
      imageUrls: [],
    });
    setProdModalOpen(true);
  };

  const openEditProductModal = async (prod: Product) => {
    setEditingProd(prod);
    setPendingProdFiles([]);
    setProdForm({
      businessId: prod.businessId,
      name: prod.name,
      description: prod.description || '',
      category: prod.category,
      price: String(prod.price),
      stockQuantity: String(prod.stockQuantity),
      availability: prod.availability,
      isActive: prod.isActive,
      imageUrls: prod.imageUrls || [],
    });
    setProdModalOpen(true);
    setProdImageRecords(await listProductImages(prod.id));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBiz = businessById.get(prodForm.businessId);
    if (!targetBiz) {
      setFeedback({ type: 'err', text: 'Select a valid business/shop for this product.' });
      return;
    }
    const priceNum = Number(prodForm.price);
    const stockNum = Number(prodForm.stockQuantity);
    if (Number.isNaN(priceNum) || priceNum < 0 || Number.isNaN(stockNum) || stockNum < 0) {
      setFeedback({ type: 'err', text: 'Enter valid non-negative INR price and stock quantity.' });
      return;
    }
    setSavingProd(true);
    setFeedback(null);
    try {
      if (editingProd) {
        let nextUrls = [...prodForm.imageUrls];
        if (pendingProdFiles.length > 0) {
          const uploaded = await persistProductFiles(editingProd.id, targetBiz.id, targetBiz.ownerId, pendingProdFiles);
          nextUrls = [...nextUrls, ...uploaded];
        }
        await updateProduct(editingProd.id, {
          businessId: targetBiz.id,
          ownerId: targetBiz.ownerId,
          businessName: targetBiz.name,
          businessLocation: targetBiz.location,
          name: prodForm.name.trim(),
          description: prodForm.description.trim(),
          category: prodForm.category,
          price: priceNum,
          stockQuantity: stockNum,
          availability: prodForm.availability,
          isActive: prodForm.isActive,
          imageUrls: nextUrls,
        });
        await audit('product_updated', 'product', editingProd.id, `Updated product "${prodForm.name.trim()}" (${targetBiz.name})`);
        setFeedback({ type: 'ok', text: `Product "${prodForm.name.trim()}" updated successfully.` });
      } else {
        const newId = await createProduct({
          businessId: targetBiz.id,
          businessName: targetBiz.name,
          businessLocation: targetBiz.location,
          ownerId: targetBiz.ownerId,
          name: prodForm.name.trim(),
          description: prodForm.description.trim(),
          category: prodForm.category,
          price: priceNum,
          stockQuantity: stockNum,
          availability: prodForm.availability,
          imageUrls: [],
          isSample: false,
        });
        if (newId && pendingProdFiles.length > 0) {
          const uploaded = await persistProductFiles(newId, targetBiz.id, targetBiz.ownerId, pendingProdFiles);
          if (uploaded.length > 0) {
            await updateProduct(newId, { imageUrls: uploaded });
          }
        }
        if (newId) {
          await audit('product_created', 'product', newId, `Created product "${prodForm.name.trim()}" under ${targetBiz.name}`);
        }
        setFeedback({ type: 'ok', text: `Product "${prodForm.name.trim()}" added to ${targetBiz.name}.` });
      }
      setProdModalOpen(false);
      await loadAdminData();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save product.' });
    } finally {
      setSavingProd(false);
    }
  };

  // ---------- CATEGORY ACTIONS ----------
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    try {
      if (editingCat) {
        await updateCategory(editingCat.id, {
          name: catForm.name.trim(),
          scope: catForm.scope,
          description: catForm.description.trim(),
        });
        await audit('category_updated', 'category', editingCat.id, `Updated category "${catForm.name.trim()}"`);
        setFeedback({ type: 'ok', text: `Category "${catForm.name.trim()}" updated.` });
      } else {
        const id = await createCategory({
          name: catForm.name.trim(),
          scope: catForm.scope,
          description: catForm.description.trim(),
        });
        await audit('category_created', 'category', id || 'new', `Added category "${catForm.name.trim()}"`);
        setFeedback({ type: 'ok', text: `Category "${catForm.name.trim()}" added.` });
      }
      setEditingCat(null);
      setCatForm({ name: '', scope: 'both', description: '' });
      await loadAdminData();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save category.' });
    }
  };

  // ---------- JOB ACTIONS ----------
  const openEditJob = (j: Job) => {
    setEditingJob(j);
    setJobForm({
      title: j.title,
      description: j.description,
      city: j.city || '',
      state: j.state || '',
      location: j.location,
      category: j.category || '',
      qualifications: j.qualifications || '',
      experience: j.experience || '',
      salaryRange: j.salaryRange || '',
      employmentType: j.employmentType,
      skills: j.skills.join(', '),
      deadline: j.deadline || '',
      isActive: j.isActive,
    });
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJob) return;
    try {
      await updateJob(editingJob.id, {
        title: jobForm.title.trim(),
        description: jobForm.description.trim(),
        city: jobForm.city.trim(),
        state: jobForm.state.trim(),
        location: jobForm.location.trim() || [jobForm.city, jobForm.state].filter(Boolean).join(', '),
        category: jobForm.category.trim(),
        qualifications: jobForm.qualifications.trim(),
        experience: jobForm.experience.trim(),
        salaryRange: jobForm.salaryRange.trim(),
        employmentType: jobForm.employmentType,
        skills: jobForm.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20),
        deadline: jobForm.deadline.trim(),
        isActive: jobForm.isActive,
      });
      await audit('job_updated', 'job', editingJob.id, `Updated job "${jobForm.title.trim()}"`);
      setFeedback({ type: 'ok', text: `Job "${jobForm.title.trim()}" updated.` });
      setEditingJob(null);
      await loadAdminData();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update job.' });
    }
  };

  // ---------- SETTINGS ----------
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await savePlatformSettings({
        ...settingsForm,
        defaultCurrency: 'INR',
        maxPdfUploadKB: Math.min(Math.max(Number(settingsForm.maxPdfUploadKB) || 650, 50), 10240),
      });
      await audit('settings_updated', 'settings', 'global', `Updated platform settings (${settingsForm.platformName}, max PDF ${settingsForm.maxPdfUploadKB} KB)`);
      setFeedback({ type: 'ok', text: 'Platform settings saved permanently.' });
      await loadAdminData();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save platform settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  // Analytics breakdowns
  const reportsData = useMemo(() => {
    const byCat = new Map<string, number>();
    businesses.forEach((b) => byCat.set(b.category, (byCat.get(b.category) || 0) + 1));
    const byCity = new Map<string, number>();
    businesses.forEach((b) => {
      const city = b.location.split(',')[0]?.trim() || 'Unknown';
      byCity.set(city, (byCity.get(city) || 0) + 1);
    });
    const availCounts = {
      'In Stock': products.filter((p) => p.availability === 'In Stock').length,
      'Low Stock': products.filter((p) => p.availability === 'Low Stock').length,
      'Out of Stock': products.filter((p) => p.availability === 'Out of Stock').length,
    };
    const totalFundingINR = opportunities.reduce((sum, o) => sum + (o.requiredAmountINR || 0), 0);
    return {
      byCategory: Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]),
      byCity: Array.from(byCity.entries()).sort((a, b) => b[1] - a[1]),
      availCounts,
      totalFundingINR,
      oppsWithPdf: opportunities.filter((o) => Boolean(o.pdfUrl)).length,
    };
  }, [businesses, products, opportunities]);

  const activeNavMeta = SIDEBAR_ITEMS.find((i) => i.id === section) || SIDEBAR_ITEMS[0];

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
        Loading Administrator Control Panel...
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      {/* Mobile Sidebar Toggle */}
      <div className="lg:hidden w-full flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-3">
        <span className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-2">
          <activeNavMeta.icon className="w-4 h-4 text-[#4F46E5]" />
          {activeNavMeta.label}
        </span>
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          Menu
        </button>
      </div>

      {/* 12-Section Admin Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-64 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 lg:sticky lg:top-20`}
      >
        <div className="px-3 py-2 mb-2 border-b border-slate-100">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Admin Console</p>
          <p className="text-xs font-medium text-[#0F172A] truncate mt-0.5">{adminEmail}</p>
        </div>
        <nav className="space-y-0.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const badge =
              item.id === 'reviews' && kpis.reportedReviews > 0
                ? kpis.reportedReviews
                : item.id === 'networking'
                  ? connectionRequests.filter((r) => r.status === 'pending').length
                  : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                      active ? 'bg-indigo-500 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Panel Content */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>
        )}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {feedback.text}
            </span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 1. DASHBOARD OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="font-display text-xl font-bold text-[#0F172A]">Dashboard Overview</h2>
              <p className="text-xs text-slate-500 mt-0.5">Live ecosystem metrics read directly from the database.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5 mt-5">
                {[
                  { label: 'Total Users', value: kpis.totalUsers, target: 'users' as AdminSectionId, icon: Users },
                  { label: 'Business Owners', value: kpis.owners, target: 'users' as AdminSectionId, icon: ShieldAlert },
                  { label: 'Customers', value: kpis.customers, target: 'users' as AdminSectionId, icon: Users },
                  { label: 'Investors', value: kpis.invCount, target: 'investors' as AdminSectionId, icon: Wallet },
                  { label: 'Job Seekers', value: kpis.seekers, target: 'users' as AdminSectionId, icon: Briefcase },
                  { label: 'Businesses', value: kpis.totalBusinesses, target: 'businesses' as AdminSectionId, icon: Building2 },
                  { label: 'Products', value: kpis.totalProducts, target: 'products' as AdminSectionId, icon: Package },
                  { label: 'Active Jobs', value: kpis.activeJobs, target: 'jobs' as AdminSectionId, icon: Briefcase },
                  { label: 'Opportunities', value: kpis.totalOpportunities, target: 'opportunities' as AdminSectionId, icon: TrendingUp },
                  { label: 'Connection Requests', value: kpis.totalRequests, target: 'networking' as AdminSectionId, icon: Link2 },
                  { label: 'Accepted Connections', value: kpis.totalConnections, target: 'networking' as AdminSectionId, icon: CheckCircle2 },
                  { label: 'Reported Reviews', value: kpis.reportedReviews, target: 'reviews' as AdminSectionId, icon: MessageSquareWarning },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <button
                      key={stat.label}
                      type="button"
                      onClick={() => setSection(stat.target)}
                      className="text-left p-4 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-indigo-300 transition-colors cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-[#4F46E5] mb-2" />
                      <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
                      <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums mt-0.5">{stat.value}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#4F46E5]" />
                  Recent Admin Audit Activity
                </h3>
                <button
                  type="button"
                  onClick={() => setSection('reports')}
                  className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>
              {auditLogs.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No admin actions recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {auditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] truncate">{log.summary}</p>
                        <p className="text-slate-500">
                          {log.action} · {log.adminEmail}
                        </p>
                      </div>
                      <span className="text-slate-400 shrink-0 tabular-nums">{formatDate(log.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. USER MANAGEMENT */}
        {section === 'users' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">User Management</h2>
                <p className="text-xs text-slate-500">Search accounts, manage assigned roles, and suspend or reactivate access.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, role..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52"
                  />
                </div>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Roles</option>
                  {ALL_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Roles</th>
                    <th className="py-2.5 px-4">Location</th>
                    <th className="py-2.5 px-4">Registered</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{u.fullName}</p>
                        <p className="text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{u.roles.map((r) => r.replace('_', ' ')).join(', ')}</td>
                      <td className="py-3 px-4 text-slate-500">{u.location || '—'}</td>
                      <td className="py-3 px-4 text-slate-500 tabular-nums">{formatDate(u.createdAt)}</td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold capitalize ${u.status === 'active' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = u.status === 'active' ? 'suspended' : 'active';
                              await adminToggleUserStatus(u.uid, nextStatus);
                              await audit('user_status_changed', 'user', u.uid, `Set "${u.fullName}" to ${nextStatus}`);
                              await loadAdminData();
                            }}
                            className="px-2.5 py-1 border border-slate-300 rounded-md font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. BUSINESS MANAGEMENT */}
        {section === 'businesses' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Business Management</h2>
                <p className="text-xs text-slate-500">Add, edit 16:9 photos &amp; details, hide/restore, or archive businesses.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={bizSearch}
                    onChange={(e) => setBizSearch(e.target.value)}
                    placeholder="Search businesses..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-48"
                  />
                </div>
                <button
                  type="button"
                  onClick={openAddBusinessModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Business
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Business (16:9)</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Location</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBusinesses.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-24 shrink-0">
                            <LandscapeImage16x9
                              src={b.imageUrls?.[0] || b.logoUrl}
                              alt={b.name}
                              fallbackTitle={b.name}
                              className="rounded-lg"
                              onExpand={() => setLightbox({ src: b.imageUrls?.[0] || b.logoUrl || '', alt: b.name })}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0F172A] truncate">{b.name}</p>
                            <p className="text-slate-500 truncate">{b.contactEmail || b.contactPhone || 'No contact'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{b.category}</td>
                      <td className="py-3 px-4 text-slate-500">{b.location}</td>
                      <td className="py-3 px-4 font-semibold">
                        <span className={b.isActive ? 'text-emerald-700' : 'text-amber-700'}>
                          {b.isActive ? 'Active' : 'Hidden'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openEditBusinessModal(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminToggleBusinessActive(b.id, !b.isActive);
                              await audit('business_visibility', 'business', b.id, `${!b.isActive ? 'Restored' : 'Hid'} "${b.name}"`);
                              await loadAdminData();
                              await onRefresh();
                            }}
                            className="px-2.5 py-1 border border-slate-300 rounded-md font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            {b.isActive ? 'Hide' : 'Restore'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteBizTarget(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-rose-700 border border-rose-200 rounded-md font-semibold hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. PRODUCT MANAGEMENT (Shop filter + Search + ONE complete editable form) */}
        {section === 'products' && (
          <div className="space-y-6">
            <MissingProductImagesImporter
              businesses={businesses}
              products={products}
              currentUserUid={adminUid}
              isAdmin
              onComplete={async () => {
                await loadAdminData();
                await onRefresh();
              }}
              onAudit={(action, targetType, targetId, summary) =>
                audit(action, targetType as AdminAuditLog['targetType'], targetId, summary)
              }
            />
            <PlayNestCatalogImporter
              businesses={businesses}
              products={products}
              currentUserUid={adminUid}
              isAdmin
              onComplete={async () => {
                await loadAdminData();
                await onRefresh();
              }}
              onAudit={(action, targetType, targetId, summary) =>
                audit(action, targetType as AdminAuditLog['targetType'], targetId, summary)
              }
            />
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Product Management</h2>
                <p className="text-xs text-slate-500">Filter by shop, search globally, and edit all product fields &amp; 16:9 images in one complete form.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={prodShopFilter}
                  onChange={(e) => setProdShopFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Shops ({businesses.length})</option>
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Search products..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={openAddProductModal}
                  disabled={businesses.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Product
                </button>
              </div>
            </div>
            {filteredProducts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">No products match the selected shop or search query.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Product (16:9)</th>
                      <th className="py-2.5 px-4">Business</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Price (INR)</th>
                      <th className="py-2.5 px-4">Stock</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-24 shrink-0">
                              <LandscapeImage16x9
                                src={p.imageUrls?.[0]}
                                alt={p.name}
                                fallbackTitle={p.name}
                                className="rounded-lg"
                                onExpand={() => setLightbox({ src: p.imageUrls?.[0] || '', alt: p.name })}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A] truncate">{p.name}</p>
                              <p className="text-slate-500 line-clamp-1">{p.description || 'No description'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{p.businessName}</td>
                        <td className="py-3 px-4 text-slate-600">{p.category}</td>
                        <td className="py-3 px-4 font-mono font-bold text-[#0F172A] tabular-nums">{formatINR(p.price)}</td>
                        <td className="py-3 px-4 tabular-nums">
                          {p.stockQuantity} · <span className="text-slate-500">{p.availability}</span>
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          <span className={p.isActive ? 'text-emerald-700' : 'text-amber-700'}>
                            {p.isActive ? 'Active' : 'Hidden'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openEditProductModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteProdTarget(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-rose-700 border border-rose-200 rounded-md font-semibold hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          </div>
        )}

        {/* 5. CATEGORY MANAGEMENT */}
        {section === 'categories' && (
          <div className="grid lg:grid-cols-3 gap-5 items-start">
            <form onSubmit={handleSaveCategory} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="font-display font-bold text-base text-[#0F172A]">
                {editingCat ? `Edit Category — ${editingCat.name}` : 'Add Category'}
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="e.g. Organic Groceries"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Scope</label>
                <select
                  value={catForm.scope}
                  onChange={(e) => setCatForm({ ...catForm, scope: e.target.value as 'business' | 'product' | 'both' })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="both">Business &amp; Product</option>
                  <option value="business">Business Only</option>
                  <option value="product">Product Only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                >
                  {editingCat ? 'Update Category' : 'Add Category'}
                </button>
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setCatForm({ name: '', scope: 'both', description: '' });
                    }}
                    className="px-3 py-2 border border-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="font-display font-bold text-base text-[#0F172A]">Platform Categories ({categories.length})</h3>
                <p className="text-xs text-slate-500">Custom categories managed here appear in Business &amp; Product dropdowns.</p>
              </div>
              {categories.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No custom categories saved yet. Default ecosystem categories are active.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {categories.map((cat) => (
                    <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#0F172A]">
                          {cat.name} · <span className="text-xs font-normal text-slate-500 capitalize">{cat.scope}</span>
                        </p>
                        {cat.description && <p className="text-xs text-slate-500 mt-0.5">{cat.description}</p>}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCat(cat);
                            setCatForm({ name: cat.name, scope: cat.scope, description: cat.description || '' });
                          }}
                          className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-md cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateCategory(cat.id, { isActive: !cat.isActive });
                            await audit('category_toggled', 'category', cat.id, `${!cat.isActive ? 'Enabled' : 'Disabled'} category "${cat.name}"`);
                            await loadAdminData();
                          }}
                          className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-md cursor-pointer"
                        >
                          {cat.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCategory(cat.id);
                            await audit('category_deleted', 'category', cat.id, `Deleted category "${cat.name}"`);
                            await loadAdminData();
                          }}
                          className="p-1.5 text-rose-600 border border-rose-200 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 6. JOB MANAGEMENT */}
        {section === 'jobs' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Job Management</h2>
                <p className="text-xs text-slate-500">Moderate active job listings, update city/skills/salary, or archive outdated openings.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search title, company..."
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44"
                />
                <input
                  type="text"
                  value={jobCityFilter}
                  onChange={(e) => setJobCityFilter(e.target.value)}
                  placeholder="Filter city/state..."
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-36"
                />
              </div>
            </div>
            {filteredJobs.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No job postings found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Role &amp; Business</th>
                      <th className="py-2.5 px-4">City / Location</th>
                      <th className="py-2.5 px-4">Type &amp; Salary</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredJobs.map((j) => (
                      <tr key={j.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0F172A]">{j.title}</p>
                          <p className="text-slate-500">{j.businessName}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{j.city ? `${j.city}${j.state ? `, ${j.state}` : ''}` : j.location}</td>
                        <td className="py-3 px-4">
                          <span className="text-slate-700">{j.employmentType}</span>
                          {j.salaryRange && <p className="font-mono text-[#4F46E5] font-semibold">{j.salaryRange}</p>}
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          <span className={j.isActive ? 'text-emerald-700' : 'text-amber-700'}>{j.isActive ? 'Active' : 'Inactive'}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditJob(j)}
                              className="px-2.5 py-1 border border-slate-300 rounded-md font-semibold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateJob(j.id, { isActive: !j.isActive });
                                await audit('job_toggled', 'job', j.id, `${!j.isActive ? 'Activated' : 'Deactivated'} job "${j.title}"`);
                                await loadAdminData();
                                await onRefresh();
                              }}
                              className="px-2.5 py-1 border border-slate-300 rounded-md font-semibold cursor-pointer"
                            >
                              {j.isActive ? 'Pause' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteJob(j.id);
                                await audit('job_deleted', 'job', j.id, `Removed job "${j.title}"`);
                                await loadAdminData();
                                await onRefresh();
                              }}
                              className="p-1.5 text-rose-600 border border-rose-200 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 7. INVESTOR MANAGEMENT */}
        {section === 'investors' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Investor Management ({investors.length})</h2>
                <p className="text-xs text-slate-500">Registered investor and strategic partner profiles.</p>
              </div>
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search name, city, industry..."
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56"
              />
            </div>
            {filteredInvestors.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No investor profiles published yet.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4 p-4">
                {filteredInvestors.map((inv) => (
                  <div key={inv.uid} className="border border-slate-200 rounded-xl p-4 flex gap-3.5">
                    <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                      <SafeImage src={inv.photoUrl} alt={inv.fullName} fallbackTitle={inv.fullName} className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-display font-bold text-sm text-[#0F172A] truncate">{inv.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {inv.investorType || 'Investor'} {inv.organization ? `· ${inv.organization}` : ''} {inv.location ? `· ${inv.location}` : ''}
                      </p>
                      {inv.ticketSize && <p className="font-mono text-xs font-semibold text-[#4F46E5]">{inv.ticketSize}</p>}
                      <p className="text-xs text-slate-600">Focus: {inv.focusIndustries.join(', ') || 'General'}</p>
                      {inv.shareContact && (inv.contactEmail || inv.contactPhone) && (
                        <p className="text-[11px] text-emerald-700">
                          {inv.contactEmail} {inv.contactPhone ? `· ${inv.contactPhone}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 8. INVESTMENT OPPORTUNITIES (with PDF preview & download) */}
        {section === 'opportunities' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Investment Opportunities ({opportunities.length})</h2>
                <p className="text-xs text-slate-500">Review funding proposals, preview/download attached PDFs, and moderate visibility.</p>
              </div>
              <input
                type="text"
                value={oppSearch}
                onChange={(e) => setOppSearch(e.target.value)}
                placeholder="Search title, business, industry..."
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56"
              />
            </div>
            {filteredOpportunities.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No investment opportunities posted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredOpportunities.map((o) => (
                  <div key={o.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-[#0F172A]">{o.title}</p>
                      <p className="text-xs text-slate-500">
                        {o.businessName} · {o.industry} · {o.partnershipType} ·{' '}
                        <span className="font-mono font-semibold text-[#4F46E5]">
                          {o.requiredAmountINR ? formatINR(o.requiredAmountINR) : o.fundingRequirement || 'INR flexible'}
                        </span>
                      </p>
                      {o.pdfUrl && (
                        <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#4F46E5]" />
                          {o.pdfFileName || 'Proposal PDF'} · Visibility:{' '}
                          <span className="font-semibold">{o.pdfVisibility === 'connected_only' ? 'Connected Only' : 'Public'}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {o.pdfUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPdfViewer({
                              pdfUrl: o.pdfUrl!,
                              fileName: o.pdfFileName || 'investment-proposal.pdf',
                              title: o.title,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-indigo-50 text-[#4F46E5] border border-indigo-200 rounded-md hover:bg-indigo-100 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View PDF
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await updateOpportunity(o.id, { isActive: !o.isActive });
                          await audit('opportunity_toggled', 'opportunity', o.id, `${!o.isActive ? 'Activated' : 'Deactivated'} "${o.title}"`);
                          await loadAdminData();
                          await onRefresh();
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md cursor-pointer"
                      >
                        {o.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteOpportunity(o.id);
                          await audit('opportunity_deleted', 'opportunity', o.id, `Removed opportunity "${o.title}"`);
                          await loadAdminData();
                          await onRefresh();
                        }}
                        className="p-1.5 text-rose-600 border border-rose-200 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 9. REVIEWS & RATINGS MODERATION */}
        {section === 'reviews' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Reviews and Ratings Moderation</h2>
                <p className="text-xs text-slate-500">Moderate customer feedback with recorded moderation reasons.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={reviewFilter}
                  onChange={(e) => setReviewFilter(e.target.value as 'all' | 'reported' | 'removed')}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Reviews ({reviews.length})</option>
                  <option value="reported">Reported ({reviews.filter((r) => r.reported).length})</option>
                  <option value="removed">Removed ({reviews.filter((r) => !r.isActive).length})</option>
                </select>
                <select
                  value={reviewBizFilter}
                  onChange={(e) => setReviewBizFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Businesses</option>
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            </div>
            {filteredReviews.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No reviews match this filter.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredReviews.map((r) => {
                  const bizName = businessById.get(r.businessId)?.name || 'Business';
                  return (
                    <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          <span className="font-semibold text-[#0F172A]">{r.reviewerName}</span> · {bizName} ({r.targetType}) ·{' '}
                          <span className="font-mono font-bold text-amber-600">{r.rating}/5</span>
                          {r.reported && <span className="ml-2 text-rose-700 font-bold">REPORTED</span>}
                          {!r.isActive && <span className="ml-2 text-slate-500 font-semibold">[Removed]</span>}
                        </p>
                        <p className="text-sm text-[#0F172A]">{r.comment}</p>
                        {r.moderationReason && (
                          <p className="text-[11px] text-rose-700">Moderation note: {r.moderationReason}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (r.isActive) {
                            setModReviewTarget(r);
                            setModReason(r.moderationReason || '');
                          } else {
                            void (async () => {
                              await adminModerateReview(r.id, true, 'Restored by administrator');
                              await audit('review_restored', 'review', r.id, `Restored review by ${r.reviewerName}`);
                              await loadAdminData();
                              await onRefresh();
                            })();
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        {r.isActive ? 'Remove w/ Reason' : 'Restore Review'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 10. NETWORKING MANAGEMENT */}
        {section === 'networking' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Networking Management</h2>
                <p className="text-xs text-slate-500">Monitor investor–business connection requests and active partnerships.</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setNetSubTab('requests')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      netSubTab === 'requests' ? 'bg-white text-[#0F172A]' : 'text-slate-600'
                    }`}
                  >
                    Requests ({connectionRequests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNetSubTab('connections')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      netSubTab === 'connections' ? 'bg-white text-[#0F172A]' : 'text-slate-600'
                    }`}
                  >
                    Connections ({connections.length})
                  </button>
                </div>
                {netSubTab === 'requests' && (
                  <select
                    value={netStatusFilter}
                    onChange={(e) => setNetStatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="accepted">Accepted</option>
                    <option value="rejected">Rejected</option>
                  </select>
                )}
              </div>
            </div>
            {netSubTab === 'requests' ? (
              filteredRequests.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">No connection requests found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">From</th>
                        <th className="py-2.5 px-4">To</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRequests.map((req) => (
                        <tr key={req.id}>
                          <td className="py-3 px-4 font-semibold text-[#0F172A]">{req.senderName}</td>
                          <td className="py-3 px-4 text-slate-700">{req.receiverName}</td>
                          <td className="py-3 px-4 text-slate-500 capitalize">{req.requestType || 'connect'}</td>
                          <td className="py-3 px-4 font-semibold capitalize">
                            <span
                              className={
                                req.status === 'accepted'
                                  ? 'text-emerald-700'
                                  : req.status === 'rejected'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                              }
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-400 tabular-nums">{formatDate(req.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : connections.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No accepted connections yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {connections.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between text-xs">
                    <p className="font-semibold text-[#0F172A]">
                      {c.userAName} <span className="text-slate-400 font-normal">↔</span> {c.userBName}
                    </p>
                    <span className="text-slate-400 tabular-nums">{formatDate(c.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 11. REPORTS & ANALYTICS */}
        {section === 'reports' && (
          <div className="space-y-5">
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="font-display font-bold text-sm text-[#0F172A] mb-3">Businesses by Category</h3>
                <div className="space-y-2 text-xs">
                  {reportsData.byCategory.map(([cat, count]) => (
                    <div key={cat} className="flex items-center justify-between">
                      <span className="text-slate-600">{cat}</span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">{count}</span>
                    </div>
                  ))}
                  {reportsData.byCategory.length === 0 && <p className="text-slate-400">No data yet.</p>}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="font-display font-bold text-sm text-[#0F172A] mb-3">Businesses by City</h3>
                <div className="space-y-2 text-xs">
                  {reportsData.byCity.map(([city, count]) => (
                    <div key={city} className="flex items-center justify-between">
                      <span className="text-slate-600">{city}</span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">{count}</span>
                    </div>
                  ))}
                  {reportsData.byCity.length === 0 && <p className="text-slate-400">No data yet.</p>}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 text-xs">
                <h3 className="font-display font-bold text-sm text-[#0F172A] mb-3">Inventory &amp; Funding Snapshot</h3>
                <div className="flex justify-between">
                  <span className="text-slate-600">Products In Stock</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">{reportsData.availCounts['In Stock']}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Low Stock Products</span>
                  <span className="font-mono font-bold text-amber-700 tabular-nums">{reportsData.availCounts['Low Stock']}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Out of Stock Products</span>
                  <span className="font-mono font-bold text-rose-700 tabular-nums">{reportsData.availCounts['Out of Stock']}</span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between">
                  <span className="text-slate-600">Total Funding Sought</span>
                  <span className="font-mono font-bold text-[#4F46E5] tabular-nums">{formatINR(reportsData.totalFundingINR)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Proposals w/ PDF</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">{reportsData.oppsWithPdf}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="font-display font-bold text-sm text-[#0F172A]">Full Admin Audit Log ({auditLogs.length})</h3>
              </div>
              {auditLogs.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No audit records yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Action</th>
                        <th className="py-2.5 px-4">Target</th>
                        <th className="py-2.5 px-4">Summary</th>
                        <th className="py-2.5 px-4">Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2.5 px-4 text-slate-400 tabular-nums">{formatDate(l.createdAt)}</td>
                          <td className="py-2.5 px-4 font-mono text-[#4F46E5]">{l.action}</td>
                          <td className="py-2.5 px-4 text-slate-600 capitalize">{l.targetType}</td>
                          <td className="py-2.5 px-4 text-[#0F172A]">{l.summary}</td>
                          <td className="py-2.5 px-4 text-slate-500">{l.adminEmail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 12. PLATFORM SETTINGS */}
        {section === 'settings' && (
          <div className="space-y-5">
            <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl space-y-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0F172A]">Platform Settings</h2>
                <p className="text-xs text-slate-500">Persisted global configuration for BIZCONNECT AI.</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Platform Name</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.platformName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, platformName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Support Email</label>
                  <input
                    type="email"
                    required
                    value={settingsForm.supportEmail}
                    onChange={(e) => setSettingsForm({ ...settingsForm, supportEmail: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Default Currency (Locked)</label>
                  <input
                    type="text"
                    value="INR (₹ Indian Rupee)"
                    disabled
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-100 text-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Proposal PDF Upload (KB)</label>
                  <input
                    type="number"
                    min={50}
                    max={10240}
                    value={settingsForm.maxPdfUploadKB}
                    onChange={(e) => setSettingsForm({ ...settingsForm, maxPdfUploadKB: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.allowNewRegistrations}
                    onChange={(e) => setSettingsForm({ ...settingsForm, allowNewRegistrations: e.target.checked })}
                  />
                  <span>Allow new user registrations</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.autoApproveBusinesses}
                    onChange={(e) => setSettingsForm({ ...settingsForm, autoApproveBusinesses: e.target.checked })}
                  />
                  <span>Automatically publish newly registered businesses</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.maintenanceMode}
                    onChange={(e) => setSettingsForm({ ...settingsForm, maintenanceMode: e.target.checked })}
                  />
                  <span className="text-rose-700 font-medium">Maintenance mode flag</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {savingSettings ? 'Saving...' : 'Save Platform Settings'}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="font-display font-bold text-sm text-[#0F172A]">Settings &amp; Moderation Audit History</h3>
              </div>
              {auditLogs.filter((l) => l.targetType === 'settings').length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No settings changes logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {auditLogs
                    .filter((l) => l.targetType === 'settings')
                    .map((l) => (
                      <div key={l.id} className="p-3.5 flex items-center justify-between text-xs">
                        <span className="text-[#0F172A]">{l.summary}</span>
                        <span className="text-slate-400 tabular-nums">{formatDate(l.createdAt)}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ---------- MODALS ---------- */}
      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveUser} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 relative">
            <button type="button" onClick={() => setEditingUser(null)} className="absolute top-4 right-4 p-1.5 text-slate-500 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display font-bold text-lg text-[#0F172A]">Edit User Account</h3>
            <p className="text-xs text-slate-500">{editingUser.email} (passwords are never exposed)</p>
            <input
              type="text"
              required
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
              placeholder="Full Name"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={userForm.mobile}
                onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                placeholder="Mobile"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={userForm.location}
                onChange={(e) => setUserForm({ ...userForm, location: e.target.value })}
                placeholder="Location"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-700 mb-1.5">Assigned Roles</p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {ALL_ROLES.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userForm.roles.includes(r.id)}
                      onChange={(e) => {
                        setUserForm((prev) => ({
                          ...prev,
                          roles: e.target.checked
                            ? [...prev.roles, r.id]
                            : prev.roles.filter((x) => x !== r.id),
                        }));
                      }}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            </div>
            <select
              value={userForm.status}
              onChange={(e) => setUserForm({ ...userForm, status: e.target.value as 'active' | 'suspended' })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingUser} className="px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg cursor-pointer">
                {savingUser ? 'Saving...' : 'Save User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Business Modal */}
      {bizModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto relative">
            <button type="button" onClick={() => setBizModalOpen(false)} className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-display font-bold text-xl text-[#0F172A] mb-1">
              {editingBiz ? `Edit Business — ${editingBiz.name}` : 'Add Business to Directory'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">Images are stored permanently and displayed in 16:9 landscape format.</p>
            <form onSubmit={handleSaveBusiness} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                  <input type="text" required value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={bizForm.category} onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={3} required value={bizForm.description} onChange={(e) => setBizForm({ ...bizForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City / Location</label>
                  <input type="text" required value={bizForm.location} onChange={(e) => setBizForm({ ...bizForm, location: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Working Hours</label>
                  <input type="text" value={bizForm.workingHours} onChange={(e) => setBizForm({ ...bizForm, workingHours: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input type="email" value={bizForm.contactEmail} onChange={(e) => setBizForm({ ...bizForm, contactEmail: e.target.value })} placeholder="Contact Email" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                <input type="text" value={bizForm.contactPhone} onChange={(e) => setBizForm({ ...bizForm, contactPhone: e.target.value })} placeholder="+91 98765 43210" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                <input type="text" value={bizForm.website} onChange={(e) => setBizForm({ ...bizForm, website: e.target.value })} placeholder="Website" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <input type="text" value={bizForm.address} onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })} placeholder="Street Address" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <ImageUploader
                  label="Business Logo"
                  multiple={false}
                  existingUrls={bizForm.logoUrl ? [bizForm.logoUrl] : []}
                  pendingFiles={pendingLogoFiles}
                  onPendingFilesChange={setPendingLogoFiles}
                  uploading={uploadingBizImgs}
                  progressPct={bizUploadProgress}
                  onUploadExistingFiles={
                    editingBiz
                      ? async (files) => {
                          const urls = await persistBusinessFiles(editingBiz.id, editingBiz.ownerId, files, 'logo');
                          if (urls[0]) {
                            await adminUpdateBusiness(editingBiz.id, { logoUrl: urls[0] });
                            setBizForm((prev) => ({ ...prev, logoUrl: urls[0] }));
                          }
                        }
                      : undefined
                  }
                  onDeleteExistingUrl={
                    editingBiz
                      ? async (url) => {
                          const match = bizImageRecords.find((r) => r.imageUrl === url);
                          await deleteUploadedImageFile({ scope: 'businesses', entityId: editingBiz.id, imageId: match?.id ?? 'img', imageUrl: url });
                          if (match) await deleteBusinessImageRecord(match.id);
                          await adminUpdateBusiness(editingBiz.id, { logoUrl: '' });
                          setBizForm((prev) => ({ ...prev, logoUrl: '' }));
                        }
                      : undefined
                  }
                />
                <ImageUploader
                  label="Shop / Storefront Images (16:9)"
                  multiple
                  maxFiles={6}
                  existingUrls={bizForm.imageUrls}
                  pendingFiles={pendingShopFiles}
                  onPendingFilesChange={setPendingShopFiles}
                  uploading={uploadingBizImgs}
                  progressPct={bizUploadProgress}
                  onUploadExistingFiles={
                    editingBiz
                      ? async (files) => {
                          const urls = await persistBusinessFiles(editingBiz.id, editingBiz.ownerId, files, 'shop');
                          const next = [...bizForm.imageUrls, ...urls];
                          await adminUpdateBusiness(editingBiz.id, { imageUrls: next });
                          setBizForm((prev) => ({ ...prev, imageUrls: next }));
                          setBizImageRecords(await listBusinessImages(editingBiz.id));
                        }
                      : undefined
                  }
                  onDeleteExistingUrl={
                    editingBiz
                      ? async (url) => {
                          const match = bizImageRecords.find((r) => r.imageUrl === url);
                          await deleteUploadedImageFile({ scope: 'businesses', entityId: editingBiz.id, imageId: match?.id ?? 'img', imageUrl: url });
                          if (match) await deleteBusinessImageRecord(match.id);
                          const next = bizForm.imageUrls.filter((u) => u !== url);
                          await adminUpdateBusiness(editingBiz.id, { imageUrls: next });
                          setBizForm((prev) => ({ ...prev, imageUrls: next }));
                        }
                      : undefined
                  }
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBizModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingBiz || uploadingBizImgs} className="px-5 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg cursor-pointer disabled:opacity-60">
                  {savingBiz ? 'Saving...' : editingBiz ? 'Save Business' : 'Create Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONE COMPLETE EDITABLE PRODUCT FORM MODAL */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto relative">
            <button type="button" onClick={() => setProdModalOpen(false)} className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-display font-bold text-xl text-[#0F172A] mb-1">
              {editingProd ? `Edit Product — ${editingProd.name}` : 'Add Product'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">Complete product editor with shop association, INR pricing, stock, visibility, and 16:9 images.</p>
            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
                  <input type="text" required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Business / Shop</label>
                  <select required value={prodForm.businessId} onChange={(e) => setProdForm({ ...prodForm, businessId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.location})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={3} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Price (₹ INR)</label>
                  <input type="number" min="0" step="0.01" required value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Stock Qty</label>
                  <input type="number" min="0" required value={prodForm.stockQuantity} onChange={(e) => setProdForm({ ...prodForm, stockQuantity: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Availability</label>
                  <select
                    value={prodForm.availability}
                    onChange={(e) => setProdForm({ ...prodForm, availability: e.target.value as Product['availability'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="In Stock">In Stock</option>
                    <option value="Low Stock">Low Stock</option>
                    <option value="Out of Stock">Out of Stock</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-5 cursor-pointer">
                  <input type="checkbox" checked={prodForm.isActive} onChange={(e) => setProdForm({ ...prodForm, isActive: e.target.checked })} />
                  Visible in Customer Discovery (Active)
                </label>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                <ImageUploader
                  label="Product Images (16:9)"
                  multiple
                  maxFiles={6}
                  existingUrls={prodForm.imageUrls}
                  pendingFiles={pendingProdFiles}
                  onPendingFilesChange={setPendingProdFiles}
                  uploading={uploadingProdImgs}
                  progressPct={prodUploadProgress}
                  onUploadExistingFiles={
                    editingProd
                      ? async (files) => {
                          const targetBiz = businessById.get(prodForm.businessId);
                          if (!targetBiz) return;
                          const urls = await persistProductFiles(editingProd.id, targetBiz.id, targetBiz.ownerId, files);
                          const next = [...prodForm.imageUrls, ...urls];
                          await updateProduct(editingProd.id, { imageUrls: next });
                          setProdForm((prev) => ({ ...prev, imageUrls: next }));
                          setProdImageRecords(await listProductImages(editingProd.id));
                        }
                      : undefined
                  }
                  onDeleteExistingUrl={
                    editingProd
                      ? async (url) => {
                          const match = prodImageRecords.find((r) => r.imageUrl === url);
                          await deleteUploadedImageFile({ scope: 'products', entityId: editingProd.id, imageId: match?.id ?? 'img', imageUrl: url });
                          if (match) await deleteProductImageRecord(match.id);
                          const next = prodForm.imageUrls.filter((u) => u !== url);
                          await updateProduct(editingProd.id, { imageUrls: next });
                          setProdForm((prev) => ({ ...prev, imageUrls: next }));
                        }
                      : undefined
                  }
                />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setProdModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingProd || uploadingProdImgs} className="px-5 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg cursor-pointer disabled:opacity-60">
                  {savingProd ? 'Saving...' : editingProd ? 'Save Product' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Job Modal */}
      {editingJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveJob} className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto space-y-3 relative">
            <button type="button" onClick={() => setEditingJob(null)} className="absolute top-4 right-4 p-1.5 text-slate-500 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display font-bold text-lg text-[#0F172A]">Edit Job — {editingJob.title}</h3>
            <input type="text" required value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} placeholder="Job Title" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <textarea rows={3} required value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <input type="text" value={jobForm.city} onChange={(e) => setJobForm({ ...jobForm, city: e.target.value })} placeholder="City" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input type="text" value={jobForm.state} onChange={(e) => setJobForm({ ...jobForm, state: e.target.value })} placeholder="State" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="text" value={jobForm.salaryRange} onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })} placeholder="Salary (INR)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <select value={jobForm.employmentType} onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value as Job['employmentType'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Contract">Contract</option>
                <option value="Internship">Internship</option>
              </select>
            </div>
            <input type="text" value={jobForm.skills} onChange={(e) => setJobForm({ ...jobForm, skills: e.target.value })} placeholder="Skills (comma separated)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingJob(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg cursor-pointer">Save Job</button>
            </div>
          </form>
        </div>
      )}

      {/* Review Moderation Reason Modal */}
      {modReviewTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h4 className="font-display font-bold text-base text-[#0F172A]">Remove Review</h4>
            <p className="text-xs text-slate-600">&ldquo;{modReviewTarget.comment}&rdquo;</p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Moderation Reason (recorded in audit log)</label>
              <textarea
                rows={3}
                value={modReason}
                onChange={(e) => setModReason(e.target.value)}
                placeholder="e.g. Spam, abusive language, or off-topic content"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModReviewTarget(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await adminModerateReview(modReviewTarget.id, false, modReason.trim() || 'Removed by administrator');
                  await audit('review_removed', 'review', modReviewTarget.id, `Removed review by ${modReviewTarget.reviewerName}: ${modReason.trim() || 'Policy violation'}`);
                  setModReviewTarget(null);
                  setModReason('');
                  await loadAdminData();
                  await onRefresh();
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
              >
                Confirm Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Business Confirmation */}
      {deleteBizTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-display font-bold text-base text-[#0F172A]">Archive &ldquo;{deleteBizTarget.name}&rdquo;?</h4>
                <p className="text-xs text-slate-600 mt-1">Removes business and its linked listings from public view while preserving analytics and history.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={deletingBiz} onClick={() => setDeleteBizTarget(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button type="button" disabled={deletingBiz} onClick={() => void handleConfirmDeleteBusiness()} className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg cursor-pointer disabled:opacity-60">
                {deletingBiz ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Product Confirmation */}
      {deleteProdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h4 className="font-display font-bold text-base text-[#0F172A]">Remove Product &ldquo;{deleteProdTarget.name}&rdquo;?</h4>
            <p className="text-xs text-slate-600">This removes the product from {deleteProdTarget.businessName} and public listings.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteProdTarget(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await deleteProduct(deleteProdTarget.id);
                  await audit('product_deleted', 'product', deleteProdTarget.id, `Removed product "${deleteProdTarget.name}"`);
                  setDeleteProdTarget(null);
                  await loadAdminData();
                  await onRefresh();
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
              >
                Confirm Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox & PDF Viewer Modals */}
      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
      <PdfViewerModal
        pdfUrl={pdfViewer?.pdfUrl ?? null}
        fileName={pdfViewer?.fileName}
        title={pdfViewer?.title}
        onClose={() => setPdfViewer(null)}
      />
    </div>
  );
}

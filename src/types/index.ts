export type UserRole = 'business_owner' | 'customer' | 'investor' | 'job_seeker';
export type ActiveDashboardRole = UserRole | 'admin';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  mobile?: string;
  location?: string;
  roles: UserRole[];
  activeRole: ActiveDashboardRole;
  status: 'active' | 'suspended';
  bio?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPublic {
  uid: string;
  fullName: string;
  location?: string;
  roles: UserRole[];
  headline?: string;
  bio?: string;
  updatedAt?: unknown;
}

export interface BusinessProfile {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string;
  logoUrl?: string;
  imageUrls?: string[];
  contactPhone?: string;
  contactEmail?: string;
  address?: string;
  location: string;
  workingHours?: string;
  website?: string;
  socialLinks?: string;
  viewsCount: number;
  isActive: boolean;
  isDeleted?: boolean;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessImage {
  id: string;
  businessId: string;
  ownerId: string;
  imageType: 'logo' | 'shop';
  imageUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  businessId: string;
  businessName: string;
  businessLocation?: string;
  ownerId: string;
  name: string;
  description?: string;
  category: string;
  price: number;
  costPrice?: number;
  stockQuantity: number;
  availability: 'In Stock' | 'Low Stock' | 'Out of Stock';
  imageUrls?: string[];
  avgRating?: number;
  reviewCount?: number;
  isActive: boolean;
  isDeleted?: boolean;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductImage {
  id: string;
  productId: string;
  businessId: string;
  ownerId: string;
  imageUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductSearchEvent {
  id: string;
  searchKeyword: string;
  normalizedKeyword: string;
  category?: string;
  location?: string;
  minPrice?: number;
  maxPrice?: number;
  resultsCount: number;
  matchedProductIds: string[];
  matchedProductNames: string[];
  matchedBusinessIds: string[];
  matchedBusinessOwnerIds: string[];
  customerId?: string;
  sessionHash: string;
  searchedDate: string;
  createdAt?: unknown;
}

export interface ProductViewEvent {
  id: string;
  productId: string;
  productName: string;
  category: string;
  businessId: string;
  businessName: string;
  businessOwnerId: string;
  customerId?: string;
  sessionHash: string;
  source: 'search' | 'browse' | 'compare' | 'direct';
  viewedDate: string;
  createdAt?: unknown;
}

export interface ProductContactEvent {
  id: string;
  productId: string;
  productName: string;
  businessId: string;
  businessOwnerId: string;
  customerId?: string;
  sessionHash: string;
  actionType: 'contact' | 'maps' | 'inquiry';
  actionDate: string;
  createdAt?: unknown;
}

export interface Job {
  id: string;
  businessId: string;
  businessName: string;
  ownerId: string;
  title: string;
  description: string;
  skills: string[];
  qualifications?: string;
  experience?: string;
  salaryRange?: string;
  employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Internship';
  location: string;
  city?: string;
  state?: string;
  category?: string;
  deadline?: string;
  isActive: boolean;
  isDeleted?: boolean;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ApplicationStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Shortlisted'
  | 'Interview Scheduled'
  | 'Selected'
  | 'Accepted'
  | 'Rejected';

export interface CertificateItem {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'image';
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  businessId: string;
  businessName?: string;
  businessOwnerId: string;
  ownerEmail?: string;
  applicantId: string;
  applicantName: string;
  applicantEmail?: string;
  applicantPhone?: string;
  applicantPhotoUrl?: string;
  applicantHeadline?: string;
  applicantCity?: string;
  applicantState?: string;
  applicantPreferredLocation?: string;
  applicantInstitution?: string;
  applicantGraduationYear?: string;
  applicantLanguages?: string[];
  applicantEmploymentPreference?: string;
  applicantExpectedSalaryINR?: number;
  applicantCertifications?: string;
  applicantCertificateItems?: CertificateItem[];
  skills?: string[];
  experience?: string;
  qualifications?: string;
  resumeText?: string;
  resumeFileName?: string;
  coverNote?: string;
  ownerResponse?: string;
  interviewDate?: string;
  interviewNote?: string;
  status: ApplicationStatus;
  ownerCleared?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobSeekerProfile {
  uid: string;
  fullName: string;
  email?: string;
  mobile?: string;
  dateOfBirth?: string;
  headline?: string;
  photoUrl?: string;
  currentCity?: string;
  preferredCity?: string;
  state?: string;
  qualifications?: string;
  institutionName?: string;
  graduationYear?: string;
  skills: string[];
  nonTechnicalSkills?: string[];
  languages?: string[];
  experience?: string;
  certifications?: string;
  certificateItems?: CertificateItem[];
  resumeSummary?: string;
  resumeFileName?: string;
  resumeUrl?: string;
  preferredLocation?: string;
  preferredJobCategory?: string;
  preferredEmploymentType?: string;
  expectedSalaryINR?: number;
  updatedAt?: unknown;
}

export interface InvestorProfile {
  uid: string;
  fullName: string;
  photoUrl?: string;
  investorType?: string;
  organization?: string;
  focusIndustries: string[];
  ticketSize?: string;
  location?: string;
  contactPhone?: string;
  contactEmail?: string;
  shareContact?: boolean;
  bio?: string;
  updatedAt?: unknown;
}

export interface BusinessOpportunity {
  id: string;
  businessId: string;
  businessName: string;
  ownerId: string;
  title: string;
  description?: string;
  industry: string;
  fundingRequirement?: string;
  requiredAmountINR?: number;
  partnershipType: string;
  contactDetails?: string;
  pdfUrl?: string;
  pdfFileName?: string;
  pdfSizeBytes?: number;
  pdfMimeType?: string;
  pdfVisibility?: 'public' | 'connected_only';
  isActive: boolean;
  isDeleted?: boolean;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OpportunityConfidential {
  opportunityId: string;
  ownerId: string;
  confidentialNotes: string;
  updatedAt?: unknown;
}

export interface SavedOpportunity {
  id: string;
  userId: string;
  opportunityId: string;
  createdAt?: unknown;
}

export type ConnectionRequestStatus =
  | 'pending'
  | 'pending_review'
  | 'accepted'
  | 'discussion'
  | 'confirmed'
  | 'rejected';

export interface ConnectionRequest {
  id: string;
  senderId: string;
  senderName: string;
  senderRole?: string;
  receiverId: string;
  receiverName: string;
  businessId?: string;
  businessName?: string;
  opportunityId?: string;
  requestType?: 'connect' | 'interest';
  investorType?: string;
  investorLocation?: string;
  investorPhotoUrl?: string;
  contactPhone?: string;
  contactEmail?: string;
  investmentInterest?: string;
  proposedAmountINR?: number;
  message?: string;
  ownerResponse?: string;
  status: ConnectionRequestStatus;
  ownerCleared?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Connection {
  id: string;
  participantIds: string[];
  userA: string;
  userB: string;
  userAName: string;
  userBName: string;
  createdAt?: unknown;
}

export interface Message {
  id: string;
  connectionId: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  text: string;
  createdAt?: unknown;
}

export interface Review {
  id: string;
  targetType: 'product' | 'business';
  targetId: string;
  businessId: string;
  reviewerId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  reported: boolean;
  moderationReason?: string;
  isActive: boolean;
  createdAt?: unknown;
}

export interface SalesRecord {
  id: string;
  businessId: string;
  ownerId: string;
  productName: string;
  quantitySold: number;
  sellingPrice: number;
  date: string;
  totalRevenue: number;
  customerName?: string;
  source?: 'manual' | 'csv';
  dedupeKey?: string;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  businessId: string;
  ownerId: string;
  expenseCategory: string;
  amount: number;
  date: string;
  description?: string;
  paymentMethod?: string;
  source?: 'manual' | 'csv';
  dedupeKey?: string;
  isSample: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryRecord {
  id: string;
  businessId: string;
  ownerId: string;
  productName: string;
  availableStock: number;
  minimumStockLevel: number;
  reorderQuantity: number;
  productCategory: string;
  isSample: boolean;
  createdAt?: unknown;
}

export interface AiPrediction {
  id: string;
  businessId: string;
  ownerId: string;
  analysisType: string;
  summary: string;
  createdAt?: unknown;
}

export type OrderStatus =
  | 'Order Placed'
  | 'Accepted'
  | 'Preparing'
  | 'Ready for Pickup'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Completed'
  | 'Cancelled';

export interface CustomerOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface CustomerOrder {
  id: string;
  businessId: string;
  businessName: string;
  ownerId: string;
  ownerEmail?: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  items: CustomerOrderItem[];
  totalAmountINR: number;
  orderType: 'order' | 'enquiry';
  notes?: string;
  ownerResponse?: string;
  status: OrderStatus;
  ownerCleared?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailDeliveryLog {
  id: string;
  notificationId?: string;
  senderUid: string;
  recipientUid: string;
  recipientEmail?: string;
  subject: string;
  eventType: string;
  status: 'sent' | 'queued_no_provider' | 'failed';
  providerMessage?: string;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  linkTab?: string;
  relatedType?: string;
  relatedId?: string;
  emailDeliveryStatus?: 'sent' | 'queued_no_provider' | 'failed' | 'not_requested';
  createdAt?: unknown;
}

export interface CategoryItem {
  id: string;
  name: string;
  scope: 'business' | 'product' | 'both';
  description?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminAuditLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: 'user' | 'business' | 'product' | 'category' | 'job' | 'opportunity' | 'review' | 'settings';
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface PlatformSettings {
  id: string;
  platformName: string;
  supportEmail: string;
  defaultCurrency: 'INR';
  maxPdfUploadKB: number;
  maintenanceMode: boolean;
  allowNewRegistrations: boolean;
  autoApproveBusinesses: boolean;
  updatedAt?: unknown;
}

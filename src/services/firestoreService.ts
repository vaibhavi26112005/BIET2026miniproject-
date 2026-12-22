import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  increment,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { dispatchEmailNotification } from '../lib/notifyClient.ts';
import type {
  AdminAuditLog,
  AiPrediction,
  ApplicationStatus,
  BusinessImage,
  BusinessOpportunity,
  BusinessProfile,
  CategoryItem,
  Connection,
  ConnectionRequest,
  ConnectionRequestStatus,
  CustomerOrder,
  CustomerOrderItem,
  EmailDeliveryLog,
  ExpenseRecord,
  InventoryRecord,
  InvestorProfile,
  Job,
  JobApplication,
  JobSeekerProfile,
  Message,
  NotificationItem,
  OrderStatus,
  PlatformSettings,
  Product,
  ProductContactEvent,
  ProductImage,
  ProductSearchEvent,
  ProductViewEvent,
  Review,
  SalesRecord,
  SavedOpportunity,
  UserProfile,
  UserPublic,
} from '../types/index.ts';

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

function sortByCreatedDesc<T extends { createdAt?: unknown }>(list: T[]): T[] {
  return [...list].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

function sortByCreatedAsc<T extends { createdAt?: unknown }>(list: T[]): T[] {
  return [...list].sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function deterministicConnectionId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

// ---------- USERS ----------
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function saveUserProfile(profile: Omit<UserProfile, 'createdAt' | 'updatedAt'>, isNew: boolean) {
  try {
    const userRef = doc(db, 'users', profile.uid);
    const publicRef = doc(db, 'users_public', profile.uid);
    const batch = writeBatch(db);

    if (isNew) {
      batch.set(userRef, {
        ...profile,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        fullName: profile.fullName,
        mobile: profile.mobile ?? '',
        location: profile.location ?? '',
        roles: profile.roles,
        activeRole: profile.activeRole,
        bio: profile.bio ?? '',
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      publicRef,
      {
        uid: profile.uid,
        fullName: profile.fullName,
        location: profile.location ?? '',
        roles: profile.roles,
        headline: profile.roles.map((r) => r.replace('_', ' ')).join(' · '),
        bio: profile.bio ?? '',
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${profile.uid}`);
  }
}

export async function listPublicUsers(): Promise<UserPublic[]> {
  try {
    const q = query(collection(db, 'users_public'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserPublic);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users_public');
  }
}

// ---------- BUSINESSES ----------
export async function listActiveBusinesses(): Promise<BusinessProfile[]> {
  try {
    const q = query(collection(db, 'businesses'), where('isActive', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BusinessProfile)
      .filter((b) => !b.isDeleted && !b.isSample);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function listOwnerBusinesses(ownerId: string): Promise<BusinessProfile[]> {
  try {
    const q = query(collection(db, 'businesses'), where('ownerId', '==', ownerId), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BusinessProfile)
      .filter((b) => !b.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function createBusiness(
  data: Omit<BusinessProfile, 'id' | 'viewsCount' | 'isActive' | 'isDeleted' | 'createdAt' | 'updatedAt'>,
) {
  const id = makeId('biz');
  try {
    await setDoc(doc(db, 'businesses', id), {
      ...data,
      id,
      viewsCount: 0,
      isActive: true,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${id}`);
  }
}

export async function updateBusiness(businessId: string, updates: Partial<BusinessProfile>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const keys = [
      'name',
      'category',
      'description',
      'logoUrl',
      'imageUrls',
      'contactPhone',
      'contactEmail',
      'address',
      'location',
      'workingHours',
      'website',
      'socialLinks',
      'isActive',
      'isDeleted',
    ] as const;
    for (const k of keys) {
      if (updates[k] !== undefined) allowed[k] = updates[k];
    }
    await updateDoc(doc(db, 'businesses', businessId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function deleteBusiness(businessId: string) {
  try {
    await deleteDoc(doc(db, 'businesses', businessId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}`);
  }
}

export async function archiveBusinessCascade(businessId: string, ownerId: string) {
  try {
    const [prodSnap, jobSnap, oppSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), where('ownerId', '==', ownerId))),
      getDocs(query(collection(db, 'jobs'), where('ownerId', '==', ownerId))),
      getDocs(query(collection(db, 'opportunities'), where('ownerId', '==', ownerId))),
    ]);

    const batch = writeBatch(db);
    batch.update(doc(db, 'businesses', businessId), {
      isActive: false,
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });

    for (const d of prodSnap.docs) {
      const data = d.data() as Product;
      if (data.businessId === businessId && !data.isDeleted) {
        batch.update(d.ref, { isActive: false, isDeleted: true, updatedAt: serverTimestamp() });
      }
    }
    for (const d of jobSnap.docs) {
      const data = d.data() as Job;
      if (data.businessId === businessId && !data.isDeleted) {
        batch.update(d.ref, { isActive: false, isDeleted: true, updatedAt: serverTimestamp() });
      }
    }
    for (const d of oppSnap.docs) {
      const data = d.data() as BusinessOpportunity;
      if (data.businessId === businessId && !data.isDeleted) {
        batch.update(d.ref, { isActive: false, isDeleted: true, updatedAt: serverTimestamp() });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

// ---------- PERMANENT IMAGE METADATA ----------
export async function listBusinessImages(businessId: string): Promise<BusinessImage[]> {
  try {
    const q = query(
      collection(db, 'business_images'),
      where('businessId', '==', businessId),
      where('isActive', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BusinessImage);
  } catch {
    return [];
  }
}

export async function saveBusinessImageRecord(
  data: Omit<BusinessImage, 'id' | 'isActive' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('bimg');
  try {
    await setDoc(doc(db, 'business_images', id), {
      ...data,
      id,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `business_images/${id}`);
  }
}

export async function deleteBusinessImageRecord(imageId: string) {
  try {
    await deleteDoc(doc(db, 'business_images', imageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `business_images/${imageId}`);
  }
}

export async function listProductImages(productId: string): Promise<ProductImage[]> {
  try {
    const q = query(
      collection(db, 'product_images'),
      where('productId', '==', productId),
      where('isActive', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ProductImage)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

export async function saveProductImageRecord(
  data: Omit<ProductImage, 'id' | 'isActive' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('pimg');
  try {
    await setDoc(doc(db, 'product_images', id), {
      ...data,
      id,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `product_images/${id}`);
  }
}

export async function deleteProductImageRecord(imageId: string) {
  try {
    await deleteDoc(doc(db, 'product_images', imageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `product_images/${imageId}`);
  }
}

export async function incrementBusinessView(businessId: string) {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      viewsCount: increment(1),
    });
  } catch {
    // View counter fails silently if unauthenticated or sample-only
  }
}

// ---------- PRODUCTS ----------
export async function listActiveProducts(): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('isActive', '==', true), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Product)
      .filter((p) => !p.isDeleted && !p.isSample);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function createProduct(
  data: Omit<Product, 'id' | 'isActive' | 'isDeleted' | 'createdAt' | 'updatedAt'>,
) {
  const id = makeId('prod');
  try {
    await setDoc(doc(db, 'products', id), {
      ...data,
      id,
      isActive: true,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProduct(productId: string, updates: Partial<Product>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const keys = [
      'businessId',
      'ownerId',
      'name',
      'description',
      'category',
      'price',
      'costPrice',
      'stockQuantity',
      'availability',
      'imageUrls',
      'businessName',
      'businessLocation',
      'isActive',
      'isDeleted',
    ] as const;
    for (const k of keys) {
      if (updates[k] !== undefined) allowed[k] = updates[k];
    }
    await updateDoc(doc(db, 'products', productId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteProduct(productId: string) {
  try {
    await updateDoc(doc(db, 'products', productId), {
      isActive: false,
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

// ---------- JOBS & APPLICATIONS ----------
export async function listActiveJobs(): Promise<Job[]> {
  try {
    const q = query(collection(db, 'jobs'), where('isActive', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Job)
      .filter((j) => !j.isDeleted && !j.isSample);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'jobs');
  }
}

export async function createJob(data: Omit<Job, 'id' | 'isActive' | 'isDeleted' | 'createdAt' | 'updatedAt'>) {
  const id = makeId('job');
  try {
    await setDoc(doc(db, 'jobs', id), {
      ...data,
      id,
      isActive: true,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `jobs/${id}`);
  }
}

export async function updateJob(jobId: string, updates: Partial<Job>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const keys = [
      'title',
      'description',
      'skills',
      'qualifications',
      'experience',
      'salaryRange',
      'employmentType',
      'location',
      'city',
      'state',
      'category',
      'deadline',
      'isActive',
      'isDeleted',
    ] as const;
    for (const k of keys) {
      if (updates[k] !== undefined) allowed[k] = updates[k];
    }
    await updateDoc(doc(db, 'jobs', jobId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

export async function deleteJob(jobId: string) {
  try {
    await updateDoc(doc(db, 'jobs', jobId), {
      isActive: false,
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

export async function listApplicationsForOwner(ownerId: string): Promise<JobApplication[]> {
  try {
    const q = query(collection(db, 'job_applications'), where('businessOwnerId', '==', ownerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as JobApplication);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'job_applications');
  }
}

export async function listApplicationsForApplicant(applicantId: string): Promise<JobApplication[]> {
  try {
    const q = query(collection(db, 'job_applications'), where('applicantId', '==', applicantId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as JobApplication);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'job_applications');
  }
}

export async function submitJobApplication(data: Omit<JobApplication, 'id' | 'status' | 'createdAt' | 'updatedAt'>) {
  const id = makeId('app');
  try {
    const payload: Record<string, unknown> = {
      ...data,
      id,
      status: 'Submitted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    Object.keys(payload).forEach((k) => {
      if (payload[k] === undefined || payload[k] === '') delete payload[k];
    });
    await setDoc(doc(db, 'job_applications', id), payload);
    // Grant the hiring business owner read access to attached PDF certificates (least privilege)
    if (Array.isArray(data.applicantCertificateItems) && data.applicantCertificateItems.length > 0) {
      await Promise.all(
        data.applicantCertificateItems
          .filter((c) => c.fileType === 'pdf' && typeof c.url === 'string' && c.url.startsWith('/api/pdf/'))
          .map(async (c) => {
            const pdfId = c.url.slice('/api/pdf/'.length).split('?')[0];
            if (!pdfId) return;
            try {
              await updateDoc(doc(db, 'pdf_assets', pdfId), {
                authorizedViewerIds: arrayUnion(data.businessOwnerId),
                updatedAt: serverTimestamp(),
              });
            } catch {
              // Non-blocking: application record is already saved
            }
          }),
      );
    }
    const notifTitle = 'New Job Application Received';
    const notifBody = `${data.applicantName} applied for ${data.jobTitle}${data.businessName ? ` at ${data.businessName}` : ''}.`;
    const notifId = await createNotification({
      userId: data.businessOwnerId,
      title: notifTitle,
      body: notifBody,
      type: 'job_application',
      linkTab: 'jobs',
      relatedType: 'job_application',
      relatedId: id,
    });
    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: data.businessOwnerId,
      recipientEmail: data.ownerEmail,
      subject: `${notifTitle}: ${data.jobTitle}`,
      body: `${notifBody}\nApplicant: ${data.applicantName}\nEmail: ${data.applicantEmail || 'Not provided'}\nPhone: ${data.applicantPhone || 'Not provided'}\nOpen your Business Owner dashboard under Job Applications to review and respond.`,
      eventType: 'job_application_submitted',
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `job_applications/${id}`);
  }
}

export async function updateApplicationStatus(
  applicationId: string,
  status: ApplicationStatus,
  applicantId: string,
  jobTitle: string,
  extras?: {
    applicantEmail?: string;
    businessName?: string;
    ownerResponse?: string;
    interviewDate?: string;
    interviewNote?: string;
  },
) {
  try {
    const updates: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (extras?.ownerResponse !== undefined) updates.ownerResponse = extras.ownerResponse.trim().slice(0, 2000);
    if (extras?.interviewDate !== undefined) updates.interviewDate = extras.interviewDate.trim().slice(0, 80);
    if (extras?.interviewNote !== undefined) updates.interviewNote = extras.interviewNote.trim().slice(0, 1000);

    await updateDoc(doc(db, 'job_applications', applicationId), updates);

    const responsePart = extras?.ownerResponse?.trim() ? ` Message: ${extras.ownerResponse.trim().slice(0, 180)}` : '';
    const interviewPart = extras?.interviewDate?.trim() ? ` Interview: ${extras.interviewDate.trim()}.` : '';
    const notifTitle =
      status === 'Interview Scheduled'
        ? `Interview Scheduled: ${jobTitle}`
        : `Application Status Updated: ${status}`;
    const notifBody = `Your application for ${jobTitle}${extras?.businessName ? ` (${extras.businessName})` : ''} is now "${status}".${interviewPart}${responsePart}`.slice(0, 490);

    const notifId = await createNotification({
      userId: applicantId,
      title: notifTitle.slice(0, 138),
      body: notifBody,
      type: 'application_status',
      linkTab: 'applications',
      relatedType: 'job_application',
      relatedId: applicationId,
    });

    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: applicantId,
      recipientEmail: extras?.applicantEmail,
      subject: notifTitle,
      body: `${notifBody}${extras?.interviewNote?.trim() ? `\nInterview Details: ${extras.interviewNote.trim()}` : ''}`,
      eventType: 'job_application_updated',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `job_applications/${applicationId}`);
  }
}

export async function setJobApplicationCleared(applicationId: string, cleared: boolean) {
  try {
    await updateDoc(doc(db, 'job_applications', applicationId), {
      ownerCleared: cleared,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `job_applications/${applicationId}`);
  }
}

export async function deleteJobApplication(applicationId: string) {
  try {
    await deleteDoc(doc(db, 'job_applications', applicationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `job_applications/${applicationId}`);
  }
}

// ---------- SEEKER & INVESTOR PROFILES ----------
export async function getJobSeekerProfile(uid: string): Promise<JobSeekerProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'job_seeker_profiles', uid));
    return snap.exists() ? (snap.data() as JobSeekerProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `job_seeker_profiles/${uid}`);
  }
}

export async function saveJobSeekerProfile(profile: Omit<JobSeekerProfile, 'updatedAt'>) {
  try {
    const payload: Record<string, unknown> = {
      ...profile,
      updatedAt: serverTimestamp(),
    };
    Object.keys(payload).forEach((k) => {
      if (payload[k] === undefined) delete payload[k];
    });
    await setDoc(doc(db, 'job_seeker_profiles', profile.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `job_seeker_profiles/${profile.uid}`);
  }
}

export async function listInvestorProfiles(): Promise<InvestorProfile[]> {
  try {
    const q = query(collection(db, 'investor_profiles'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as InvestorProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'investor_profiles');
  }
}

export async function saveInvestorProfile(profile: Omit<InvestorProfile, 'updatedAt'>) {
  try {
    await setDoc(doc(db, 'investor_profiles', profile.uid), {
      ...profile,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `investor_profiles/${profile.uid}`);
  }
}

// ---------- OPPORTUNITIES ----------
export async function listActiveOpportunities(): Promise<BusinessOpportunity[]> {
  try {
    const q = query(collection(db, 'opportunities'), where('isActive', '==', true), limit(80));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BusinessOpportunity)
      .filter((o) => !o.isDeleted && !o.isSample);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'opportunities');
  }
}

export async function createOpportunity(
  data: Omit<BusinessOpportunity, 'id' | 'isActive' | 'isDeleted' | 'createdAt' | 'updatedAt'>,
  confidentialNotes?: string,
) {
  const id = makeId('opp');
  try {
    await setDoc(doc(db, 'opportunities', id), {
      ...data,
      id,
      isActive: true,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (confidentialNotes && confidentialNotes.trim()) {
      await setDoc(doc(db, 'opportunities', id, 'private', 'details'), {
        opportunityId: id,
        ownerId: data.ownerId,
        confidentialNotes: confidentialNotes.trim(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `opportunities/${id}`);
  }
}

export async function updateOpportunity(opportunityId: string, updates: Partial<BusinessOpportunity>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const keys = [
      'title',
      'description',
      'industry',
      'fundingRequirement',
      'requiredAmountINR',
      'partnershipType',
      'contactDetails',
      'pdfUrl',
      'pdfFileName',
      'pdfSizeBytes',
      'pdfMimeType',
      'pdfVisibility',
      'isActive',
      'isDeleted',
    ] as const;
    for (const k of keys) {
      if (updates[k] !== undefined) allowed[k] = updates[k];
    }
    await updateDoc(doc(db, 'opportunities', opportunityId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `opportunities/${opportunityId}`);
  }
}

export async function deleteOpportunity(opportunityId: string) {
  try {
    await updateDoc(doc(db, 'opportunities', opportunityId), {
      isActive: false,
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `opportunities/${opportunityId}`);
  }
}

export async function getConfidentialDetails(opportunityId: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'opportunities', opportunityId, 'private', 'details'));
    return snap.exists() ? (snap.data()?.confidentialNotes as string) : null;
  } catch {
    return null;
  }
}

export async function listSavedOpportunities(userId: string): Promise<SavedOpportunity[]> {
  try {
    const q = query(collection(db, 'saved_opportunities'), where('userId', '==', userId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedOpportunity);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'saved_opportunities');
  }
}

export async function toggleSaveOpportunity(userId: string, opportunityId: string, existingSavedId?: string) {
  try {
    if (existingSavedId) {
      await deleteDoc(doc(db, 'saved_opportunities', existingSavedId));
      return null;
    }
    const id = `${userId}_${opportunityId}`;
    await setDoc(doc(db, 'saved_opportunities', id), {
      id,
      userId,
      opportunityId,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'saved_opportunities');
  }
}

// ---------- NETWORKING & MESSAGING ----------
export async function listMyConnectionRequests(uid: string): Promise<{ incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] }> {
  try {
    const qIn = query(collection(db, 'connection_requests'), where('receiverId', '==', uid), limit(60));
    const qOut = query(collection(db, 'connection_requests'), where('senderId', '==', uid), limit(60));
    const [inSnap, outSnap] = await Promise.all([getDocs(qIn), getDocs(qOut)]);
    return {
      incoming: inSnap.docs.map((d) => d.data() as ConnectionRequest),
      outgoing: outSnap.docs.map((d) => d.data() as ConnectionRequest),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'connection_requests');
  }
}

export async function sendConnectionRequest(params: {
  senderId: string;
  senderName: string;
  senderRole: string;
  receiverId: string;
  receiverName: string;
  receiverEmail?: string;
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
}) {
  if (params.senderId === params.receiverId) {
    throw new Error('You cannot send a connection request to yourself.');
  }
  const id = makeId('creq');
  try {
    // Prevent duplicate active requests for the same business/opportunity pair
    const existingSnap = await getDocs(
      query(
        collection(db, 'connection_requests'),
        where('senderId', '==', params.senderId),
        where('receiverId', '==', params.receiverId),
        limit(15),
      ),
    );
    const hasActiveDuplicate = existingSnap.docs.some((d) => {
      const r = d.data() as ConnectionRequest;
      const sameTarget = (r.opportunityId || '') === (params.opportunityId || '') && (r.businessId || '') === (params.businessId || '');
      return sameTarget && ['pending', 'pending_review', 'accepted', 'discussion', 'confirmed'].includes(r.status);
    });
    if (hasActiveDuplicate) {
      throw new Error('An active request has already been sent for this opportunity. Track its progress in Request History.');
    }

    const payload: Record<string, unknown> = {
      id,
      senderId: params.senderId,
      senderName: params.senderName,
      senderRole: params.senderRole,
      receiverId: params.receiverId,
      receiverName: params.receiverName,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const optionalKeys = [
      'businessId',
      'businessName',
      'opportunityId',
      'requestType',
      'investorType',
      'investorLocation',
      'investorPhotoUrl',
      'contactPhone',
      'contactEmail',
      'investmentInterest',
      'message',
    ] as const;
    for (const k of optionalKeys) {
      const val = params[k];
      if (val !== undefined && val !== '') payload[k] = val;
    }
    if (typeof params.proposedAmountINR === 'number' && !Number.isNaN(params.proposedAmountINR) && params.proposedAmountINR >= 0) {
      payload.proposedAmountINR = params.proposedAmountINR;
    }

    await setDoc(doc(db, 'connection_requests', id), payload);
    const notifTitle =
      params.requestType === 'interest' || params.opportunityId
        ? 'New Investor Interest & Request'
        : 'New Connection Request';
    const amtText =
      typeof params.proposedAmountINR === 'number' && params.proposedAmountINR > 0
        ? ` Proposed: ₹${params.proposedAmountINR.toLocaleString('en-IN')}.`
        : '';
    const notifBody = `${params.senderName} (${params.senderRole}) sent a request${params.businessName ? ` for ${params.businessName}` : ''}.${amtText}`.slice(0, 490);
    const notifId = await createNotification({
      userId: params.receiverId,
      title: notifTitle,
      body: notifBody,
      type: 'connection_request',
      linkTab: 'investor_requests',
      relatedType: 'connection_request',
      relatedId: id,
    });
    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: params.receiverId,
      recipientEmail: params.receiverEmail,
      subject: `${notifTitle} from ${params.senderName}`,
      body: `${notifBody}\nEmail: ${params.contactEmail || 'Not shared'}\nPhone: ${params.contactPhone || 'Not shared'}\nMessage: ${params.message || '—'}`,
      eventType: 'investor_request_submitted',
    });
    return id;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already been sent') || err.message.includes('yourself'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `connection_requests/${id}`);
  }
}

export function formatRequestStatusLabel(status: ConnectionRequestStatus): string {
  switch (status) {
    case 'pending':
      return 'Request Sent';
    case 'pending_review':
      return 'Pending Review';
    case 'accepted':
      return 'Accepted';
    case 'discussion':
      return 'Discussion in Progress';
    case 'confirmed':
      return 'Partnership Confirmed';
    case 'rejected':
      return 'Rejected';
    default:
      return status;
  }
}

export async function ensureConnectionDoc(params: {
  uidA: string;
  uidB: string;
  nameA: string;
  nameB: string;
}): Promise<string> {
  const connId = deterministicConnectionId(params.uidA, params.uidB);
  const connRef = doc(db, 'connections', connId);
  const existing = await getDoc(connRef);
  if (!existing.exists()) {
    const userA = params.uidA < params.uidB ? params.uidA : params.uidB;
    const userB = params.uidA < params.uidB ? params.uidB : params.uidA;
    const userAName = params.uidA < params.uidB ? params.nameA : params.nameB;
    const userBName = params.uidA < params.uidB ? params.nameB : params.nameA;
    await setDoc(connRef, {
      id: connId,
      participantIds: [userA, userB],
      userA,
      userB,
      userAName,
      userBName,
      createdAt: serverTimestamp(),
    });
  }
  return connId;
}

export async function respondToConnectionRequest(
  req: ConnectionRequest,
  decision: ConnectionRequestStatus,
  ownerResponse?: string,
) {
  try {
    const updates: Record<string, unknown> = {
      status: decision,
      updatedAt: serverTimestamp(),
    };
    if (ownerResponse !== undefined) updates.ownerResponse = ownerResponse.trim().slice(0, 2000);
    await updateDoc(doc(db, 'connection_requests', req.id), updates);

    if (decision === 'accepted' || decision === 'discussion' || decision === 'confirmed') {
      await ensureConnectionDoc({
        uidA: req.senderId,
        uidB: req.receiverId,
        nameA: req.senderName,
        nameB: req.receiverName,
      });
    }

    const label = formatRequestStatusLabel(decision);
    const msgPart = ownerResponse?.trim() ? ` Response: ${ownerResponse.trim().slice(0, 180)}` : '';
    const notifTitle = `Investment Request: ${label}`;
    const notifBody = `${req.businessName || req.receiverName} updated your request status to "${label}".${msgPart}`.slice(0, 490);
    const notifId = await createNotification({
      userId: req.senderId,
      title: notifTitle.slice(0, 138),
      body: notifBody,
      type: decision === 'rejected' ? 'connection_rejected' : 'connection_accepted',
      linkTab: 'network',
      relatedType: 'connection_request',
      relatedId: req.id,
    });
    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: req.senderId,
      recipientEmail: req.contactEmail,
      subject: notifTitle,
      body: notifBody,
      eventType: 'investor_request_updated',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `connection_requests/${req.id}`);
  }
}

export async function setConnectionRequestCleared(requestId: string, cleared: boolean) {
  try {
    await updateDoc(doc(db, 'connection_requests', requestId), {
      ownerCleared: cleared,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `connection_requests/${requestId}`);
  }
}

export async function deleteConnectionRequest(requestId: string) {
  try {
    await deleteDoc(doc(db, 'connection_requests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `connection_requests/${requestId}`);
  }
}

export async function listMyConnections(uid: string): Promise<Connection[]> {
  try {
    const q = query(collection(db, 'connections'), where('participantIds', 'array-contains', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Connection);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'connections');
  }
}

export async function listMessagesForUser(uid: string): Promise<Message[]> {
  try {
    const qSent = query(collection(db, 'messages'), where('senderId', '==', uid), limit(100));
    const qRecv = query(collection(db, 'messages'), where('receiverId', '==', uid), limit(100));
    const [sSnap, rSnap] = await Promise.all([getDocs(qSent), getDocs(qRecv)]);
    const all = new Map<string, Message>();
    for (const d of [...sSnap.docs, ...rSnap.docs]) {
      all.set(d.id, d.data() as Message);
    }
    return Array.from(all.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'messages');
  }
}

export async function sendDirectMessage(params: {
  connectionId: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  text: string;
}) {
  const id = makeId('msg');
  try {
    await setDoc(doc(db, 'messages', id), {
      ...params,
      id,
      createdAt: serverTimestamp(),
    });
    await createNotification({
      userId: params.receiverId,
      title: `New message from ${params.senderName}`,
      body: params.text.slice(0, 120),
      type: 'message',
      linkTab: 'network',
      relatedType: 'message',
      relatedId: params.connectionId,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `messages/${id}`);
  }
}

export async function ensureConnectionAndSendMessage(params: {
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  text: string;
}) {
  const connectionId = await ensureConnectionDoc({
    uidA: params.senderId,
    uidB: params.receiverId,
    nameA: params.senderName,
    nameB: params.receiverName,
  });
  await sendDirectMessage({
    connectionId,
    senderId: params.senderId,
    senderName: params.senderName,
    receiverId: params.receiverId,
    text: params.text,
  });
  return connectionId;
}

// ---------- REVIEWS ----------
export async function listActiveReviews(): Promise<Review[]> {
  try {
    const q = query(collection(db, 'reviews'), where('isActive', '==', true), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Review);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reviews');
  }
}

export async function submitReview(params: {
  targetType: 'product' | 'business';
  targetId: string;
  businessId: string;
  reviewerId: string;
  reviewerName: string;
  rating: number;
  comment: string;
}) {
  const id = `${params.targetType}_${params.targetId}_${params.reviewerId}`;
  const safeReviewerName = (params.reviewerName || '').trim().slice(0, 120) || 'Customer';
  const safeComment = (params.comment || '').trim().slice(0, 1500);
  const safeRating = Math.min(5, Math.max(1, Number(params.rating) || 5));
  if (!safeComment) {
    throw new Error('Please write a short comment before submitting your review.');
  }

  try {
    await setDoc(doc(db, 'reviews', id), {
      targetType: params.targetType,
      targetId: params.targetId,
      businessId: params.businessId,
      reviewerId: params.reviewerId,
      reviewerName: safeReviewerName,
      rating: safeRating,
      comment: safeComment,
      id,
      reported: false,
      isActive: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'permission-denied') {
      try {
        const existing = await getDoc(doc(db, 'reviews', id));
        if (existing.exists()) {
          throw new Error('You have already submitted a review for this item.');
        }
      } catch (checkErr) {
        if (checkErr instanceof Error && checkErr.message.includes('already submitted')) {
          throw checkErr;
        }
      }
    }
    if (err instanceof Error && err.message.includes('already submitted')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
  }
}

export async function reportReview(reviewId: string) {
  try {
    await updateDoc(doc(db, 'reviews', reviewId), { reported: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

// ---------- BIZTWIN AI RECORDS ----------
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export async function listOwnerBizTwinData(ownerId: string): Promise<{
  sales: SalesRecord[];
  expenses: ExpenseRecord[];
  inventory: InventoryRecord[];
  predictions: AiPrediction[];
}> {
  try {
    const [sSnap, eSnap, iSnap, pSnap] = await Promise.all([
      getDocs(query(collection(db, 'sales_records'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(collection(db, 'expense_records'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(collection(db, 'inventory_records'), where('ownerId', '==', ownerId), limit(300))),
      getDocs(query(collection(db, 'ai_predictions'), where('ownerId', '==', ownerId), limit(25))),
    ]);
    return {
      sales: sSnap.docs.map((d) => d.data() as SalesRecord),
      expenses: eSnap.docs.map((d) => d.data() as ExpenseRecord),
      inventory: iSnap.docs.map((d) => d.data() as InventoryRecord),
      predictions: pSnap.docs.map((d) => d.data() as AiPrediction),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'biztwin_records');
  }
}

export async function addSalesRecordsBatch(records: Omit<SalesRecord, 'id' | 'createdAt' | 'updatedAt'>[]) {
  try {
    const chunkSize = 400;
    for (let i = 0; i < records.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const r of records.slice(i, i + chunkSize)) {
        const id = makeId('sale');
        batch.set(
          doc(db, 'sales_records', id),
          stripUndefined({ ...r, id, createdAt: serverTimestamp() }),
        );
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sales_records');
  }
}

export async function updateSalesRecord(
  recordId: string,
  updates: Partial<Pick<SalesRecord, 'productName' | 'quantitySold' | 'sellingPrice' | 'date' | 'totalRevenue' | 'customerName' | 'dedupeKey'>>,
) {
  try {
    const payload = stripUndefined({
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'sales_records', recordId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales_records/${recordId}`);
  }
}

export async function deleteSalesRecord(recordId: string) {
  try {
    await deleteDoc(doc(db, 'sales_records', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sales_records/${recordId}`);
  }
}

export async function addExpenseRecordsBatch(records: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>[]) {
  try {
    const chunkSize = 400;
    for (let i = 0; i < records.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const r of records.slice(i, i + chunkSize)) {
        const id = makeId('exp');
        batch.set(
          doc(db, 'expense_records', id),
          stripUndefined({ ...r, id, createdAt: serverTimestamp() }),
        );
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'expense_records');
  }
}

export async function updateExpenseRecord(
  recordId: string,
  updates: Partial<Pick<ExpenseRecord, 'expenseCategory' | 'amount' | 'date' | 'description' | 'paymentMethod' | 'dedupeKey'>>,
) {
  try {
    const payload = stripUndefined({
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'expense_records', recordId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expense_records/${recordId}`);
  }
}

export async function deleteExpenseRecord(recordId: string) {
  try {
    await deleteDoc(doc(db, 'expense_records', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expense_records/${recordId}`);
  }
}

export async function upsertProductCostRows(params: {
  businessId: string;
  businessName: string;
  businessLocation?: string;
  ownerId: string;
  existingProducts: Product[];
  rows: {
    productName: string;
    sellingPriceINR: number;
    estimatedExpenseINR: number;
  }[];
}): Promise<{ updatedCount: number; createdCount: number }> {
  const { businessId, businessName, businessLocation, ownerId, existingProducts, rows } = params;
  const byKey = new Map<string, Product>();
  for (const p of existingProducts) {
    if (p.businessId === businessId && !p.isDeleted) {
      byKey.set(p.name.trim().toLowerCase().replace(/\s+/g, ' '), p);
    }
  }

  let updatedCount = 0;
  let createdCount = 0;

  try {
    const chunkSize = 350;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const r of rows.slice(i, i + chunkSize)) {
        const key = r.productName.trim().toLowerCase().replace(/\s+/g, ' ');
        const match = byKey.get(key);
        if (match) {
          batch.update(doc(db, 'products', match.id), {
            price: Number(r.sellingPriceINR.toFixed(2)),
            costPrice: Number(r.estimatedExpenseINR.toFixed(2)),
            updatedAt: serverTimestamp(),
          });
          updatedCount += 1;
        } else {
          const id = makeId('prod');
          batch.set(
            doc(db, 'products', id),
            stripUndefined({
              id,
              businessId,
              businessName: businessName.slice(0, 140),
              ...(businessLocation ? { businessLocation: businessLocation.slice(0, 120) } : {}),
              ownerId,
              name: r.productName.trim().slice(0, 140),
              description: '',
              category: 'General',
              price: Number(r.sellingPriceINR.toFixed(2)),
              costPrice: Number(r.estimatedExpenseINR.toFixed(2)),
              stockQuantity: 0,
              availability: 'In Stock',
              imageUrls: [],
              isActive: true,
              isDeleted: false,
              isSample: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
          createdCount += 1;
        }
      }
      await batch.commit();
    }
    return { updatedCount, createdCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function addInventoryRecordsBatch(records: Omit<InventoryRecord, 'id' | 'createdAt'>[]) {
  try {
    const batch = writeBatch(db);
    for (const r of records) {
      const id = makeId('inv');
      batch.set(doc(db, 'inventory_records', id), { ...r, id, createdAt: serverTimestamp() });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'inventory_records');
  }
}

export async function saveAiPrediction(data: Omit<AiPrediction, 'id' | 'createdAt'>) {
  const id = makeId('pred');
  try {
    await setDoc(doc(db, 'ai_predictions', id), {
      ...data,
      id,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `ai_predictions/${id}`);
  }
}

// ---------- NOTIFICATIONS ----------
export async function listMyNotifications(userId: string): Promise<NotificationItem[]> {
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch {
    try {
      const fallback = query(collection(db, 'notifications'), where('userId', '==', userId), limit(40));
      const snap = await getDocs(fallback);
      return snap.docs.map((d) => d.data() as NotificationItem);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    }
  }
}

export async function createNotification(
  data: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>,
): Promise<string> {
  const id = makeId('notif');
  try {
    const payload: Record<string, unknown> = {
      ...data,
      id,
      read: false,
      createdAt: serverTimestamp(),
    };
    Object.keys(payload).forEach((k) => {
      if (payload[k] === undefined || payload[k] === '') delete payload[k];
    });
    await setDoc(doc(db, 'notifications', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(notificationId: string) {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: NotificationItem[]) {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const n of unread.slice(0, 100)) {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ---------- CUSTOMER ORDERS & ENQUIRIES ----------
export async function createCustomerOrder(params: {
  businessId: string;
  businessName: string;
  ownerId: string;
  ownerEmail?: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  items: CustomerOrderItem[];
  orderType: 'order' | 'enquiry';
  notes?: string;
}): Promise<string> {
  const id = makeId('ord');
  const totalAmountINR = params.items.reduce((sum, item) => sum + item.subtotal, 0);
  try {
    const payload: Record<string, unknown> = {
      id,
      businessId: params.businessId,
      businessName: params.businessName.slice(0, 140),
      ownerId: params.ownerId,
      customerId: params.customerId,
      customerName: params.customerName.slice(0, 120),
      items: params.items,
      totalAmountINR,
      orderType: params.orderType,
      status: 'Order Placed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.ownerEmail?.trim()) payload.ownerEmail = params.ownerEmail.trim().slice(0, 180);
    if (params.customerEmail?.trim()) payload.customerEmail = params.customerEmail.trim().slice(0, 180);
    if (params.customerPhone?.trim()) payload.customerPhone = params.customerPhone.trim().slice(0, 40);
    if (params.notes?.trim()) payload.notes = params.notes.trim().slice(0, 2000);

    await setDoc(doc(db, 'orders', id), payload);

    const itemSummary = params.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ');
    const notifTitle = params.orderType === 'enquiry' ? 'New Customer Enquiry' : 'New Customer Order Placed';
    const notifBody = `${params.customerName} (${params.orderType === 'enquiry' ? 'Enquiry' : `₹${totalAmountINR.toLocaleString('en-IN')}`}) for ${params.businessName}: ${itemSummary}`.slice(0, 490);
    const notifId = await createNotification({
      userId: params.ownerId,
      title: notifTitle,
      body: notifBody,
      type: 'customer_order',
      linkTab: 'orders',
      relatedType: 'order',
      relatedId: id,
    });
    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: params.ownerId,
      recipientEmail: params.ownerEmail,
      subject: `${notifTitle} — ${params.businessName}`,
      body: `${notifBody}\nCustomer Phone: ${params.customerPhone || 'Not provided'}\nEmail: ${params.customerEmail || 'Not provided'}\nNotes: ${params.notes || '—'}`,
      eventType: 'customer_order_created',
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${id}`);
  }
}

export async function updateCustomerOrderStatus(
  order: CustomerOrder,
  status: OrderStatus,
  ownerResponse?: string,
) {
  try {
    const updates: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (ownerResponse !== undefined) updates.ownerResponse = ownerResponse.trim().slice(0, 2000);
    await updateDoc(doc(db, 'orders', order.id), updates);

    const msgPart = ownerResponse?.trim() ? ` Note: ${ownerResponse.trim().slice(0, 180)}` : '';
    const notifTitle = `Order Status: ${status}`;
    const notifBody = `Your ${order.orderType} with ${order.businessName} is now "${status}".${msgPart}`.slice(0, 490);
    const notifId = await createNotification({
      userId: order.customerId,
      title: notifTitle.slice(0, 138),
      body: notifBody,
      type: 'order_status',
      linkTab: 'orders',
      relatedType: 'order',
      relatedId: order.id,
    });
    void dispatchEmailNotification({
      notificationId: notifId,
      recipientUid: order.customerId,
      recipientEmail: order.customerEmail,
      subject: `${notifTitle} — ${order.businessName}`,
      body: notifBody,
      eventType: 'customer_order_updated',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function setCustomerOrderCleared(orderId: string, cleared: boolean) {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      ownerCleared: cleared,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function deleteCustomerOrder(orderId: string) {
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${orderId}`);
  }
}

export async function listOrdersForOwner(ownerId: string): Promise<CustomerOrder[]> {
  try {
    const q = query(collection(db, 'orders'), where('ownerId', '==', ownerId), limit(120));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerOrder));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export async function listOrdersForCustomer(customerId: string): Promise<CustomerOrder[]> {
  try {
    const q = query(collection(db, 'orders'), where('customerId', '==', customerId), limit(120));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerOrder));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export async function listEmailLogsForUser(uid: string): Promise<EmailDeliveryLog[]> {
  try {
    const [sSnap, rSnap] = await Promise.all([
      getDocs(query(collection(db, 'email_logs'), where('senderUid', '==', uid), limit(60))),
      getDocs(query(collection(db, 'email_logs'), where('recipientUid', '==', uid), limit(60))),
    ]);
    const map = new Map<string, EmailDeliveryLog>();
    for (const d of [...sSnap.docs, ...rSnap.docs]) {
      map.set(d.id, d.data() as EmailDeliveryLog);
    }
    return sortByCreatedDesc(Array.from(map.values()));
  } catch {
    return [];
  }
}

// ---------- REAL-TIME ONSNAPSHOT SUBSCRIPTIONS ----------
export function subscribeApplicationsForOwner(
  ownerId: string,
  onChange: (apps: JobApplication[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'job_applications'), where('businessOwnerId', '==', ownerId), limit(120));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as JobApplication))),
    (err) => console.warn('Owner applications listener warning:', err.message),
  );
}

export function subscribeApplicationsForApplicant(
  applicantId: string,
  onChange: (apps: JobApplication[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'job_applications'), where('applicantId', '==', applicantId), limit(120));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as JobApplication))),
    (err) => console.warn('Applicant applications listener warning:', err.message),
  );
}

export function subscribeConnectionRequestsForUser(
  uid: string,
  onIncoming: (reqs: ConnectionRequest[]) => void,
  onOutgoing: (reqs: ConnectionRequest[]) => void,
): Unsubscribe {
  const qIn = query(collection(db, 'connection_requests'), where('receiverId', '==', uid), limit(80));
  const qOut = query(collection(db, 'connection_requests'), where('senderId', '==', uid), limit(80));
  const unsubIn = onSnapshot(
    qIn,
    (snap) => onIncoming(sortByCreatedDesc(snap.docs.map((d) => d.data() as ConnectionRequest))),
    (err) => console.warn('Incoming requests listener warning:', err.message),
  );
  const unsubOut = onSnapshot(
    qOut,
    (snap) => onOutgoing(sortByCreatedDesc(snap.docs.map((d) => d.data() as ConnectionRequest))),
    (err) => console.warn('Outgoing requests listener warning:', err.message),
  );
  return () => {
    unsubIn();
    unsubOut();
  };
}

export function subscribeConnectionsForUser(
  uid: string,
  onChange: (conns: Connection[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'connections'), where('participantIds', 'array-contains', uid), limit(80));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as Connection))),
    (err) => console.warn('Connections listener warning:', err.message),
  );
}

export function subscribeMessagesForUser(
  uid: string,
  onChange: (msgs: Message[]) => void,
): Unsubscribe {
  const sentMap = new Map<string, Message>();
  const recvMap = new Map<string, Message>();
  const emit = () => {
    const merged = new Map<string, Message>();
    sentMap.forEach((v, k) => merged.set(k, v));
    recvMap.forEach((v, k) => merged.set(k, v));
    onChange(sortByCreatedAsc(Array.from(merged.values())));
  };
  const qSent = query(collection(db, 'messages'), where('senderId', '==', uid), limit(150));
  const qRecv = query(collection(db, 'messages'), where('receiverId', '==', uid), limit(150));
  const unsubSent = onSnapshot(
    qSent,
    (snap) => {
      sentMap.clear();
      snap.docs.forEach((d) => sentMap.set(d.id, d.data() as Message));
      emit();
    },
    (err) => console.warn('Sent messages listener warning:', err.message),
  );
  const unsubRecv = onSnapshot(
    qRecv,
    (snap) => {
      recvMap.clear();
      snap.docs.forEach((d) => recvMap.set(d.id, d.data() as Message));
      emit();
    },
    (err) => console.warn('Received messages listener warning:', err.message),
  );
  return () => {
    unsubSent();
    unsubRecv();
  };
}

export function subscribeNotificationsForUser(
  uid: string,
  onChange: (notifs: NotificationItem[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userId', '==', uid), limit(80));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as NotificationItem))),
    (err) => console.warn('Notifications listener warning:', err.message),
  );
}

export function subscribeOrdersForOwner(
  ownerId: string,
  onChange: (orders: CustomerOrder[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('ownerId', '==', ownerId), limit(120));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerOrder))),
    (err) => console.warn('Owner orders listener warning:', err.message),
  );
}

export function subscribeOrdersForCustomer(
  customerId: string,
  onChange: (orders: CustomerOrder[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('customerId', '==', customerId), limit(120));
  return onSnapshot(
    q,
    (snap) => onChange(sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerOrder))),
    (err) => console.warn('Customer orders listener warning:', err.message),
  );
}

export function subscribeEmailLogsForUser(
  uid: string,
  onChange: (logs: EmailDeliveryLog[]) => void,
): Unsubscribe {
  const sentMap = new Map<string, EmailDeliveryLog>();
  const recvMap = new Map<string, EmailDeliveryLog>();
  const emit = () => {
    const merged = new Map<string, EmailDeliveryLog>();
    sentMap.forEach((v, k) => merged.set(k, v));
    recvMap.forEach((v, k) => merged.set(k, v));
    onChange(sortByCreatedDesc(Array.from(merged.values())));
  };
  const unsubSent = onSnapshot(
    query(collection(db, 'email_logs'), where('senderUid', '==', uid), limit(60)),
    (snap) => {
      sentMap.clear();
      snap.docs.forEach((d) => sentMap.set(d.id, d.data() as EmailDeliveryLog));
      emit();
    },
    (err) => console.warn('Sent email logs listener warning:', err.message),
  );
  const unsubRecv = onSnapshot(
    query(collection(db, 'email_logs'), where('recipientUid', '==', uid), limit(60)),
    (snap) => {
      recvMap.clear();
      snap.docs.forEach((d) => recvMap.set(d.id, d.data() as EmailDeliveryLog));
      emit();
    },
    (err) => console.warn('Received email logs listener warning:', err.message),
  );
  return () => {
    unsubSent();
    unsubRecv();
  };
}

// ---------- ADMIN ----------
export async function listAdminAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listAdminAllBusinesses(): Promise<BusinessProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'businesses'), limit(150)));
    return snap.docs
      .map((d) => d.data() as BusinessProfile)
      .filter((b) => !b.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function adminCreateBusiness(
  data: Omit<BusinessProfile, 'id' | 'viewsCount' | 'isActive' | 'isDeleted' | 'createdAt' | 'updatedAt'>,
) {
  return createBusiness(data);
}

export async function adminUpdateBusiness(businessId: string, updates: Partial<BusinessProfile>) {
  return updateBusiness(businessId, updates);
}

export async function listAdminAllReviews(): Promise<Review[]> {
  try {
    const snap = await getDocs(query(collection(db, 'reviews'), limit(150)));
    return snap.docs.map((d) => d.data() as Review);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reviews');
  }
}

export async function adminToggleUserStatus(uid: string, status: 'active' | 'suspended') {
  try {
    await updateDoc(doc(db, 'users', uid), { status, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminToggleBusinessActive(businessId: string, isActive: boolean) {
  try {
    await updateDoc(doc(db, 'businesses', businessId), { isActive, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function adminToggleReviewActive(reviewId: string, isActive: boolean) {
  try {
    await updateDoc(doc(db, 'reviews', reviewId), { isActive, reported: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

// ---------- CUSTOMER DEMAND ANALYTICS EVENTS ----------
export async function recordProductSearchEvent(
  event: Omit<ProductSearchEvent, 'id' | 'createdAt'>,
): Promise<string | null> {
  const id = makeId('srch');
  try {
    const payload: Record<string, unknown> = {
      id,
      searchKeyword: event.searchKeyword.slice(0, 200),
      normalizedKeyword: event.normalizedKeyword.slice(0, 200),
      resultsCount: event.resultsCount,
      matchedProductIds: event.matchedProductIds.slice(0, 50),
      matchedProductNames: event.matchedProductNames.slice(0, 50),
      matchedBusinessIds: event.matchedBusinessIds.slice(0, 50),
      matchedBusinessOwnerIds: event.matchedBusinessOwnerIds.slice(0, 50),
      sessionHash: event.sessionHash,
      searchedDate: event.searchedDate,
      createdAt: serverTimestamp(),
    };
    if (event.category) payload.category = event.category.slice(0, 80);
    if (event.location) payload.location = event.location.slice(0, 120);
    if (typeof event.minPrice === 'number' && !Number.isNaN(event.minPrice) && event.minPrice >= 0) {
      payload.minPrice = event.minPrice;
    }
    if (typeof event.maxPrice === 'number' && !Number.isNaN(event.maxPrice) && event.maxPrice >= 0) {
      payload.maxPrice = event.maxPrice;
    }
    if (event.customerId) payload.customerId = event.customerId;

    await setDoc(doc(db, 'product_search_events', id), payload);
    return id;
  } catch {
    return null;
  }
}

export async function recordProductViewEvent(
  event: Omit<ProductViewEvent, 'id' | 'createdAt'>,
): Promise<string | null> {
  const id = makeId('view');
  try {
    const payload: Record<string, unknown> = {
      id,
      productId: event.productId,
      productName: event.productName.slice(0, 140),
      category: (event.category || 'General').slice(0, 80),
      businessId: event.businessId,
      businessName: event.businessName.slice(0, 140),
      businessOwnerId: event.businessOwnerId,
      sessionHash: event.sessionHash,
      source: event.source,
      viewedDate: event.viewedDate,
      createdAt: serverTimestamp(),
    };
    if (event.customerId) payload.customerId = event.customerId;

    await setDoc(doc(db, 'product_view_events', id), payload);
    return id;
  } catch {
    return null;
  }
}

export async function recordProductContactEvent(
  event: Omit<ProductContactEvent, 'id' | 'createdAt'>,
): Promise<string | null> {
  const id = makeId('cnt');
  try {
    const payload: Record<string, unknown> = {
      id,
      productId: event.productId,
      productName: event.productName.slice(0, 140),
      businessId: event.businessId,
      businessOwnerId: event.businessOwnerId,
      sessionHash: event.sessionHash,
      actionType: event.actionType,
      actionDate: event.actionDate,
      createdAt: serverTimestamp(),
    };
    if (event.customerId) payload.customerId = event.customerId;

    await setDoc(doc(db, 'product_contact_events', id), payload);
    return id;
  } catch {
    return null;
  }
}

export async function listOwnerDemandEvents(ownerId: string): Promise<{
  searchEvents: ProductSearchEvent[];
  viewEvents: ProductViewEvent[];
  contactEvents: ProductContactEvent[];
}> {
  try {
    const [sSnap, vSnap, cSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'product_search_events'),
          where('matchedBusinessOwnerIds', 'array-contains', ownerId),
          limit(300),
        ),
      ),
      getDocs(
        query(
          collection(db, 'product_view_events'),
          where('businessOwnerId', '==', ownerId),
          limit(300),
        ),
      ),
      getDocs(
        query(
          collection(db, 'product_contact_events'),
          where('businessOwnerId', '==', ownerId),
          limit(300),
        ),
      ),
    ]);

    return {
      searchEvents: sSnap.docs.map((d) => d.data() as ProductSearchEvent),
      viewEvents: vSnap.docs.map((d) => d.data() as ProductViewEvent),
      contactEvents: cSnap.docs.map((d) => d.data() as ProductContactEvent),
    };
  } catch (err) {
    console.warn('Demand event query warning:', err);
    return { searchEvents: [], viewEvents: [], contactEvents: [] };
  }
}

// ---------- ADMIN EXTENDED MANAGEMENT, CATEGORIES, SETTINGS & AUDIT LOGS ----------
export async function listActiveCategories(): Promise<CategoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(150)));
    return snap.docs.map((d) => d.data() as CategoryItem);
  } catch {
    return [];
  }
}

export async function createCategory(data: { name: string; scope: 'business' | 'product' | 'both'; description?: string }) {
  const id = makeId('cat');
  try {
    await setDoc(doc(db, 'categories', id), {
      id,
      name: data.name.trim(),
      scope: data.scope,
      description: (data.description || '').trim(),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `categories/${id}`);
  }
}

export async function updateCategory(categoryId: string, updates: Partial<CategoryItem>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) allowed.name = updates.name.trim();
    if (updates.scope !== undefined) allowed.scope = updates.scope;
    if (updates.description !== undefined) allowed.description = updates.description.trim();
    if (updates.isActive !== undefined) allowed.isActive = updates.isActive;
    await updateDoc(doc(db, 'categories', categoryId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `categories/${categoryId}`);
  }
}

export async function deleteCategory(categoryId: string) {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function logAdminAction(params: {
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: AdminAuditLog['targetType'];
  targetId: string;
  summary: string;
}) {
  const id = makeId('audit');
  try {
    await setDoc(doc(db, 'admin_audit_logs', id), {
      id,
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.action.slice(0, 80),
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 180),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging failure
  }
}

export async function listAdminAuditLogs(): Promise<AdminAuditLog[]> {
  try {
    const q = query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminAuditLog);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'admin_audit_logs'), limit(120)));
      return snap.docs.map((d) => d.data() as AdminAuditLog);
    } catch {
      return [];
    }
  }
}

export async function getPlatformSettings(): Promise<PlatformSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'platform_settings', 'global'));
    return snap.exists() ? (snap.data() as PlatformSettings) : null;
  } catch {
    return null;
  }
}

export async function savePlatformSettings(settings: Omit<PlatformSettings, 'id' | 'updatedAt'>) {
  try {
    await setDoc(doc(db, 'platform_settings', 'global'), {
      ...settings,
      id: 'global',
      defaultCurrency: 'INR',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platform_settings/global');
  }
}

export async function listAdminAllProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(250)));
    return snap.docs
      .map((d) => d.data() as Product)
      .filter((p) => !p.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function listAdminAllJobs(): Promise<Job[]> {
  try {
    const snap = await getDocs(query(collection(db, 'jobs'), limit(200)));
    return snap.docs
      .map((d) => d.data() as Job)
      .filter((j) => !j.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'jobs');
  }
}

export async function listAdminAllOpportunities(): Promise<BusinessOpportunity[]> {
  try {
    const snap = await getDocs(query(collection(db, 'opportunities'), limit(200)));
    return snap.docs
      .map((d) => d.data() as BusinessOpportunity)
      .filter((o) => !o.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'opportunities');
  }
}

export async function listAdminAllConnectionRequests(): Promise<ConnectionRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'connection_requests'), limit(200)));
    return snap.docs.map((d) => d.data() as ConnectionRequest);
  } catch {
    return [];
  }
}

export async function listAdminAllConnections(): Promise<Connection[]> {
  try {
    const snap = await getDocs(query(collection(db, 'connections'), limit(200)));
    return snap.docs.map((d) => d.data() as Connection);
  } catch {
    return [];
  }
}

export async function adminUpdateUser(uid: string, updates: Partial<Pick<UserProfile, 'fullName' | 'mobile' | 'location' | 'roles' | 'activeRole' | 'status'>>) {
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.fullName !== undefined) allowed.fullName = updates.fullName.trim();
    if (updates.mobile !== undefined) allowed.mobile = updates.mobile.trim();
    if (updates.location !== undefined) allowed.location = updates.location.trim();
    if (updates.roles !== undefined) allowed.roles = updates.roles;
    if (updates.activeRole !== undefined) allowed.activeRole = updates.activeRole;
    if (updates.status !== undefined) allowed.status = updates.status;
    await updateDoc(doc(db, 'users', uid), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminModerateReview(reviewId: string, isActive: boolean, reason?: string) {
  try {
    const payload: Record<string, unknown> = {
      isActive,
      reported: false,
    };
    if (reason && reason.trim()) {
      payload.moderationReason = reason.trim().slice(0, 300);
    }
    await updateDoc(doc(db, 'reviews', reviewId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

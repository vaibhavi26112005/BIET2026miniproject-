import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Briefcase,
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  Info,
  Languages,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  CertificateItem,
  Connection,
  Job,
  JobApplication,
  JobSeekerProfile,
  Message,
  UserProfile,
} from '../../types/index.ts';
import { saveJobSeekerProfile, sendDirectMessage, submitJobApplication } from '../../services/firestoreService.ts';
import {
  deleteCertificateFile,
  deleteMediaAssetByUrl,
  uploadCertificateFile,
  uploadProfilePhotoFile,
  validateCertificateFile,
} from '../../lib/uploadClient.ts';
import { downloadStoredAsset } from '../../lib/downloadAsset.ts';
import { computeProfileCompletion } from '../../lib/profileCompletion.ts';
import { formatINR } from '../../lib/currency.ts';
import { SafeImage } from '../BrandLogo.tsx';
import { ImageLightbox, type LightboxImageState } from '../ImageLightbox.tsx';
import { PdfViewerModal } from '../PdfViewerModal.tsx';

type SeekerSubTab = 'recommended' | 'search' | 'applications' | 'messages' | 'my_profile' | 'profile';

function formatTimestampDate(val: unknown): string {
  if (!val) return 'Just now';
  try {
    if (
      typeof val === 'object' &&
      val !== null &&
      'toDate' in val &&
      typeof (val as { toDate: () => Date }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    if (
      typeof val === 'object' &&
      val !== null &&
      'seconds' in val &&
      typeof (val as { seconds: number }).seconds === 'number'
    ) {
      return new Date((val as { seconds: number }).seconds * 1000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    const d = new Date(String(val));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  } catch {
    // ignore
  }
  return 'Recent';
}

interface JobSeekerDashboardProps {
  user: UserProfile;
  jobs: Job[];
  applications: JobApplication[];
  seekerProfile: JobSeekerProfile | null;
  connections: Connection[];
  messages: Message[];
  requestedTab?: { tab: string; nonce: number } | null;
  onRefresh: () => Promise<void>;
}

function parseJobLocation(job: Job): { city: string; state: string } {
  if (job.city || job.state) {
    return {
      city: (job.city || '').trim(),
      state: (job.state || '').trim(),
    };
  }
  const parts = (job.location || '').split(',').map((p) => p.trim());
  return {
    city: parts[0] || '',
    state: parts[1] || '',
  };
}

function isJobExpired(job: Job): boolean {
  if (!job.deadline) return false;
  const d = new Date(job.deadline);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

function extractYears(text: string): number {
  const m = text.match(/(\d+(\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

function splitCsv(text: string, max = 25): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, max);
}

function buildInitialForm(user: UserProfile, sp: JobSeekerProfile | null) {
  return {
    fullName: sp?.fullName ?? user.fullName,
    email: sp?.email ?? user.email ?? '',
    mobile: sp?.mobile ?? user.mobile ?? '',
    dateOfBirth: sp?.dateOfBirth ?? '',
    headline: sp?.headline ?? '',
    photoUrl: sp?.photoUrl ?? '',
    currentCity: sp?.currentCity ?? (user.location?.split(',')[0]?.trim() || ''),
    preferredCity:
      sp?.preferredCity ??
      (sp?.preferredLocation?.split(',')[0]?.trim() || user.location?.split(',')[0]?.trim() || ''),
    state: sp?.state ?? (user.location?.split(',')[1]?.trim() || ''),
    skills: sp?.skills?.join(', ') ?? '',
    nonTechnicalSkills: sp?.nonTechnicalSkills?.join(', ') ?? '',
    languages: sp?.languages?.join(', ') ?? '',
    qualifications: sp?.qualifications ?? '',
    institutionName: sp?.institutionName ?? '',
    graduationYear: sp?.graduationYear ?? '',
    experience: sp?.experience ?? '',
    preferredJobCategory: sp?.preferredJobCategory ?? '',
    preferredEmploymentType: sp?.preferredEmploymentType ?? 'Full-time',
    expectedSalaryINR: sp?.expectedSalaryINR ? String(sp.expectedSalaryINR) : '',
    certifications: sp?.certifications ?? '',
    resumeSummary: sp?.resumeSummary ?? '',
    resumeFileName: sp?.resumeFileName ?? '',
    certificateItems: (sp?.certificateItems ?? []) as CertificateItem[],
  };
}

export function JobSeekerDashboard({
  user,
  jobs,
  applications,
  seekerProfile,
  connections,
  messages,
  requestedTab,
  onRefresh,
}: JobSeekerDashboardProps) {
  const [subTab, setSubTab] = useState<SeekerSubTab>('recommended');
  const [searchTitle, setSearchTitle] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');

  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [applicantPhone, setApplicantPhone] = useState(seekerProfile?.mobile || user.mobile || '');
  const [coverNote, setCoverNote] = useState('');
  const [resumeFileName, setResumeFileName] = useState(seekerProfile?.resumeFileName ?? '');
  const [submittingApp, setSubmittingApp] = useState(false);
  const [activeConnId, setActiveConnId] = useState(connections[0]?.id ?? '');
  const [chatInput, setChatInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(0);
  const [uploadingCert, setUploadingCert] = useState(false);
  const [certProgress, setCertProgress] = useState(0);
  const [deletingCertId, setDeletingCertId] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; fileName: string; title: string } | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const certInputRef = useRef<HTMLInputElement>(null);
  const certSectionRef = useRef<HTMLDivElement>(null);

  const [profileForm, setProfileForm] = useState(() => buildInitialForm(user, seekerProfile));

  // Hydrate form whenever saved seekerProfile updates from Firestore
  useEffect(() => {
    setProfileForm(buildInitialForm(user, seekerProfile));
    if (seekerProfile?.mobile) setApplicantPhone(seekerProfile.mobile);
    if (seekerProfile?.resumeFileName) setResumeFileName(seekerProfile.resumeFileName);
  }, [seekerProfile, user.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!requestedTab) return;
    const valid: SeekerSubTab[] = ['recommended', 'search', 'applications', 'messages', 'my_profile', 'profile'];
    if ((valid as string[]).includes(requestedTab.tab)) {
      setSubTab(requestedTab.tab as SeekerSubTab);
    } else if (requestedTab.tab === 'network') {
      setSubTab('messages');
    }
  }, [requestedTab]);

  useEffect(() => {
    if (!activeConnId && connections.length > 0) {
      setActiveConnId(connections[0].id);
    }
  }, [activeConnId, connections]);

  const savedProfileView = useMemo(() => {
    return buildInitialForm(user, seekerProfile);
  }, [user, seekerProfile]);

  const completion = useMemo(() => {
    return computeProfileCompletion({
      fullName: profileForm.fullName,
      email: profileForm.email,
      mobile: profileForm.mobile,
      headline: profileForm.headline,
      photoUrl: profileForm.photoUrl,
      currentCity: profileForm.currentCity,
      preferredCity: profileForm.preferredCity,
      state: profileForm.state,
      qualifications: profileForm.qualifications,
      institutionName: profileForm.institutionName,
      graduationYear: profileForm.graduationYear,
      skills: splitCsv(profileForm.skills),
      nonTechnicalSkills: splitCsv(profileForm.nonTechnicalSkills),
      languages: splitCsv(profileForm.languages),
      experience: profileForm.experience,
      resumeSummary: profileForm.resumeSummary,
      certifications: profileForm.certifications,
      certificateItems: profileForm.certificateItems,
    });
  }, [profileForm]);

  const savedCompletion = useMemo(() => {
    return computeProfileCompletion({
      fullName: savedProfileView.fullName,
      email: savedProfileView.email,
      mobile: savedProfileView.mobile,
      headline: savedProfileView.headline,
      photoUrl: savedProfileView.photoUrl,
      currentCity: savedProfileView.currentCity,
      preferredCity: savedProfileView.preferredCity,
      state: savedProfileView.state,
      qualifications: savedProfileView.qualifications,
      institutionName: savedProfileView.institutionName,
      graduationYear: savedProfileView.graduationYear,
      skills: splitCsv(savedProfileView.skills),
      nonTechnicalSkills: splitCsv(savedProfileView.nonTechnicalSkills),
      languages: splitCsv(savedProfileView.languages),
      experience: savedProfileView.experience,
      resumeSummary: savedProfileView.resumeSummary,
      certifications: savedProfileView.certifications,
      certificateItems: savedProfileView.certificateItems,
    });
  }, [savedProfileView]);

  const activeJobs = useMemo(() => jobs.filter((j) => j.isActive && !j.isDeleted && !isJobExpired(j)), [jobs]);

  const combinedSeekerSkills = useMemo(() => {
    const raw = [...profileForm.skills.split(','), ...profileForm.nonTechnicalSkills.split(',')];
    return Array.from(new Set(raw.map((s) => s.trim().toLowerCase()).filter(Boolean)));
  }, [profileForm.skills, profileForm.nonTechnicalSkills]);

  const filteredJobs = useMemo(() => {
    const tq = searchTitle.trim().toLowerCase();
    const lq = locationFilter.trim().toLowerCase();
    const stq = stateFilter.trim().toLowerCase();
    const sq = skillFilter.trim().toLowerCase();

    return activeJobs.filter((j) => {
      const parsed = parseJobLocation(j);
      const mTitle =
        !tq ||
        j.title.toLowerCase().includes(tq) ||
        j.businessName.toLowerCase().includes(tq) ||
        (j.category || '').toLowerCase().includes(tq);
      const mLoc = !lq || j.location.toLowerCase().includes(lq) || parsed.city.toLowerCase().includes(lq);
      const mState = !stq || parsed.state.toLowerCase().includes(stq) || j.location.toLowerCase().includes(stq);
      const mSkill = !sq || j.skills.some((s) => s.toLowerCase().includes(sq));
      const mType = typeFilter === 'All' || j.employmentType === typeFilter;
      return mTitle && mLoc && mState && mSkill && mType;
    });
  }, [activeJobs, searchTitle, locationFilter, stateFilter, skillFilter, typeFilter]);

  const recommendations = useMemo(() => {
    const prefCity = profileForm.preferredCity.trim().toLowerCase();
    const currCity = profileForm.currentCity.trim().toLowerCase();
    const prefState = profileForm.state.trim().toLowerCase();
    const qualText = profileForm.qualifications.trim().toLowerCase();
    const seekerExpYears = extractYears(profileForm.experience);
    const prefCat = profileForm.preferredJobCategory.trim().toLowerCase();

    return activeJobs
      .map((job) => {
        const parsed = parseJobLocation(job);
        const jobCity = parsed.city.toLowerCase();
        const jobState = parsed.state.toLowerCase();
        const reqSkills = job.skills.map((s) => s.trim()).filter(Boolean);

        const matchedSkills = reqSkills.filter((rs) =>
          combinedSeekerSkills.some((ss) => rs.toLowerCase().includes(ss) || ss.includes(rs.toLowerCase())),
        );
        const missingSkills = reqSkills.filter((rs) => !matchedSkills.includes(rs));
        const skillPct = reqSkills.length > 0 ? Math.round((matchedSkills.length / reqSkills.length) * 100) : 50;
        const skillPoints = (skillPct / 100) * 45;

        let cityPoints = 0;
        let cityMatchLabel = 'Different city';
        if (prefCity && jobCity && (jobCity.includes(prefCity) || prefCity.includes(jobCity))) {
          cityPoints = 25;
          cityMatchLabel = 'Matches Preferred City';
        } else if (currCity && jobCity && (jobCity.includes(currCity) || currCity.includes(jobCity))) {
          cityPoints = 20;
          cityMatchLabel = 'Matches Current City';
        } else if (prefState && jobState && (jobState.includes(prefState) || prefState.includes(jobState))) {
          cityPoints = 12;
          cityMatchLabel = 'Same State';
        } else if (!prefCity && !currCity) {
          cityPoints = 10;
          cityMatchLabel = 'City preference not set';
        }

        const jobQual = (job.qualifications || '').toLowerCase();
        const qualMatch =
          !jobQual ||
          (qualText &&
            jobQual
              .split(/[\s,/]+/)
              .filter((w) => w.length >= 2)
              .some((w) => qualText.includes(w)));
        const qualPoints = qualMatch ? 10 : 3;

        const jobExpYears = extractYears(job.experience || '');
        const expMatch = jobExpYears === 0 || seekerExpYears >= jobExpYears;
        const expPoints = expMatch ? 10 : seekerExpYears > 0 ? 5 : 2;

        const typeMatch = !profileForm.preferredEmploymentType || job.employmentType === profileForm.preferredEmploymentType;
        const catMatch =
          !prefCat ||
          (job.category || '').toLowerCase().includes(prefCat) ||
          job.title.toLowerCase().includes(prefCat);
        const prefPoints = (typeMatch ? 6 : 0) + (catMatch ? 4 : 0);

        const score = Math.min(100, Math.round(skillPoints + cityPoints + qualPoints + expPoints + prefPoints));

        return {
          job,
          parsedLocation: parsed,
          matchedSkills,
          missingSkills,
          skillPct,
          cityMatchLabel,
          isCityStrong: cityPoints >= 20,
          qualMatch: Boolean(qualMatch),
          expMatch,
          typeMatch,
          score,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [
    activeJobs,
    combinedSeekerSkills,
    profileForm.preferredCity,
    profileForm.currentCity,
    profileForm.state,
    profileForm.qualifications,
    profileForm.experience,
    profileForm.preferredEmploymentType,
    profileForm.preferredJobCategory,
  ]);

  const persistProfileObject = async (override?: Partial<typeof profileForm>) => {
    const f = { ...profileForm, ...override };
    const salaryVal = f.expectedSalaryINR.trim() ? Number(f.expectedSalaryINR) : undefined;
    await saveJobSeekerProfile({
      uid: user.uid,
      fullName: f.fullName.trim() || user.fullName,
      email: f.email.trim() || user.email,
      mobile: f.mobile.trim(),
      dateOfBirth: f.dateOfBirth.trim(),
      headline: f.headline.trim(),
      photoUrl: f.photoUrl.trim(),
      currentCity: f.currentCity.trim(),
      preferredCity: f.preferredCity.trim(),
      state: f.state.trim(),
      preferredLocation: [f.preferredCity.trim() || f.currentCity.trim(), f.state.trim()].filter(Boolean).join(', '),
      qualifications: f.qualifications.trim(),
      institutionName: f.institutionName.trim(),
      graduationYear: f.graduationYear.trim(),
      skills: splitCsv(f.skills, 25),
      nonTechnicalSkills: splitCsv(f.nonTechnicalSkills, 25),
      languages: splitCsv(f.languages, 15),
      experience: f.experience.trim(),
      certifications: f.certifications.trim(),
      certificateItems: f.certificateItems.slice(0, 12),
      resumeSummary: f.resumeSummary.trim(),
      resumeFileName: f.resumeFileName.trim(),
      preferredJobCategory: f.preferredJobCategory.trim(),
      preferredEmploymentType: f.preferredEmploymentType,
      expectedSalaryINR: salaryVal !== undefined && !Number.isNaN(salaryVal) && salaryVal >= 0 ? salaryVal : undefined,
    });
  };

  const handleSaveSeekerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      await persistProfileObject();
      await onRefresh();
      setSubTab('my_profile');
      setFeedback({
        type: 'ok',
        text: 'Professional profile saved permanently! Here is your updated My Professional Profile page.',
      });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save career profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    setPhotoProgress(10);
    setFeedback(null);
    try {
      const oldUrl = profileForm.photoUrl;
      const uploaded = await uploadProfilePhotoFile(file, setPhotoProgress);
      const nextUrl = uploaded.imageUrl;
      setProfileForm((prev) => ({ ...prev, photoUrl: nextUrl }));
      await persistProfileObject({ photoUrl: nextUrl });
      if (oldUrl && oldUrl !== nextUrl) {
        await deleteMediaAssetByUrl(oldUrl);
      }
      await onRefresh();
      setFeedback({ type: 'ok', text: 'Profile photo uploaded and saved permanently.' });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not upload profile photo.' });
    } finally {
      setUploadingPhoto(false);
      setPhotoProgress(0);
    }
  };

  const handleDeletePhoto = async () => {
    if (!profileForm.photoUrl) return;
    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const oldUrl = profileForm.photoUrl;
      setProfileForm((prev) => ({ ...prev, photoUrl: '' }));
      await persistProfileObject({ photoUrl: '' });
      await deleteMediaAssetByUrl(oldUrl);
      await onRefresh();
      setFeedback({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not remove profile photo.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCertificateUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const remainingSlots = Math.max(0, 12 - profileForm.certificateItems.length);
    if (remainingSlots === 0) {
      setFeedback({ type: 'err', text: 'Maximum 12 certificates allowed. Delete an older one first.' });
      return;
    }
    const batch = files.slice(0, remainingSlots);
    for (const f of batch) {
      const vErr = validateCertificateFile(f);
      if (vErr) {
        setFeedback({ type: 'err', text: vErr });
        return;
      }
    }

    setUploadingCert(true);
    setCertProgress(5);
    setFeedback(null);
    try {
      const uploadedItems: CertificateItem[] = [];
      for (let i = 0; i < batch.length; i++) {
        const res = await uploadCertificateFile(batch[i], (pct) => {
          const overall = Math.round(((i + pct / 100) / batch.length) * 100);
          setCertProgress(Math.max(5, overall));
        });
        uploadedItems.push(res);
      }
      const nextCerts = [...profileForm.certificateItems, ...uploadedItems];
      setProfileForm((prev) => ({ ...prev, certificateItems: nextCerts }));
      await persistProfileObject({ certificateItems: nextCerts });
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: `${uploadedItems.length} certificate${uploadedItems.length === 1 ? '' : 's'} uploaded and saved permanently.`,
      });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Certificate upload failed.' });
    } finally {
      setUploadingCert(false);
      setCertProgress(0);
    }
  };

  const handleDeleteCertificate = async (cert: CertificateItem) => {
    setDeletingCertId(cert.id);
    setFeedback(null);
    try {
      const nextCerts = profileForm.certificateItems.filter((c) => c.id !== cert.id);
      setProfileForm((prev) => ({ ...prev, certificateItems: nextCerts }));
      await persistProfileObject({ certificateItems: nextCerts });
      await deleteCertificateFile(cert);
      await onRefresh();
      setFeedback({ type: 'ok', text: `Deleted certificate "${cert.fileName}".` });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete certificate.' });
    } finally {
      setDeletingCertId(null);
    }
  };

  const handlePreviewCertificate = (cert: CertificateItem) => {
    if (cert.fileType === 'pdf') {
      setPdfPreview({
        url: cert.url,
        fileName: cert.fileName,
        title: cert.fileName,
      });
    } else {
      setLightboxImg({
        src: cert.url,
        alt: `${cert.fileName} (Uploaded ${formatTimestampDate(cert.uploadedAt)})`,
      });
    }
  };

  const handleDownloadCertificate = async (cert: CertificateItem) => {
    const ok = await downloadStoredAsset({
      url: cert.url,
      fileName: cert.fileName,
      mimeType: cert.mimeType,
    });
    if (!ok) {
      setFeedback({ type: 'err', text: `Could not download "${cert.fileName}". Please retry.` });
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    if (applications.some((a) => a.jobId === selectedJob.id)) {
      setFeedback({ type: 'err', text: 'You have already applied to this vacancy.' });
      return;
    }
    setSubmittingApp(true);
    try {
      const salaryVal = savedProfileView.expectedSalaryINR.trim()
        ? Number(savedProfileView.expectedSalaryINR)
        : undefined;
      await submitJobApplication({
        jobId: selectedJob.id,
        jobTitle: selectedJob.title,
        businessId: selectedJob.businessId,
        businessName: selectedJob.businessName,
        businessOwnerId: selectedJob.ownerId,
        applicantId: user.uid,
        applicantName: savedProfileView.fullName || user.fullName,
        applicantEmail: savedProfileView.email || user.email,
        applicantPhone: applicantPhone.trim() || savedProfileView.mobile || user.mobile || '',
        skills: [
          ...splitCsv(savedProfileView.skills, 20),
          ...splitCsv(savedProfileView.nonTechnicalSkills, 15),
        ].slice(0, 25),
        experience: savedProfileView.experience,
        qualifications: savedProfileView.qualifications,
        resumeText: savedProfileView.resumeSummary,
        resumeFileName: resumeFileName || savedProfileView.resumeFileName || 'resume.pdf',
        coverNote: coverNote.trim(),
        // Authorized professional profile snapshot attached for the hiring Business Owner
        applicantPhotoUrl: savedProfileView.photoUrl || undefined,
        applicantHeadline: savedProfileView.headline || undefined,
        applicantCity: savedProfileView.currentCity || undefined,
        applicantState: savedProfileView.state || undefined,
        applicantPreferredLocation:
          [savedProfileView.preferredCity || savedProfileView.currentCity, savedProfileView.state]
            .filter(Boolean)
            .join(', ') || undefined,
        applicantInstitution: savedProfileView.institutionName || undefined,
        applicantGraduationYear: savedProfileView.graduationYear || undefined,
        applicantLanguages: splitCsv(savedProfileView.languages, 15),
        applicantEmploymentPreference: savedProfileView.preferredEmploymentType || undefined,
        applicantExpectedSalaryINR:
          salaryVal !== undefined && !Number.isNaN(salaryVal) && salaryVal >= 0 ? salaryVal : undefined,
        applicantCertifications: savedProfileView.certifications || undefined,
        applicantCertificateItems:
          savedProfileView.certificateItems.length > 0 ? savedProfileView.certificateItems : undefined,
      });
      const appliedTitle = selectedJob.title;
      setCoverNote('');
      setSelectedJob(null);
      setSubTab('applications');
      setFeedback({
        type: 'ok',
        text: `Application submitted for ${appliedTitle} with your professional profile & certificates attached!`,
      });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to submit application.' });
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleSendSeekerMessage = async (e: React.FormEvent) => {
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
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not send message.' });
    }
  };

  const activeMessages = useMemo(
    () => messages.filter((m) => m.connectionId === activeConnId),
    [messages, activeConnId],
  );

  const jumpToCertificates = () => {
    setSubTab('profile');
    window.setTimeout(() => {
      certSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  };

  const techSkillList = splitCsv(savedProfileView.skills, 25);
  const nonTechSkillList = splitCsv(savedProfileView.nonTechnicalSkills, 25);
  const languageList = splitCsv(savedProfileView.languages, 15);

  return (
    <div className="space-y-6">
      {/* Hidden Shared Upload Inputs */}
      <input
        ref={photoInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handlePhotoUpload(f);
        }}
      />
      <input
        ref={certInputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          void handleCertificateUpload(files).finally(() => {
            e.target.value = '';
          });
        }}
      />

      {/* Sub-tab Navigation with smooth sliding pill */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap p-1 bg-slate-200/70 rounded-xl gap-1">
          {(
            [
              { id: 'recommended', label: `Recommended Jobs (${recommendations.length})` },
              { id: 'search', label: `Browse Jobs (${filteredJobs.length})` },
              { id: 'applications', label: `Application History (${applications.length})` },
              { id: 'messages', label: `Messages (${connections.length})` },
              { id: 'my_profile', label: 'My Professional Profile' },
              { id: 'profile', label: 'Edit Profile' },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active ? 'text-[#0F172A]' : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="seekerActiveTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {(profileForm.preferredCity || profileForm.currentCity) && (
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>
              Matching city: <strong>{profileForm.preferredCity || profileForm.currentCity}</strong>
              {profileForm.state ? `, ${profileForm.state}` : ''}
            </span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <motion.div
        key={subTab}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        {/* RECOMMENDED JOBS FOR YOU */}
        {subTab === 'recommended' && (
          <div className="space-y-5">
            {/* My Professional Profile Summary Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start gap-4 min-w-0">
                {savedProfileView.photoUrl ? (
                  <SafeImage
                    src={savedProfileView.photoUrl}
                    alt={savedProfileView.fullName}
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 text-[#4F46E5] flex items-center justify-center shrink-0">
                    <User className="w-7 h-7" />
                  </div>
                )}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display font-bold text-base text-[#0F172A]">My Professional Profile</h3>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-[#4F46E5] border border-indigo-200 tabular-nums">
                      {savedCompletion.percent}% Complete
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    <strong>{savedProfileView.fullName}</strong>
                    {savedProfileView.headline ? ` · ${savedProfileView.headline}` : ' · Add a headline to stand out'}
                  </p>
                  <div className="w-full max-w-sm h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#4F46E5] rounded-full transition-all duration-300"
                      style={{ width: `${savedCompletion.percent}%` }}
                    />
                  </div>
                  {savedCompletion.missingSuggestions.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Next step: {savedCompletion.missingSuggestions.slice(0, 2).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSubTab('my_profile')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View Profile
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('profile')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-[#0F172A] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#4F46E5]" />
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={jumpToCertificates}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-50 border border-indigo-200 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer"
                >
                  <Award className="w-3.5 h-3.5" />
                  My Certificates ({savedProfileView.certificateItems.length})
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs text-[#1E1B4B] flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-[#4F46E5]" />
              <div className="space-y-0.5">
                <p>
                  <strong>Recommended Jobs For You</strong> ranks active openings using your saved Technical &amp;
                  Non-Technical Skills (45%), City/State match (25%), Qualification (10%), Experience (10%), and
                  Employment/Category preferences (10%).
                </p>
                {combinedSeekerSkills.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setSubTab('profile')}
                    className="text-[#4F46E5] font-semibold underline cursor-pointer"
                  >
                    Complete your Career Profile &amp; Skills to personalize recommendations →
                  </button>
                )}
              </div>
            </div>

            {recommendations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <Briefcase className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-[#0F172A]">No active job openings posted yet.</p>
                <p className="text-xs text-slate-500 mt-1">
                  New roles published by registered businesses appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-5">
                {recommendations.map(
                  ({
                    job,
                    parsedLocation,
                    matchedSkills,
                    missingSkills,
                    skillPct,
                    cityMatchLabel,
                    isCityStrong,
                    qualMatch,
                    expMatch,
                    typeMatch,
                    score,
                  }) => {
                    const applied = applications.some((a) => a.jobId === job.id);
                    return (
                      <div
                        key={job.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-indigo-200 transition-colors"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs text-slate-500">
                                {job.businessName} · {job.employmentType} ·{' '}
                                {parsedLocation.city
                                  ? `${parsedLocation.city}${parsedLocation.state ? `, ${parsedLocation.state}` : ''}`
                                  : job.location}
                              </p>
                              <h3 className="font-display font-bold text-lg text-[#0F172A] mt-0.5">{job.title}</h3>
                              {job.salaryRange && (
                                <p className="font-mono text-xs font-semibold text-[#4F46E5] mt-0.5">
                                  {job.salaryRange}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <span className="inline-block font-mono text-sm font-bold text-[#5B21B6] bg-purple-50 border border-purple-200 rounded-lg px-2.5 py-1 tabular-nums">
                                {score}% Fit
                              </span>
                              <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">Skills {skillPct}%</p>
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1.5">
                            <p className={isCityStrong ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                              <strong>City Match:</strong> {cityMatchLabel}
                            </p>
                            <p className="text-emerald-800">
                              <strong>Matching Skills:</strong>{' '}
                              {matchedSkills.length > 0 ? matchedSkills.join(', ') : 'None matched yet'}
                            </p>
                            <p className="text-amber-800">
                              <strong>Missing Skills:</strong>{' '}
                              {missingSkills.length > 0 ? missingSkills.join(', ') : 'All listed skills covered'}
                            </p>
                            <p className="text-slate-600">
                              <strong>Criteria:</strong>{' '}
                              {qualMatch ? 'Qualification aligned' : 'Check qualification'} ·{' '}
                              {expMatch ? 'Experience aligned' : 'Higher experience requested'} ·{' '}
                              {typeMatch ? 'Preferred type' : job.employmentType}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                          <span className="text-xs text-slate-500">
                            {job.deadline ? `Apply by ${job.deadline}` : 'Open vacancy'}
                          </span>
                          {applied ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Applied
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedJob(job)}
                              className="px-4 py-2 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                            >
                              View &amp; Apply
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </div>
        )}

        {/* BROWSE ALL JOBS */}
        {subTab === 'search' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchTitle}
                    onChange={(e) => setSearchTitle(e.target.value)}
                    placeholder="Title, business, category"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  placeholder="City / Location"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  placeholder="State (e.g. KA, MH)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  placeholder="Skill (e.g. Sales, Excel)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Types</option>
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Contract">Contract</option>
                  <option value="Internship">Internship</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {profileForm.currentCity && (
                  <button
                    type="button"
                    onClick={() => setLocationFilter(profileForm.currentCity)}
                    className="px-2.5 py-1 rounded-md border border-slate-300 hover:bg-slate-50 cursor-pointer"
                  >
                    Filter: Current City ({profileForm.currentCity})
                  </button>
                )}
                {profileForm.preferredCity && (
                  <button
                    type="button"
                    onClick={() => setLocationFilter(profileForm.preferredCity)}
                    className="px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-[#4F46E5] font-medium hover:bg-indigo-100 cursor-pointer"
                  >
                    Filter: Preferred City ({profileForm.preferredCity})
                  </button>
                )}
                {(locationFilter || stateFilter || skillFilter || searchTitle || typeFilter !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTitle('');
                      setLocationFilter('');
                      setStateFilter('');
                      setSkillFilter('');
                      setTypeFilter('All');
                    }}
                    className="text-slate-500 hover:text-[#0F172A] underline cursor-pointer ml-1"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No active job vacancies match your current city, state, or skill filters.
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-5">
                {filteredJobs.map((job) => {
                  const parsed = parseJobLocation(job);
                  const applied = applications.some((a) => a.jobId === job.id);
                  return (
                    <div
                      key={job.id}
                      className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
                    >
                      <div>
                        <p className="text-xs text-slate-500">
                          {job.businessName} · {job.employmentType} ·{' '}
                          {parsed.city
                            ? `${parsed.city}${parsed.state ? `, ${parsed.state}` : ''}`
                            : job.location}
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#0F172A] mt-1">{job.title}</h3>
                        {job.salaryRange && (
                          <p className="font-mono text-xs font-semibold text-[#4F46E5] mt-1">{job.salaryRange}</p>
                        )}
                        <p className="text-sm text-slate-600 mt-2 line-clamp-3">{job.description}</p>
                        <p className="text-xs text-slate-500 mt-3">Required skills: {job.skills.join(' · ')}</p>
                      </div>
                      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-xs text-slate-500">
                          {job.deadline ? `Apply by ${job.deadline}` : 'Open vacancy'}
                        </span>
                        {applied ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Applied
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedJob(job)}
                            className="px-4 py-2 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                          >
                            View &amp; Apply
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* APPLICATION HISTORY */}
        {subTab === 'applications' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-base text-[#0F172A]">Application History</h3>
                  <p className="text-xs text-slate-500">Live updates from Business Owners appear here automatically.</p>
                </div>
                <span className="text-xs font-mono font-semibold text-slate-600">{applications.length} total</span>
              </div>
              {applications.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  You haven&apos;t submitted any job applications yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {applications.map((app) => {
                    const matchedConn = connections.find((c) => c.participantIds.includes(app.businessOwnerId));
                    const statusTone =
                      app.status === 'Selected' || app.status === 'Accepted'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : app.status === 'Rejected'
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : app.status === 'Interview Scheduled'
                            ? 'bg-indigo-50 border-indigo-200 text-[#4F46E5]'
                            : app.status === 'Shortlisted'
                              ? 'bg-purple-50 border-purple-200 text-[#5B21B6]'
                              : 'bg-amber-50 border-amber-200 text-amber-700';

                    const matchedJob = jobs.find((j) => j.id === app.jobId);
                    return (
                      <div key={app.id} className="p-5 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h4 className="font-display font-bold text-base text-[#0F172A]">{app.jobTitle}</h4>
                            <p className="text-xs text-slate-500">
                              {app.businessName || matchedJob?.businessName || 'Business'} · Submitted{' '}
                              {formatTimestampDate(app.createdAt)} · Resume: {app.resumeFileName || 'Profile Resume'}
                            </p>
                          </div>
                          <span className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${statusTone}`}>
                            {app.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          {(['Submitted', 'Under Review', 'Shortlisted', 'Interview Scheduled', 'Selected'] as const).map(
                            (step, idx) => {
                              const order = [
                                'Submitted',
                                'Under Review',
                                'Shortlisted',
                                'Interview Scheduled',
                                'Selected',
                                'Accepted',
                              ];
                              const curIdx = app.status === 'Rejected' ? -1 : order.indexOf(app.status);
                              const reached = curIdx >= idx;
                              return (
                                <React.Fragment key={step}>
                                  <span className={reached ? 'text-[#4F46E5] font-semibold' : ''}>{step}</span>
                                  {idx < 4 && <span>→</span>}
                                </React.Fragment>
                              );
                            },
                          )}
                          {app.status === 'Rejected' && (
                            <span className="text-rose-600 font-semibold ml-1">(Rejected)</span>
                          )}
                        </div>

                        {(app.interviewDate || app.interviewNote) && (
                          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-[#1E1B4B] flex items-start gap-2">
                            <Calendar className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                            <div>
                              <p className="font-semibold">
                                Interview Update{app.interviewDate ? `: ${app.interviewDate}` : ''}
                              </p>
                              {app.interviewNote && <p className="mt-0.5">{app.interviewNote}</p>}
                            </div>
                          </div>
                        )}

                        {app.ownerResponse && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                            <span className="font-semibold text-[#0F172A]">Business Owner Response: </span>
                            {app.ownerResponse}
                          </div>
                        )}

                        {matchedConn && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveConnId(matchedConn.id);
                              setSubTab('messages');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Open Messages
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* DIRECT MESSAGES WITH EMPLOYERS */}
        {subTab === 'messages' && (
          <div className="bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[440px]">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#4F46E5]" />
                <h3 className="font-display font-bold text-sm text-[#0F172A]">Employer Messages</h3>
              </div>
              {connections.length > 0 && (
                <select
                  value={activeConnId || connections[0].id}
                  onChange={(e) => setActiveConnId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.userA === user.uid ? c.userBName : c.userAName}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[340px]">
              {connections.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  Messages from business owners who invite you for an interview or respond to your application will
                  appear here.
                </p>
              ) : activeMessages.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">No messages yet. Say hello!</p>
              ) : (
                activeMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[80%] p-3 rounded-xl text-sm ${
                      m.senderId === user.uid ? 'ml-auto bg-[#0F172A] text-white' : 'bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <p className="text-[11px] opacity-75 mb-0.5">{m.senderName}</p>
                    <p>{m.text}</p>
                  </div>
                ))
              )}
            </div>
            {connections.length > 0 && (
              <form onSubmit={handleSendSeekerMessage} className="p-3 border-t border-slate-200 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a reply..."
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#4F46E5] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            )}
          </div>
        )}

        {/* GENERATED MY PROFESSIONAL PROFILE PAGE */}
        {subTab === 'my_profile' && (
          <div className="space-y-5 max-w-4xl">
            {/* Completion Banner */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base text-[#0F172A]">Profile Completion</h3>
                  <p className="text-xs text-slate-500">
                    {savedCompletion.completedCount} of {savedCompletion.totalCount} key sections complete
                  </p>
                </div>
                <span className="font-mono text-lg font-bold text-[#4F46E5] tabular-nums">
                  {savedCompletion.percent}%
                </span>
              </div>
              <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#4F46E5] rounded-full transition-all duration-300"
                  style={{ width: `${savedCompletion.percent}%` }}
                />
              </div>
              {savedCompletion.missingSuggestions.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {savedCompletion.missingSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => (s.toLowerCase().includes('certificate') ? jumpToCertificates() : setSubTab('profile'))}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 cursor-pointer"
                    >
                      + {s}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Your professional profile is complete and ready for employers!
                </p>
              )}
            </div>

            {/* Profile Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pb-6 border-b border-slate-200">
                <div className="flex flex-col sm:flex-row items-start gap-5">
                  <div className="relative shrink-0">
                    {savedProfileView.photoUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImg({
                            src: savedProfileView.photoUrl,
                            alt: `${savedProfileView.fullName}${savedProfileView.headline ? ` — ${savedProfileView.headline}` : ''}`,
                          })
                        }
                        className="rounded-2xl overflow-hidden border border-slate-200 cursor-pointer block focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                      >
                        <SafeImage
                          src={savedProfileView.photoUrl}
                          alt={savedProfileView.fullName}
                          className="w-24 h-24 object-cover block"
                        />
                      </button>
                    ) : (
                      <div className="w-24 h-24 rounded-2xl bg-indigo-50 border border-indigo-200 text-[#4F46E5] flex items-center justify-center">
                        <User className="w-10 h-10" />
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="absolute -bottom-2 -right-2 p-2 rounded-xl bg-[#0F172A] text-white hover:bg-[#1E1B4B] shadow-md cursor-pointer disabled:opacity-60"
                      title="Change Profile Photo"
                    >
                      {uploadingPhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-display font-bold text-2xl text-[#0F172A]">
                      {savedProfileView.fullName}
                    </h2>
                    <p className="text-sm font-semibold text-[#4F46E5]">
                      {savedProfileView.headline || 'Add a professional headline in Edit Profile'}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 pt-1">
                      {(savedProfileView.currentCity || savedProfileView.state) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" />
                          {[savedProfileView.currentCity, savedProfileView.state].filter(Boolean).join(', ')}
                        </span>
                      )}
                      {savedProfileView.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-[#4F46E5]" />
                          {savedProfileView.email}
                        </span>
                      )}
                      {savedProfileView.mobile && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-[#4F46E5]" />
                          {savedProfileView.mobile}
                        </span>
                      )}
                      {savedProfileView.dateOfBirth && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#4F46E5]" />
                          DOB: {savedProfileView.dateOfBirth}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSubTab('profile')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 text-[#0F172A] rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#4F46E5]" />
                    Change Photo
                  </button>
                </div>
              </div>

              {/* About Me */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">About Me</h4>
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                  {savedProfileView.resumeSummary ||
                    'Share a concise career objective or summary to help employers understand your strengths.'}
                </p>
              </div>

              {/* Education & Experience */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-[#4F46E5]" />
                    Education
                  </h4>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {savedProfileView.qualifications || 'Not added yet'}
                  </p>
                  {(savedProfileView.institutionName || savedProfileView.graduationYear) && (
                    <p className="text-xs text-slate-600">
                      {[savedProfileView.institutionName, savedProfileView.graduationYear]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4 text-[#4F46E5]" />
                    Work Experience
                  </h4>
                  <p className="text-sm text-slate-700 whitespace-pre-line">
                    {savedProfileView.experience || 'Entry level / fresher — update in Edit Profile'}
                  </p>
                </div>
              </div>

              {/* Skills */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Skills</h4>
                {techSkillList.length === 0 && nonTechSkillList.length === 0 ? (
                  <p className="text-xs text-slate-500">No skills added yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {techSkillList.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Technical Skills</p>
                        <div className="flex flex-wrap gap-1.5">
                          {techSkillList.map((s) => (
                            <span
                              key={`tech-${s}`}
                              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-50 text-[#4F46E5] border border-indigo-200"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {nonTechSkillList.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Non-Technical Skills</p>
                        <div className="flex flex-wrap gap-1.5">
                          {nonTechSkillList.map((s) => (
                            <span
                              key={`nontech-${s}`}
                              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Languages & Job Preferences */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <Languages className="w-4 h-4 text-[#4F46E5]" />
                    Languages
                  </h4>
                  {languageList.length === 0 ? (
                    <p className="text-xs text-slate-500">No languages listed yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {languageList.map((lang) => (
                        <span
                          key={lang}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white border border-slate-200 text-[#0F172A]"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Job Preferences</h4>
                  <p>
                    <strong>Preferred City:</strong>{' '}
                    {savedProfileView.preferredCity || savedProfileView.currentCity || 'Any'}
                  </p>
                  <p>
                    <strong>Desired Category:</strong> {savedProfileView.preferredJobCategory || 'Open'}
                  </p>
                  <p>
                    <strong>Employment Type:</strong> {savedProfileView.preferredEmploymentType || 'Full-time'}
                  </p>
                  <p>
                    <strong>Expected Salary:</strong>{' '}
                    {savedProfileView.expectedSalaryINR && Number(savedProfileView.expectedSalaryINR) > 0
                      ? `${formatINR(Number(savedProfileView.expectedSalaryINR))}/mo`
                      : 'Flexible (INR)'}
                  </p>
                </div>
              </div>

              {/* Certifications Section */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-[#4F46E5]" />
                      Certifications ({savedProfileView.certificateItems.length})
                    </h4>
                    {savedProfileView.certifications && (
                      <p className="text-xs text-slate-600 mt-1">{savedProfileView.certifications}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={uploadingCert}
                    onClick={() => certInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-50 border border-indigo-200 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer disabled:opacity-60"
                  >
                    {uploadingCert ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Upload Certificates
                  </button>
                </div>

                {uploadingCert && (
                  <div className="h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#4F46E5] transition-all"
                      style={{ width: `${certProgress}%` }}
                    />
                  </div>
                )}

                {savedProfileView.certificateItems.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No certificate files uploaded yet. Upload PDF, PNG, JPG, or JPEG certificates to showcase your
                    credentials.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {savedProfileView.certificateItems.map((cert) => (
                      <div
                        key={cert.id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#4F46E5]">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] truncate">{cert.fileName}</p>
                            <p className="text-[11px] text-slate-500">
                              {cert.fileType.toUpperCase()} · {Math.max(1, Math.round(cert.sizeBytes / 1024))} KB ·{' '}
                              {formatTimestampDate(cert.uploadedAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePreviewCertificate(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-lg text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-[#4F46E5]" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadCertificate(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </button>
                          <button
                            type="button"
                            disabled={deletingCertId === cert.id}
                            onClick={() => void handleDeleteCertificate(cert)}
                            className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-60"
                            title="Delete certificate"
                          >
                            {deletingCertId === cert.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {savedProfileView.resumeFileName && (
                <p className="text-xs text-slate-600 flex items-center gap-1.5 pt-2 border-t border-slate-100">
                  <FileText className="w-3.5 h-3.5 text-[#4F46E5]" />
                  Resume Reference: <strong>{savedProfileView.resumeFileName}</strong>
                </p>
              )}
            </div>
          </div>
        )}

        {/* EXTENDED EDIT PROFILE FORM */}
        {subTab === 'profile' && (
          <form
            onSubmit={handleSaveSeekerProfile}
            className="bg-white border border-slate-200 rounded-2xl p-6 max-w-4xl space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="font-display font-bold text-lg text-[#0F172A]">Edit Professional Profile</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Save to automatically generate your updated My Professional Profile page and re-rank job matches.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1 tabular-nums">
                  {completion.percent}% Complete
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('my_profile')}
                  className="text-xs font-semibold text-slate-600 hover:text-[#0F172A] underline cursor-pointer"
                >
                  View Profile →
                </button>
              </div>
            </div>

            {/* Profile Photo Upload */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-4">
              {profileForm.photoUrl ? (
                <SafeImage
                  src={profileForm.photoUrl}
                  alt={profileForm.fullName || 'Profile Photo'}
                  className="w-20 h-20 rounded-2xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-indigo-50 border border-indigo-200 text-[#4F46E5] flex items-center justify-center shrink-0">
                  <User className="w-8 h-8" />
                </div>
              )}
              <div className="space-y-2 flex-1 min-w-[200px]">
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">Profile Photo</p>
                  <p className="text-[11px] text-slate-500">JPG, JPEG, PNG, or WEBP. Saved permanently in cloud storage.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F172A] text-white rounded-lg hover:bg-[#1E1B4B] cursor-pointer disabled:opacity-60"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    {profileForm.photoUrl ? 'Replace Photo' : 'Upload Profile Photo'}
                  </button>
                  {profileForm.photoUrl && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => void handleDeletePhoto()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 cursor-pointer disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
                {uploadingPhoto && (
                  <div className="h-1.5 bg-indigo-100 rounded-full overflow-hidden max-w-xs">
                    <div className="h-full bg-[#4F46E5] transition-all" style={{ width: `${photoProgress}%` }} />
                  </div>
                )}
              </div>
            </div>

            {/* Personal Details */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Personal Details</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="text"
                    value={profileForm.mobile}
                    onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={profileForm.dateOfBirth}
                    onChange={(e) => setProfileForm({ ...profileForm, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Current City</label>
                  <input
                    type="text"
                    value={profileForm.currentCity}
                    onChange={(e) => setProfileForm({ ...profileForm, currentCity: e.target.value })}
                    placeholder="e.g. Bengaluru"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    value={profileForm.state}
                    onChange={(e) => setProfileForm({ ...profileForm, state: e.target.value })}
                    placeholder="e.g. Karnataka"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Job Location</label>
                  <input
                    type="text"
                    value={profileForm.preferredCity}
                    onChange={(e) => setProfileForm({ ...profileForm, preferredCity: e.target.value })}
                    placeholder="e.g. Mysuru"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* Professional Details */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Professional Details</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Professional Headline</label>
                  <input
                    type="text"
                    value={profileForm.headline}
                    onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
                    placeholder="e.g. Retail Store Supervisor | Customer Service"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Desired Job Category</label>
                  <input
                    type="text"
                    value={profileForm.preferredJobCategory}
                    onChange={(e) => setProfileForm({ ...profileForm, preferredJobCategory: e.target.value })}
                    placeholder="e.g. Sales, Retail, Bakery, Software"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Career Objective / Summary</label>
                <textarea
                  rows={3}
                  value={profileForm.resumeSummary}
                  onChange={(e) => setProfileForm({ ...profileForm, resumeSummary: e.target.value })}
                  placeholder="Briefly describe your experience, career goals, and key achievements..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Educational Qualification</label>
                  <input
                    type="text"
                    value={profileForm.qualifications}
                    onChange={(e) => setProfileForm({ ...profileForm, qualifications: e.target.value })}
                    placeholder="e.g. B.Com, BBA, Diploma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">College / Institution Name</label>
                  <input
                    type="text"
                    value={profileForm.institutionName}
                    onChange={(e) => setProfileForm({ ...profileForm, institutionName: e.target.value })}
                    placeholder="e.g. Bangalore University"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Graduation Year</label>
                  <input
                    type="text"
                    value={profileForm.graduationYear}
                    onChange={(e) => setProfileForm({ ...profileForm, graduationYear: e.target.value })}
                    placeholder="e.g. 2024"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Work Experience</label>
                  <input
                    type="text"
                    value={profileForm.experience}
                    onChange={(e) => setProfileForm({ ...profileForm, experience: e.target.value })}
                    placeholder="e.g. 2 years in retail sales"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Employment Preference</label>
                  <select
                    value={profileForm.preferredEmploymentType}
                    onChange={(e) => setProfileForm({ ...profileForm, preferredEmploymentType: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Internship">Internship</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Salary (₹ INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={profileForm.expectedSalaryINR}
                    onChange={(e) => setProfileForm({ ...profileForm, expectedSalaryINR: e.target.value })}
                    placeholder="e.g. 25000"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Skills & Languages */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Skills &amp; Languages</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Technical Skills (comma separated)
                  </label>
                  <input
                    type="text"
                    value={profileForm.skills}
                    onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
                    placeholder="e.g. Inventory Control, Excel, POS Billing"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Non-Technical Skills (comma separated)
                  </label>
                  <input
                    type="text"
                    value={profileForm.nonTechnicalSkills}
                    onChange={(e) => setProfileForm({ ...profileForm, nonTechnicalSkills: e.target.value })}
                    placeholder="e.g. Communication, Customer Service, Teamwork"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Languages Known (comma separated)
                  </label>
                  <input
                    type="text"
                    value={profileForm.languages}
                    onChange={(e) => setProfileForm({ ...profileForm, languages: e.target.value })}
                    placeholder="e.g. English, Hindi, Kannada"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Relevant Certifications (summary)
                  </label>
                  <input
                    type="text"
                    value={profileForm.certifications}
                    onChange={(e) => setProfileForm({ ...profileForm, certifications: e.target.value })}
                    placeholder="e.g. Tally Prime, Google Digital Garage"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* Certificate Uploads */}
            <div ref={certSectionRef} className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#4F46E5]" />
                    Upload Certificates ({profileForm.certificateItems.length}/12)
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Multiple PDF (max 650 KB), PNG, JPG, or JPEG files supported. Stored permanently in cloud storage.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={uploadingCert}
                  onClick={() => certInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-indigo-200 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer disabled:opacity-60"
                >
                  {uploadingCert ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Upload Certificates
                </button>
              </div>

              {uploadingCert && (
                <div className="h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#4F46E5] transition-all" style={{ width: `${certProgress}%` }} />
                </div>
              )}

              {profileForm.certificateItems.length > 0 && (
                <div className="space-y-2">
                  {profileForm.certificateItems.map((cert) => (
                    <div
                      key={cert.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] truncate">{cert.fileName}</p>
                        <p className="text-[11px] text-slate-500">
                          {cert.fileType.toUpperCase()} · {Math.max(1, Math.round(cert.sizeBytes / 1024))} KB · Uploaded{' '}
                          {formatTimestampDate(cert.uploadedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePreviewCertificate(cert)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#4F46E5]" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadCertificate(cert)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F172A] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                        <button
                          type="button"
                          disabled={deletingCertId === cert.id}
                          onClick={() => void handleDeleteCertificate(cert)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-60"
                          title="Delete certificate"
                        >
                          {deletingCertId === cert.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Resume File Reference */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Resume Document (.pdf, .doc, .txt)
              </label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setProfileForm({ ...profileForm, resumeFileName: file.name });
                    setResumeFileName(file.name);
                  }
                }}
                className="text-xs text-slate-600"
              />
              {profileForm.resumeFileName && (
                <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  Selected: {profileForm.resumeFileName}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer inline-flex items-center gap-2"
              >
                {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" />
                Saving opens your updated My Professional Profile page.
              </span>
            </div>
          </form>
        )}
      </motion.div>

      {/* Job Details & Application Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-pop-in bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto relative">
            <button
              type="button"
              onClick={() => setSelectedJob(null)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <p className="text-xs text-slate-500">
              {selectedJob.businessName} · {selectedJob.employmentType} · {selectedJob.location}
            </p>
            <h3 className="font-display text-2xl font-bold text-[#0F172A] mt-1 mb-2">{selectedJob.title}</h3>
            <p className="text-sm text-slate-600 mb-4">{selectedJob.description}</p>
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-xs text-slate-700 space-y-1.5 mb-5">
              <p>
                <strong>Skills:</strong> {selectedJob.skills.join(', ') || 'General'}
              </p>
              <p>
                <strong>Qualifications:</strong> {selectedJob.qualifications || 'Relevant experience'}
              </p>
              <p>
                <strong>Experience:</strong> {selectedJob.experience || 'Open'}
              </p>
              <p>
                <strong>Compensation:</strong> {selectedJob.salaryRange || 'Competitive (INR)'}
              </p>
              {selectedJob.category && (
                <p>
                  <strong>Category:</strong> {selectedJob.category}
                </p>
              )}
            </div>
            <div className="mb-4 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-[#1E1B4B]">
              Your saved <strong>My Professional Profile</strong> ({savedCompletion.percent}% complete
              {savedProfileView.certificateItems.length > 0
                ? `, ${savedProfileView.certificateItems.length} certificate${savedProfileView.certificateItems.length === 1 ? '' : 's'}`
                : ''}
              ) will be attached so the Business Owner can review it cleanly.
            </div>
            <form onSubmit={handleApply} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={applicantPhone}
                  onChange={(e) => setApplicantPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cover Note</label>
                <textarea
                  rows={3}
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="Briefly explain why you are a great fit for this role..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingApp}
                className="w-full py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {submittingApp ? 'Submitting...' : 'Submit Application'}
              </button>
            </form>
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

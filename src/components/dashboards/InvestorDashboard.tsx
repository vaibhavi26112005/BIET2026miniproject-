import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  FileText,
  Handshake,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Search,
  Send,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  BusinessOpportunity,
  BusinessProfile,
  Connection,
  ConnectionRequest,
  InvestorProfile,
  Message,
  Product,
  SavedOpportunity,
  UserProfile,
} from '../../types/index.ts';
import {
  formatRequestStatusLabel,
  getConfidentialDetails,
  respondToConnectionRequest,
  saveInvestorProfile,
  sendConnectionRequest,
  sendDirectMessage,
  toggleSaveOpportunity,
} from '../../services/firestoreService.ts';
import { uploadProfilePhotoFile } from '../../lib/uploadClient.ts';
import { formatINR } from '../../lib/currency.ts';
import { SafeImage } from '../BrandLogo.tsx';
import { ImageLightbox, LandscapeImage16x9, type LightboxImageState } from '../ImageLightbox.tsx';
import { PdfViewerModal } from '../PdfViewerModal.tsx';

interface InvestorDashboardProps {
  user: UserProfile;
  businesses: BusinessProfile[];
  products: Product[];
  opportunities: BusinessOpportunity[];
  savedOpportunities: SavedOpportunity[];
  investorProfile: InvestorProfile | null;
  incomingRequests: ConnectionRequest[];
  outgoingRequests: ConnectionRequest[];
  connections: Connection[];
  messages: Message[];
  requestedTab?: { tab: string; nonce: number } | null;
  onRefresh: () => Promise<void>;
}

const REQUEST_SENT_MESSAGE =
  "Your request has been sent successfully. Track the business owner's response live in Request History.";

function formatReqDate(val: unknown): string {
  if (!val) return 'Just now';
  try {
    if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
      return new Date((val as { seconds: number }).seconds * 1000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  } catch {
    // ignore
  }
  return 'Recent';
}

export function InvestorDashboard({
  user,
  businesses,
  products,
  opportunities,
  savedOpportunities,
  investorProfile,
  incomingRequests,
  outgoingRequests,
  connections,
  messages,
  requestedTab,
  onRefresh,
}: InvestorDashboardProps) {
  const [subTab, setSubTab] = useState<'explore' | 'opportunities' | 'saved' | 'network' | 'profile'>('opportunities');
  const [searchTerm, setSearchTerm] = useState('');
  const [industryFilter, setIndustryFilter] = useState('All');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [requestModalTarget, setRequestModalTarget] = useState<{
    ownerId: string;
    businessId: string;
    businessName: string;
    opportunityId?: string;
    opportunityTitle?: string;
    requestType: 'connect' | 'interest';
  } | null>(null);
  const [proposedAmountInput, setProposedAmountInput] = useState('');
  const [requestMessageInput, setRequestMessageInput] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);

  useEffect(() => {
    if (!requestedTab) return;
    const valid = ['explore', 'opportunities', 'saved', 'network', 'profile'] as const;
    if ((valid as readonly string[]).includes(requestedTab.tab)) {
      setSubTab(requestedTab.tab as typeof subTab);
    }
  }, [requestedTab]);
  const [confidentialMap, setConfidentialMap] = useState<Record<string, string>>({});
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; fileName: string; title: string } | null>(null);

  // Investor Profile Form
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    fullName: investorProfile?.fullName || user.fullName,
    photoUrl: investorProfile?.photoUrl || '',
    investorType: investorProfile?.investorType || 'Angel Investor',
    organization: investorProfile?.organization || '',
    focusIndustries: (investorProfile?.focusIndustries || ['Food & Bakery', 'Retail & Fashion']).join(', '),
    ticketSize: investorProfile?.ticketSize || '₹5,00,000 – ₹50,00,000',
    location: investorProfile?.location || user.location || 'Bengaluru, KA',
    contactPhone: investorProfile?.contactPhone || user.mobile || '',
    contactEmail: investorProfile?.contactEmail || user.email,
    shareContact: investorProfile?.shareContact ?? true,
    bio: investorProfile?.bio || '',
  });

  // Messaging
  const [activeConnId, setActiveConnId] = useState(connections[0]?.id ?? '');
  const [chatInput, setChatInput] = useState('');

  const industries = useMemo(() => {
    const s = new Set(['All']);
    businesses.forEach((b) => s.add(b.category));
    opportunities.forEach((o) => s.add(o.industry));
    return Array.from(s);
  }, [businesses, opportunities]);

  const bizById = useMemo(() => {
    const m = new Map<string, BusinessProfile>();
    businesses.forEach((b) => m.set(b.id, b));
    return m;
  }, [businesses]);

  const filteredBusinesses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return businesses.filter((b) => {
      const mQ = !q || b.name.toLowerCase().includes(q) || b.description.toLowerCase().includes(q) || b.location.toLowerCase().includes(q);
      const mI = industryFilter === 'All' || b.category === industryFilter;
      return mQ && mI;
    });
  }, [businesses, searchTerm, industryFilter]);

  const filteredOpportunities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return opportunities.filter((o) => {
      const mQ =
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.businessName.toLowerCase().includes(q) ||
        (o.description || '').toLowerCase().includes(q);
      const mI = industryFilter === 'All' || o.industry === industryFilter;
      return mQ && mI;
    });
  }, [opportunities, searchTerm, industryFilter]);

  const savedIds = useMemo(() => new Set(savedOpportunities.map((s) => s.opportunityId)), [savedOpportunities]);

  const getRelationStatus = (ownerId: string): 'self' | 'connected' | 'pending' | 'rejected' | 'none' => {
    if (ownerId === user.uid) return 'self';
    if (connections.some((c) => c.participantIds.includes(ownerId))) return 'connected';
    if (
      outgoingRequests.some(
        (r) => r.receiverId === ownerId && ['pending', 'pending_review', 'accepted', 'discussion', 'confirmed'].includes(r.status),
      )
    ) {
      return 'pending';
    }
    if (outgoingRequests.some((r) => r.receiverId === ownerId && r.status === 'rejected')) return 'rejected';
    return 'none';
  };

  const openInvestorRequestModal = (params: {
    ownerId: string;
    businessId: string;
    businessName: string;
    opportunityId?: string;
    opportunityTitle?: string;
    requestType: 'connect' | 'interest';
  }) => {
    const rel = getRelationStatus(params.ownerId);
    if (rel === 'self') {
      setFeedback({ type: 'err', text: 'You cannot send a request to your own business.' });
      return;
    }
    if (rel === 'connected') {
      setFeedback({ type: 'ok', text: 'You are already connected with this business owner. Open My Networking to chat.' });
      setSubTab('network');
      return;
    }
    if (rel === 'pending') {
      setFeedback({
        type: 'err',
        text: 'An active request is already pending for this business owner. Track status in Investment Request History.',
      });
      setSubTab('network');
      return;
    }
    const oppObj = params.opportunityId ? opportunities.find((o) => o.id === params.opportunityId) : undefined;
    setProposedAmountInput(oppObj?.requiredAmountINR ? String(oppObj.requiredAmountINR) : '');
    setRequestMessageInput(
      params.requestType === 'interest'
        ? `I'm interested in exploring ${params.opportunityTitle || params.businessName}. Ticket range: ${profileForm.ticketSize || 'Flexible'}.`
        : `Hello, I'd like to connect with the owner of ${params.businessName} to discuss investment or partnership opportunities.`,
    );
    setRequestModalTarget(params);
  };

  const handleSubmitInvestorRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestModalTarget) return;
    const params = requestModalTarget;
    const interestLabel = params.opportunityTitle
      ? `${params.requestType === 'interest' ? 'Interest in' : 'Connect regarding'} "${params.opportunityTitle}" (${params.businessName})`
      : `${params.requestType === 'interest' ? 'Interested in' : 'Connect with'} ${params.businessName}`;
    const parsedAmt = proposedAmountInput.trim() ? Number(proposedAmountInput) : undefined;
    const ownerBiz = bizById.get(params.businessId);

    setSendingRequest(true);
    try {
      await sendConnectionRequest({
        senderId: user.uid,
        senderName: profileForm.fullName || user.fullName,
        senderRole: 'Investor / Partner',
        receiverId: params.ownerId,
        receiverName: params.businessName,
        receiverEmail: ownerBiz?.contactEmail,
        businessId: params.businessId,
        businessName: params.businessName,
        opportunityId: params.opportunityId,
        requestType: params.requestType,
        investorType: profileForm.investorType || investorProfile?.investorType || 'Investor / Partner',
        investorLocation: profileForm.location || investorProfile?.location || user.location || '',
        investorPhotoUrl: profileForm.photoUrl || investorProfile?.photoUrl || '',
        contactPhone: profileForm.shareContact ? profileForm.contactPhone || user.mobile || '' : '',
        contactEmail: profileForm.shareContact ? profileForm.contactEmail || user.email : '',
        investmentInterest: interestLabel,
        proposedAmountINR: parsedAmt !== undefined && !Number.isNaN(parsedAmt) && parsedAmt >= 0 ? parsedAmt : undefined,
        message: requestMessageInput.trim(),
      });
      setRequestModalTarget(null);
      setFeedback({ type: 'ok', text: REQUEST_SENT_MESSAGE });
      setSubTab('network');
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not send request.' });
    } finally {
      setSendingRequest(false);
    }
  };

  const handleToggleSave = async (oppId: string) => {
    const existing = savedOpportunities.find((s) => s.opportunityId === oppId);
    try {
      await toggleSaveOpportunity(user.uid, oppId, existing?.id);
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not update bookmark.' });
    }
  };

  const handleLoadConfidential = async (oppId: string) => {
    const notes = await getConfidentialDetails(oppId);
    setConfidentialMap((prev) => ({
      ...prev,
      [oppId]: notes || 'Connect and get accepted by the business owner to unlock confidential deal memoranda.',
    }));
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadProfilePhotoFile(file);
      if (uploaded?.imageUrl) {
        setProfileForm((prev) => ({ ...prev, photoUrl: uploaded.imageUrl }));
        setFeedback({ type: 'ok', text: 'Profile image uploaded. Save profile to persist changes.' });
      }
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to upload profile photo.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await saveInvestorProfile({
        uid: user.uid,
        fullName: profileForm.fullName.trim() || user.fullName,
        photoUrl: profileForm.photoUrl,
        investorType: profileForm.investorType.trim(),
        organization: profileForm.organization.trim(),
        focusIndustries: profileForm.focusIndustries
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        ticketSize: profileForm.ticketSize.trim(),
        location: profileForm.location.trim(),
        contactPhone: profileForm.contactPhone.trim(),
        contactEmail: profileForm.contactEmail.trim(),
        shareContact: profileForm.shareContact,
        bio: profileForm.bio.trim(),
      });
      setFeedback({ type: 'ok', text: 'Investor profile saved permanently.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save investor profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const conn = connections.find((c) => c.id === activeConnId);
    if (!conn || !chatInput.trim()) return;
    const receiverId = conn.userA === user.uid ? conn.userB : conn.userA;
    await sendDirectMessage({
      connectionId: conn.id,
      senderId: user.uid,
      senderName: user.fullName,
      receiverId,
      text: chatInput.trim(),
    });
    setChatInput('');
    await onRefresh();
  };

  const activeMessages = useMemo(
    () => messages.filter((m) => m.connectionId === activeConnId),
    [messages, activeConnId],
  );

  const pendingSentCount = outgoingRequests.filter((r) => r.status === 'pending' || r.status === 'pending_review').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        {(
          [
            { id: 'opportunities', label: `Opportunities (${opportunities.length})` },
            { id: 'explore', label: `Explore Businesses (${businesses.length})` },
            { id: 'saved', label: `Saved (${savedOpportunities.length})` },
            { id: 'network', label: `My Networking (${connections.length}${pendingSentCount ? ` · ${pendingSentCount} pending` : ''})` },
            { id: 'profile', label: 'Investor Profile' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
              subTab === t.id ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            {t.label}
          </button>
        ))}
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
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(subTab === 'explore' || subTab === 'opportunities') && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search businesses, cities, or investment proposals..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={industryFilter}
            onChange={(e) => setIndustryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {industries.map((i) => (
              <option key={i} value={i}>
                {i === 'All' ? 'All Industries' : i}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* ============ OPPORTUNITIES TAB ============ */}
      {subTab === 'opportunities' && (
        <div className="grid md:grid-cols-2 gap-6">
          {filteredOpportunities.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No investment or partnership opportunities match your current filter.
            </div>
          ) : (
            filteredOpportunities.map((opp) => {
              const saved = savedIds.has(opp.id);
              const rel = getRelationStatus(opp.ownerId);
              const hasPdf = Boolean(opp.pdfUrl);
              const isPdfLocked = opp.pdfVisibility === 'connected_only' && rel !== 'connected' && rel !== 'self';
              const amountLabel = opp.requiredAmountINR
                ? formatINR(opp.requiredAmountINR)
                : opp.fundingRequirement || 'Flexible INR';

              return (
                <div key={opp.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          <span className="font-semibold text-[#4F46E5]">{opp.businessName}</span> · {opp.industry}
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#0F172A] mt-0.5">{opp.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleSave(opp.id)}
                        className={`p-2 rounded-lg border cursor-pointer shrink-0 ${
                          saved
                            ? 'bg-indigo-50 border-indigo-200 text-[#4F46E5]'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                        aria-label="Bookmark opportunity"
                      >
                        <Bookmark className={`w-4 h-4 ${saved ? 'fill-[#4F46E5]' : ''}`} />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-[11px] text-slate-500">Required Investment</p>
                        <p className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">{amountLabel}</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-[11px] text-slate-500">Partnership Type</p>
                        <p className="text-sm font-semibold text-[#0F172A] truncate">{opp.partnershipType}</p>
                      </div>
                    </div>

                    {opp.description && (
                      <p className="text-sm text-slate-600 leading-relaxed">{opp.description}</p>
                    )}

                    {/* PDF Proposal Action Card */}
                    {hasPdf ? (
                      <div className="p-3 rounded-xl border border-indigo-100 bg-indigo-50/50 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isPdfLocked ? (
                            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#4F46E5] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] truncate">
                              {opp.pdfFileName || 'Investment Proposal PDF'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {isPdfLocked
                                ? 'Private PDF — Connect & get accepted to view'
                                : `${opp.pdfSizeBytes ? `${Math.round(opp.pdfSizeBytes / 1024)} KB · ` : ''}${opp.pdfVisibility === 'connected_only' ? 'Connected Access' : 'Public Proposal'}`}
                            </p>
                          </div>
                        </div>
                        {!isPdfLocked && opp.pdfUrl && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPdfPreview({
                                  url: opp.pdfUrl!,
                                  fileName: opp.pdfFileName || 'proposal.pdf',
                                  title: `${opp.title} — ${opp.businessName}`,
                                })
                              }
                              className="px-2.5 py-1.5 text-xs font-semibold bg-[#4F46E5] text-white rounded-lg hover:bg-indigo-700 cursor-pointer"
                            >
                              View Proposal PDF
                            </button>
                            <a
                              href={`${opp.pdfUrl}?download=1`}
                              download={opp.pdfFileName || 'proposal.pdf'}
                              className="p-1.5 border border-indigo-200 bg-white rounded-lg text-[#4F46E5] hover:bg-indigo-50"
                              title="Download PDF"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">No PDF proposal attached yet.</p>
                    )}

                    {confidentialMap[opp.id] && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                        <span className="font-semibold text-[#0F172A]">Confidential Notes: </span>
                        {confidentialMap[opp.id]}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    {rel === 'connected' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg">
                        <UserCheck className="w-3.5 h-3.5" />
                        Connected
                      </span>
                    ) : rel === 'pending' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg">
                        Request Pending
                      </span>
                    ) : rel !== 'self' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            openInvestorRequestModal({
                              ownerId: opp.ownerId,
                              businessId: opp.businessId,
                              businessName: opp.businessName,
                              opportunityId: opp.id,
                              opportunityTitle: opp.title,
                              requestType: 'interest',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          Express Interest
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openInvestorRequestModal({
                              ownerId: opp.ownerId,
                              businessId: opp.businessId,
                              businessName: opp.businessName,
                              opportunityId: opp.id,
                              opportunityTitle: opp.title,
                              requestType: 'connect',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-indigo-200 bg-indigo-50 text-[#4F46E5] text-xs font-semibold rounded-lg hover:bg-indigo-100 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Connect with Owner
                        </button>
                      </>
                    ) : null}

                    {rel === 'connected' && (
                      <button
                        type="button"
                        onClick={() => void handleLoadConfidential(opp.id)}
                        className="px-3 py-1.5 border border-slate-300 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Confidential Notes
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ============ EXPLORE BUSINESSES TAB ============ */}
      {subTab === 'explore' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredBusinesses.map((biz) => {
            const prodCount = products.filter((p) => p.businessId === biz.id).length;
            const rel = getRelationStatus(biz.ownerId);
            return (
              <div key={biz.id} className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="border-b border-slate-200">
                  <LandscapeImage16x9
                    src={biz.imageUrls?.[0] || biz.logoUrl}
                    alt={biz.name}
                    fallbackTitle={biz.name}
                    onExpand={setLightboxImg}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {biz.category} · {biz.location}
                    </p>
                    <h3 className="font-display font-bold text-lg text-[#0F172A] mt-0.5">{biz.name}</h3>
                    <p className="text-sm text-slate-600 line-clamp-2 mt-1.5">{biz.description}</p>
                    <p className="text-xs text-slate-500 mt-2">{prodCount} product(s) listed</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                    {rel === 'connected' ? (
                      <div className="w-full space-y-2">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <UserCheck className="w-3.5 h-3.5" />
                          Connected with Owner
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {biz.contactPhone && (
                            <a
                              href={`tel:${biz.contactPhone}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                            >
                              <Phone className="w-3 h-3 text-[#4F46E5]" />
                              {biz.contactPhone}
                            </a>
                          )}
                          {biz.contactEmail && (
                            <a
                              href={`mailto:${biz.contactEmail}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 truncate"
                            >
                              <Mail className="w-3 h-3 text-[#4F46E5]" />
                              Email
                            </a>
                          )}
                        </div>
                      </div>
                    ) : rel === 'pending' ? (
                      <span className="text-xs font-semibold text-amber-700">Request Pending</span>
                    ) : rel !== 'self' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            openInvestorRequestModal({
                              ownerId: biz.ownerId,
                              businessId: biz.id,
                              businessName: biz.name,
                              requestType: 'interest',
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          Express Interest
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openInvestorRequestModal({
                              ownerId: biz.ownerId,
                              businessId: biz.id,
                              businessName: biz.name,
                              requestType: 'connect',
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-indigo-200 bg-indigo-50 text-[#4F46E5] text-xs font-semibold rounded-lg hover:bg-indigo-100 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Connect
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ============ SAVED TAB ============ */}
      {subTab === 'saved' && (
        <div className="space-y-4">
          {savedOpportunities.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No bookmarked opportunities yet.
            </div>
          ) : (
            opportunities
              .filter((o) => savedIds.has(o.id))
              .map((opp) => (
                <div key={opp.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {opp.businessName} · {opp.requiredAmountINR ? formatINR(opp.requiredAmountINR) : opp.fundingRequirement}
                    </p>
                    <h4 className="font-display font-bold text-base text-[#0F172A]">{opp.title}</h4>
                  </div>
                  <div className="flex items-center gap-2">
                    {opp.pdfUrl && opp.pdfVisibility !== 'connected_only' && (
                      <button
                        type="button"
                        onClick={() =>
                          setPdfPreview({
                            url: opp.pdfUrl!,
                            fileName: opp.pdfFileName || 'proposal.pdf',
                            title: opp.title,
                          })
                        }
                        className="px-3 py-1.5 text-xs font-semibold bg-indigo-50 text-[#4F46E5] border border-indigo-200 rounded-lg cursor-pointer"
                      >
                        View PDF
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleSave(opp.id)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      )}

      {/* ============ MY NETWORKING TAB ============ */}
      {subTab === 'network' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            {/* Investment Request History */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-1">
                Investment Request History ({outgoingRequests.length})
              </h3>
              <p className="text-[11px] text-slate-500 mb-3">Synchronized live with Business Owners.</p>
              {outgoingRequests.length === 0 ? (
                <p className="text-xs text-slate-500">You have not sent any requests yet.</p>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {outgoingRequests.map((r) => {
                    const statusTone =
                      r.status === 'accepted' || r.status === 'confirmed'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : r.status === 'discussion'
                          ? 'bg-indigo-50 border-indigo-200 text-[#4F46E5]'
                          : r.status === 'rejected'
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-amber-50 border-amber-200 text-amber-700';
                    const conn = connections.find((c) => c.participantIds.includes(r.receiverId));
                    return (
                      <div key={r.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-[#0F172A] truncate">
                              {r.businessName || r.receiverName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Sent {formatReqDate(r.createdAt)}
                              {typeof r.proposedAmountINR === 'number' && r.proposedAmountINR > 0
                                ? ` · ${formatINR(r.proposedAmountINR)}`
                                : ''}
                            </p>
                          </div>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${statusTone}`}>
                            {formatRequestStatusLabel(r.status)}
                          </span>
                        </div>
                        {r.investmentInterest && (
                          <p className="text-[11px] text-slate-600">{r.investmentInterest}</p>
                        )}
                        {r.ownerResponse && (
                          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                            <span className="font-semibold text-[#0F172A]">Owner Response: </span>
                            {r.ownerResponse}
                          </div>
                        )}
                        {conn && (
                          <button
                            type="button"
                            onClick={() => setActiveConnId(conn.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            Open Chat
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Incoming Requests */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-3">
                Incoming Requests ({incomingRequests.filter((r) => r.status === 'pending').length})
              </h3>
              {incomingRequests.filter((r) => r.status === 'pending').length === 0 ? (
                <p className="text-xs text-slate-500">No pending incoming invitations.</p>
              ) : (
                <div className="space-y-3">
                  {incomingRequests
                    .filter((r) => r.status === 'pending')
                    .map((req) => (
                      <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                        <p className="font-semibold text-sm text-[#0F172A]">{req.senderName}</p>
                        <p className="text-xs text-slate-600">{req.message}</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await respondToConnectionRequest(req, 'accepted');
                              await onRefresh();
                              setFeedback({ type: 'ok', text: `Connected with ${req.senderName}.` });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await respondToConnectionRequest(req, 'rejected');
                              await onRefresh();
                            }}
                            className="px-3 py-1.5 border border-slate-300 text-xs rounded-lg cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* My Connections (with unlocked contact details) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display font-bold text-base text-[#0F172A] mb-3">
                My Connections ({connections.length})
              </h3>
              {connections.length === 0 ? (
                <p className="text-xs text-slate-500">Accepted business owner connections will appear here.</p>
              ) : (
                <div className="space-y-2.5">
                  {connections.map((c) => {
                    const partnerId = c.userA === user.uid ? c.userB : c.userA;
                    const partnerName = c.userA === user.uid ? c.userBName : c.userAName;
                    const partnerBiz = businesses.find((b) => b.ownerId === partnerId);
                    return (
                      <div key={c.id} className="p-3 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#0F172A]">{partnerName}</span>
                          <button
                            type="button"
                            onClick={() => setActiveConnId(c.id)}
                            className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                          >
                            Chat
                          </button>
                        </div>
                        {partnerBiz && (
                          <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                            {partnerBiz.contactPhone && (
                              <a href={`tel:${partnerBiz.contactPhone}`} className="inline-flex items-center gap-1 hover:text-[#4F46E5]">
                                <Phone className="w-3 h-3" />
                                {partnerBiz.contactPhone}
                              </a>
                            )}
                            {partnerBiz.contactEmail && (
                              <a href={`mailto:${partnerBiz.contactEmail}`} className="inline-flex items-center gap-1 hover:text-[#4F46E5]">
                                <Mail className="w-3 h-3" />
                                {partnerBiz.contactEmail}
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

          {/* Direct Messages Panel */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[440px]">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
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
                  Connect with a business owner to unlock direct messaging and contact details.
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
              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a message..."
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
        </div>
      )}

      {/* ============ INVESTOR PROFILE TAB ============ */}
      {subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display font-bold text-lg text-[#0F172A]">Investor / Partner Profile</h3>
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
              <SafeImage
                src={profileForm.photoUrl}
                alt={profileForm.fullName || user.fullName}
                className="w-full h-full object-cover"
                fallbackTitle={profileForm.fullName || user.fullName}
              />
            </div>
            <div className="space-y-1">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-indigo-200 bg-indigo-50 text-[#4F46E5] rounded-lg hover:bg-indigo-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'Uploading...' : 'Upload Profile Photo'}
              </button>
              <p className="text-[11px] text-slate-500">Shown to business owners when you send a request.</p>
              <input
                ref={photoInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) => void handleUploadPhoto(e)}
                className="hidden"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Investor Type</label>
              <select
                value={profileForm.investorType}
                onChange={(e) => setProfileForm({ ...profileForm, investorType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Angel Investor">Angel Investor</option>
                <option value="VC / Fund">VC / Fund</option>
                <option value="Strategic Partner">Strategic Partner</option>
                <option value="Silent Partner">Silent Partner</option>
                <option value="Franchise Partner">Franchise Partner</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization / Fund</label>
              <input
                type="text"
                value={profileForm.organization}
                onChange={(e) => setProfileForm({ ...profileForm, organization: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Location / City</label>
              <input
                type="text"
                value={profileForm.location}
                onChange={(e) => setProfileForm({ ...profileForm, location: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Focus Industries (comma separated)</label>
              <input
                type="text"
                value={profileForm.focusIndustries}
                onChange={(e) => setProfileForm({ ...profileForm, focusIndustries: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ticket Size (₹ INR)</label>
              <input
                type="text"
                value={profileForm.ticketSize}
                onChange={(e) => setProfileForm({ ...profileForm, ticketSize: e.target.value })}
                placeholder="₹5,00,000 – ₹50,00,000"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
              <input
                type="text"
                value={profileForm.contactPhone}
                onChange={(e) => setProfileForm({ ...profileForm, contactPhone: e.target.value })}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Email</label>
              <input
                type="email"
                value={profileForm.contactEmail}
                onChange={(e) => setProfileForm({ ...profileForm, contactEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={profileForm.shareContact}
              onChange={(e) => setProfileForm({ ...profileForm, shareContact: e.target.checked })}
              className="rounded border-slate-300"
            />
            Share my contact details with business owners when I send connection requests
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Investment Thesis / Bio</label>
            <textarea
              rows={3}
              value={profileForm.bio}
              onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
          >
            {savingProfile ? 'Saving...' : 'Save Investor Profile'}
          </button>
        </form>
      )}

      {requestModalTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setRequestModalTarget(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 relative space-y-4 shadow-xl">
            <button
              type="button"
              onClick={() => setRequestModalTarget(null)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <p className="text-xs font-semibold text-[#4F46E5]">{requestModalTarget.businessName}</p>
              <h3 className="font-display font-bold text-xl text-[#0F172A]">
                {requestModalTarget.requestType === 'interest' ? 'Express Investment Interest' : 'Connect with Owner'}
              </h3>
              {requestModalTarget.opportunityTitle && (
                <p className="text-xs text-slate-500 mt-0.5">{requestModalTarget.opportunityTitle}</p>
              )}
            </div>
            <form onSubmit={handleSubmitInvestorRequest} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Proposed Investment Amount (₹ INR)
                </label>
                <input
                  type="number"
                  min="0"
                  value={proposedAmountInput}
                  onChange={(e) => setProposedAmountInput(e.target.value)}
                  placeholder="e.g. 500000"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message to Business Owner</label>
                <textarea
                  rows={3}
                  required
                  value={requestMessageInput}
                  onChange={(e) => setRequestMessageInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={sendingRequest}
                className="w-full py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 cursor-pointer"
              >
                {sendingRequest ? 'Sending...' : 'Send Request'}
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

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  completeGoogleRedirect,
  formatAuthError,
  logOut,
  reloadCurrentUser,
  type ParsedAuthError,
} from './lib/firebase.ts';
import type {
  ActiveDashboardRole,
  BusinessOpportunity,
  BusinessProfile,
  Connection,
  ConnectionRequest,
  CustomerOrder,
  EmailDeliveryLog,
  ExpenseRecord,
  InventoryRecord,
  InvestorProfile,
  Job,
  JobApplication,
  JobSeekerProfile,
  Message,
  NotificationItem,
  Product,
  ProductContactEvent,
  ProductSearchEvent,
  ProductViewEvent,
  Review,
  SalesRecord,
  SavedOpportunity,
  UserProfile,
  UserRole,
} from './types/index.ts';
import {
  getJobSeekerProfile,
  getUserProfile,
  listActiveBusinesses,
  listActiveJobs,
  listActiveOpportunities,
  listActiveProducts,
  listActiveReviews,
  listApplicationsForApplicant,
  listApplicationsForOwner,
  listEmailLogsForUser,
  listInvestorProfiles,
  listMessagesForUser,
  listMyConnectionRequests,
  listMyConnections,
  listMyNotifications,
  listOrdersForCustomer,
  listOrdersForOwner,
  listOwnerBizTwinData,
  listOwnerDemandEvents,
  listSavedOpportunities,
  saveUserProfile,
  subscribeApplicationsForApplicant,
  subscribeApplicationsForOwner,
  subscribeConnectionRequestsForUser,
  subscribeConnectionsForUser,
  subscribeEmailLogsForUser,
  subscribeMessagesForUser,
  subscribeNotificationsForUser,
  subscribeOrdersForCustomer,
  subscribeOrdersForOwner,
} from './services/firestoreService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { PublicExplorer } from './components/PublicExplorer.tsx';
import { WorkspaceShell } from './components/WorkspaceShell.tsx';
import { BusinessOwnerDashboard } from './components/dashboards/BusinessOwnerDashboard.tsx';
import { CustomerDashboard } from './components/dashboards/CustomerDashboard.tsx';
import { InvestorDashboard } from './components/dashboards/InvestorDashboard.tsx';
import { JobSeekerDashboard } from './components/dashboards/JobSeekerDashboard.tsx';
import { AdminDashboard } from './components/dashboards/AdminDashboard.tsx';

const ADMIN_EMAIL = 'v9612466@gmail.com';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [isHydratingAuth, setIsHydratingAuth] = useState(false);
  const [authBootstrapError, setAuthBootstrapError] = useState<ParsedAuthError | null>(null);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [view, setView] = useState<'landing' | 'explore' | 'workspace'>('landing');
  const [authModal, setAuthModal] = useState<'login' | 'register' | null>(null);
  const [activeRole, setActiveRole] = useState<ActiveDashboardRole>('business_owner');

  // Shared Ecosystem Catalog State
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [opportunities, setOpportunities] = useState<BusinessOpportunity[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);

  // Authenticated Role-Specific State
  const [ownerApplications, setOwnerApplications] = useState<JobApplication[]>([]);
  const [seekerApplications, setSeekerApplications] = useState<JobApplication[]>([]);
  const [seekerProfile, setSeekerProfile] = useState<JobSeekerProfile | null>(null);
  const [investors, setInvestors] = useState<InvestorProfile[]>([]);
  const [savedOpportunities, setSavedOpportunities] = useState<SavedOpportunity[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<ConnectionRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<ConnectionRequest[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [salesRecords, setSalesRecords] = useState<SalesRecord[]>([]);
  const [expenseRecords, setExpenseRecords] = useState<ExpenseRecord[]>([]);
  const [inventoryRecords, setInventoryRecords] = useState<InventoryRecord[]>([]);
  const [ownerSearchEvents, setOwnerSearchEvents] = useState<ProductSearchEvent[]>([]);
  const [ownerViewEvents, setOwnerViewEvents] = useState<ProductViewEvent[]>([]);
  const [ownerContactEvents, setOwnerContactEvents] = useState<ProductContactEvent[]>([]);
  const [ownerOrders, setOwnerOrders] = useState<CustomerOrder[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailDeliveryLog[]>([]);
  const [requestedTab, setRequestedTab] = useState<{ role: ActiveDashboardRole; tab: string; nonce: number } | null>(null);

  const loadPublicCatalog = useCallback(async () => {
    try {
      const [b, p, j, o, r] = await Promise.all([
        listActiveBusinesses(),
        listActiveProducts(),
        listActiveJobs(),
        listActiveOpportunities(),
        listActiveReviews(),
      ]);
      setBusinesses(b);
      setProducts(p);
      setJobs(j);
      setOpportunities(o);
      setReviews(r);
    } catch (err) {
      console.error('Public catalog load error:', err);
    }
  }, []);

  const loadUserWorkspaceData = useCallback(async (uid: string) => {
    try {
      const [
        ownerApps,
        seekerApps,
        sProfile,
        invList,
        savedOpps,
        reqPair,
        conns,
        msgs,
        notifs,
        bizTwin,
        demandEvents,
        oOrders,
        cOrders,
        eLogs,
      ] = await Promise.all([
        listApplicationsForOwner(uid),
        listApplicationsForApplicant(uid),
        getJobSeekerProfile(uid),
        listInvestorProfiles(),
        listSavedOpportunities(uid),
        listMyConnectionRequests(uid),
        listMyConnections(uid),
        listMessagesForUser(uid),
        listMyNotifications(uid),
        listOwnerBizTwinData(uid),
        listOwnerDemandEvents(uid),
        listOrdersForOwner(uid),
        listOrdersForCustomer(uid),
        listEmailLogsForUser(uid),
      ]);

      setOwnerApplications(ownerApps);
      setSeekerApplications(seekerApps);
      setSeekerProfile(sProfile);
      setInvestors(invList);
      setSavedOpportunities(savedOpps);
      setIncomingRequests(reqPair.incoming);
      setOutgoingRequests(reqPair.outgoing);
      setConnections(conns);
      setMessages(msgs);
      setNotifications(notifs);
      setSalesRecords(bizTwin.sales);
      setExpenseRecords(bizTwin.expenses);
      setInventoryRecords(bizTwin.inventory);
      setOwnerSearchEvents(demandEvents.searchEvents);
      setOwnerViewEvents(demandEvents.viewEvents);
      setOwnerContactEvents(demandEvents.contactEvents);
      setOwnerOrders(oOrders);
      setCustomerOrders(cOrders);
      setEmailLogs(eLogs);
    } catch (err) {
      console.error('Workspace data load error:', err);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await loadPublicCatalog();
    if (auth.currentUser) {
      const profile = await getUserProfile(auth.currentUser.uid);
      if (profile) setUserProfile(profile);
      await loadUserWorkspaceData(auth.currentUser.uid);
    }
  }, [loadPublicCatalog, loadUserWorkspaceData]);

  useEffect(() => {
    loadPublicCatalog();
  }, [loadPublicCatalog]);

  const hydrateAuthenticatedUser = useCallback(
    async (u: FirebaseUser) => {
      if (!u.emailVerified) {
        setNeedsOnboarding(false);
        setAuthReady(true);
        return;
      }

      let profile = await getUserProfile(u.uid);
      if (!profile) {
        const pendingRaw = sessionStorage.getItem('bizconnect_pending_profile');
        if (pendingRaw) {
          const pending = JSON.parse(pendingRaw) as {
            fullName: string;
            mobile: string;
            location: string;
            roles: UserRole[];
          };
          await saveUserProfile(
            {
              uid: u.uid,
              fullName: pending.fullName || u.displayName || 'User',
              email: u.email || '',
              mobile: pending.mobile,
              location: pending.location,
              roles: pending.roles,
              activeRole: pending.roles[0],
              status: 'active',
            },
            true,
          );
          sessionStorage.removeItem('bizconnect_pending_profile');
          profile = await getUserProfile(u.uid);
        }
      }

      if (profile) {
        setUserProfile(profile);
        setActiveRole(profile.activeRole || profile.roles[0] || 'customer');
        setNeedsOnboarding(false);
        setAuthModal(null);
        setAuthBootstrapError(null);
        setView('workspace');
        setAuthReady(true);
        void loadUserWorkspaceData(u.uid);
      } else {
        setAuthBootstrapError(null);
        setNeedsOnboarding(true);
        setAuthReady(true);
      }
    },
    [loadUserWorkspaceData],
  );

  // Gracefully resolve any redirect-based Google sign-in (used on mobile/popup-blocked Vercel sessions)
  useEffect(() => {
    let active = true;
    completeGoogleRedirect().catch((err: unknown) => {
      if (!active) return;
      const parsed = formatAuthError(err);
      if (
        parsed.isCancelled ||
        parsed.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        return;
      }
      if (parsed.message) {
        setAuthBootstrapError(parsed);
        setAuthModal('login');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      if (!u) {
        setUserProfile(null);
        setNeedsOnboarding(false);
        setIsHydratingAuth(false);
        setAuthReady(true);
        return;
      }

      setIsHydratingAuth(true);
      setAuthBootstrapError(null);
      try {
        await hydrateAuthenticatedUser(u);
      } catch (err) {
        console.error('Auth state hydration error:', err);
        const parsed = formatAuthError(err);
        setAuthBootstrapError({
          ...parsed,
          message:
            parsed.message ||
            'Signed in, but could not load your workspace profile. Check your connection and try again.',
        });
        setAuthReady(true);
      } finally {
        setIsHydratingAuth(false);
      }
    });
    return unsub;
  }, [hydrateAuthenticatedUser]);

  // Real-time Firestore synchronization for cross-role workflows
  const activeUid = fbUser?.uid ?? '';
  const isEmailVerified = Boolean(fbUser?.emailVerified);
  useEffect(() => {
    if (!activeUid || !isEmailVerified) return;
    const unsubs = [
      subscribeApplicationsForOwner(activeUid, setOwnerApplications),
      subscribeApplicationsForApplicant(activeUid, setSeekerApplications),
      subscribeConnectionRequestsForUser(activeUid, setIncomingRequests, setOutgoingRequests),
      subscribeConnectionsForUser(activeUid, setConnections),
      subscribeMessagesForUser(activeUid, setMessages),
      subscribeNotificationsForUser(activeUid, setNotifications),
      subscribeOrdersForOwner(activeUid, setOwnerOrders),
      subscribeOrdersForCustomer(activeUid, setCustomerOrders),
      subscribeEmailLogsForUser(activeUid, setEmailLogs),
    ];
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeUid, isEmailVerified]);

  const handleCompleteOnboarding = async (data: {
    fullName: string;
    mobile: string;
    location: string;
    roles: UserRole[];
  }) => {
    if (!fbUser) return;
    await saveUserProfile(
      {
        uid: fbUser.uid,
        fullName: data.fullName,
        email: fbUser.email || '',
        mobile: data.mobile,
        location: data.location,
        roles: data.roles,
        activeRole: data.roles[0],
        status: 'active',
      },
      true,
    );
    const created = await getUserProfile(fbUser.uid);
    if (created) {
      setUserProfile(created);
      setActiveRole(created.roles[0]);
      setNeedsOnboarding(false);
      setAuthModal(null);
      setView('workspace');
      void loadUserWorkspaceData(fbUser.uid);
    }
  };

  const handleRefreshVerification = async (): Promise<boolean> => {
    const refreshed = await reloadCurrentUser();
    if (refreshed) {
      setFbUser(refreshed);
      if (refreshed.emailVerified) {
        await hydrateAuthenticatedUser(refreshed);
        return true;
      }
    }
    return false;
  };

  const handleSwitchAccount = async () => {
    await logOut();
    setNeedsOnboarding(false);
    setAuthModal('login');
  };

  const handleLogout = async () => {
    await logOut();
    setView('landing');
  };

  const isAdminUser = Boolean(fbUser?.emailVerified && fbUser.email === ADMIN_EMAIL);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center gap-4">
        <BrandLogo />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <div className="w-4 h-4 border-2 border-[#4F46E5] border-t-transparent rounded-full animate-spin" />
          <span>Preparing your workspace...</span>
        </div>
      </div>
    );
  }

  if (userProfile?.status === 'suspended') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center">
          <h2 className="font-display text-xl font-bold text-rose-700 mb-2">Account Suspended</h2>
          <p className="text-sm text-slate-600 mb-6">
            Your BIZCONNECT AI account has been suspended by an administrator. Contact support for assistance.
          </p>
          <button
            onClick={handleLogout}
            className="px-4 py-2 bg-[#0F172A] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {view === 'landing' && (
          <motion.div
            key="view-landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <LandingPage
              isAuthenticated={Boolean(userProfile)}
              onGetStarted={() => {
                if (userProfile) {
                  setView('workspace');
                } else if (fbUser && fbUser.emailVerified) {
                  setNeedsOnboarding(true);
                } else {
                  setAuthModal('register');
                }
              }}
              onLogin={() => {
                if (userProfile) {
                  setView('workspace');
                } else if (fbUser && fbUser.emailVerified) {
                  setNeedsOnboarding(true);
                } else {
                  setAuthModal('login');
                }
              }}
              onExploreBusinesses={() => setView('explore')}
              realStats={{
                businessesCount: businesses.length,
                productsCount: products.length,
                jobsCount: jobs.length,
                opportunitiesCount: opportunities.length,
              }}
            />
          </motion.div>
        )}

        {view === 'explore' && (
          <motion.div
            key="view-explore"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            <PublicExplorer
              businesses={businesses}
              products={products}
              reviews={reviews}
              onBack={() => setView('landing')}
              onPromptAuth={() => {
                if (userProfile) {
                  setActiveRole('customer');
                  setView('workspace');
                } else if (fbUser && fbUser.emailVerified) {
                  setNeedsOnboarding(true);
                } else {
                  setAuthModal('login');
                }
              }}
            />
          </motion.div>
        )}

        {view === 'workspace' && userProfile && (
          <motion.div
            key="view-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <WorkspaceShell
              user={userProfile}
              isAdminUser={isAdminUser}
              activeRole={activeRole}
              onSelectRole={setActiveRole}
              notifications={notifications}
              onRefresh={refreshAll}
              onLogout={handleLogout}
              onBackToHome={() => setView('landing')}
              onNotificationNavigate={(notif) => {
                if (!notif.linkTab) return;
                if (notif.type === 'job_application' || notif.type === 'connection_request' || notif.type === 'customer_order') {
                  if (userProfile.roles.includes('business_owner')) {
                    setActiveRole('business_owner');
                    setRequestedTab({ role: 'business_owner', tab: notif.linkTab, nonce: Date.now() });
                    return;
                  }
                }
                if (notif.type === 'application_status' && userProfile.roles.includes('job_seeker')) {
                  setActiveRole('job_seeker');
                  setRequestedTab({ role: 'job_seeker', tab: 'applications', nonce: Date.now() });
                  return;
                }
                if ((notif.type === 'connection_accepted' || notif.type === 'connection_rejected') && userProfile.roles.includes('investor')) {
                  setActiveRole('investor');
                  setRequestedTab({ role: 'investor', tab: 'network', nonce: Date.now() });
                  return;
                }
                if (notif.type === 'order_status' && userProfile.roles.includes('customer')) {
                  setActiveRole('customer');
                  setRequestedTab({ role: 'customer', tab: 'orders', nonce: Date.now() });
                  return;
                }
                setRequestedTab({ role: activeRole, tab: notif.linkTab, nonce: Date.now() });
              }}
            >
              {activeRole === 'business_owner' && (
                <BusinessOwnerDashboard
                  user={userProfile}
                  businesses={businesses}
                  products={products}
                  jobs={jobs}
                  applications={ownerApplications}
                  opportunities={opportunities}
                  investors={investors}
                  incomingRequests={incomingRequests}
                  outgoingRequests={outgoingRequests}
                  connections={connections}
                  messages={messages}
                  orders={ownerOrders}
                  emailLogs={emailLogs}
                  requestedTab={requestedTab?.role === 'business_owner' ? requestedTab : null}
                  salesRecords={salesRecords}
                  expenseRecords={expenseRecords}
                  inventoryRecords={inventoryRecords}
                  searchEvents={ownerSearchEvents}
                  viewEvents={ownerViewEvents}
                  contactEvents={ownerContactEvents}
                  onRefresh={refreshAll}
                />
              )}

              {activeRole === 'customer' && (
                <CustomerDashboard
                  user={userProfile}
                  businesses={businesses}
                  products={products}
                  reviews={reviews}
                  orders={customerOrders}
                  connections={connections}
                  messages={messages}
                  requestedTab={requestedTab?.role === 'customer' ? requestedTab : null}
                  onRefresh={refreshAll}
                />
              )}

              {activeRole === 'investor' && (
                <InvestorDashboard
                  user={userProfile}
                  businesses={businesses}
                  products={products}
                  opportunities={opportunities}
                  savedOpportunities={savedOpportunities}
                  investorProfile={investors.find((i) => i.uid === userProfile.uid) ?? null}
                  incomingRequests={incomingRequests}
                  outgoingRequests={outgoingRequests}
                  connections={connections}
                  messages={messages}
                  requestedTab={requestedTab?.role === 'investor' ? requestedTab : null}
                  onRefresh={refreshAll}
                />
              )}

              {activeRole === 'job_seeker' && (
                <JobSeekerDashboard
                  user={userProfile}
                  jobs={jobs}
                  applications={seekerApplications}
                  seekerProfile={seekerProfile}
                  connections={connections}
                  messages={messages}
                  requestedTab={requestedTab?.role === 'job_seeker' ? requestedTab : null}
                  onRefresh={refreshAll}
                />
              )}

              {activeRole === 'admin' && isAdminUser && (
                <AdminDashboard
                  adminUid={userProfile.uid}
                  adminEmail={userProfile.email}
                  jobs={jobs}
                  investors={investors}
                  onRefresh={refreshAll}
                />
              )}
            </WorkspaceShell>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(authModal || needsOnboarding) && (
          <AuthModal
            key="auth-modal"
            initialMode={needsOnboarding ? 'onboarding' : authModal || 'login'}
            onClose={() => {
              setAuthModal(null);
              setNeedsOnboarding(false);
              setAuthBootstrapError(null);
            }}
            existingEmail={fbUser?.email || ''}
            existingName={fbUser?.displayName || ''}
            onCompleteOnboarding={handleCompleteOnboarding}
            needsEmailVerification={Boolean(fbUser && !fbUser.emailVerified)}
            onRefreshVerification={handleRefreshVerification}
            onSwitchAccount={handleSwitchAccount}
            isHydratingAuth={isHydratingAuth}
            externalError={authBootstrapError}
          />
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}

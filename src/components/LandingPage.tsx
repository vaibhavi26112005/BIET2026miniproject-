import React, { useState } from 'react';
import { motion, useScroll, useSpring, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  Compass,
  Handshake,
  LineChart,
  Mail,
  MapPin,
  PackageSearch,
  Send,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { BrandLogo, SafeImage } from './BrandLogo.tsx';
import { AnimatedCounter, EASE_OUT_EXPO, Reveal } from './MotionPrimitives.tsx';

interface LandingPageProps {
  onGetStarted: () => void;
  onLogin: () => void;
  onExploreBusinesses: () => void;
  isAuthenticated?: boolean;
  realStats: {
    businessesCount: number;
    productsCount: number;
    jobsCount: number;
    opportunitiesCount: number;
  };
}

export function LandingPage({
  onGetStarted,
  onLogin,
  onExploreBusinesses,
  isAuthenticated,
  realStats,
}: LandingPageProps) {
  const [contactForm, setContactForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [contactError, setContactError] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    if (!contactForm.name.trim() || !contactForm.email.includes('@') || contactForm.message.trim().length < 10) {
      setContactError('Please enter your name, a valid email address, and a message of at least 10 characters.');
      return;
    }
    setContactSent(true);
    setContactForm({ name: '', email: '', subject: '', message: '' });
  };

  const displayStats = [
    {
      label: 'Local Businesses',
      value: realStats.businessesCount,
      detail: 'Live registered storefronts',
    },
    {
      label: 'Active Products',
      value: realStats.productsCount,
      detail: 'Indexed for INR price comparison',
    },
    {
      label: 'Open Job Vacancies',
      value: realStats.jobsCount,
      detail: 'Hiring across local teams',
    },
    {
      label: 'Investor Partnerships',
      value: realStats.opportunitiesCount,
      detail: 'Published deal opportunities',
    },
  ];

  const featureCards = [
    {
      num: '01. Business Management',
      icon: Building2,
      iconBg: 'bg-[#0F172A]',
      desc: 'Publish your storefront, manage product inventory and pricing, post job vacancies, review applicants, and connect with investors.',
      footer: 'Owner Dashboard · CRUD · BizTwin AI',
    },
    {
      num: '02. Customer Discovery',
      icon: Compass,
      iconBg: 'bg-[#4F46E5]',
      desc: 'Search local businesses by category and city, compare product prices side by side across vendors, and share verified reviews.',
      footer: 'Price Comparison · Maps · Reviews',
    },
    {
      num: '03. Investor Networking',
      icon: Handshake,
      iconBg: 'bg-[#5B21B6]',
      desc: 'Explore growing local enterprises, bookmark funding opportunities, request introductions, and message founders once connected.',
      footer: 'Deal Flow · Connection Requests · Chat',
    },
    {
      num: '04. Smart Job Opportunities',
      icon: Briefcase,
      iconBg: 'bg-[#1E1B4B]',
      desc: 'Build a structured career profile, inspect skill-matched job suggestions, submit applications, and track live hiring statuses.',
      footer: 'Skill Matching · Status Tracking',
    },
  ];

  const bizTwinCards = [
    {
      icon: BarChart3,
      title: 'INR Sales & Margin Analysis',
      desc: 'Daily, weekly, and monthly INR revenue breakdowns paired with top-performing SKU identification.',
    },
    {
      icon: TrendingUp,
      title: 'Customer Demand & Trends',
      desc: 'Tracks live customer product searches, views, and inquiries to spotlight what buyers want most.',
    },
    {
      icon: PackageSearch,
      title: 'Inventory Health',
      desc: 'Detects low-stock thresholds, restock quantities, and slow-moving stock automatically.',
    },
    {
      icon: LineChart,
      title: 'Actionable Strategy',
      desc: 'Highlights high-search-low-sales opportunities, winning SKUs, and expense-efficiency improvements.',
    },
  ];

  const howItWorks = [
    {
      step: 'Step 01',
      title: 'Choose Your Roles',
      desc: 'Register with one or multiple roles—Business Owner, Customer, Investor, or Job Seeker—and switch views anytime.',
    },
    {
      step: 'Step 02',
      title: 'Interact Across Roles',
      desc: 'Publish products and jobs, compare local prices, apply with skill matching, or send investor connection requests.',
    },
    {
      step: 'Step 03',
      title: 'Grow with BizTwin AI',
      desc: 'Enter sales, expense, and inventory data to run real trend forecasts and restocking guidance.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] overflow-x-clip">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0 transition-transform duration-150 hover:scale-[1.02]">
            <BrandLogo />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#about" className="nav-link-underline hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#features" className="nav-link-underline hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#biztwin" className="nav-link-underline hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              BizTwin AI
            </a>
            <a href="#how-it-works" className="nav-link-underline hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#contact" className="nav-link-underline hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!isAuthenticated && (
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={onLogin}
                className="hidden sm:inline-flex px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:text-[#4F46E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </motion.button>
            )}
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.15 }}
              onClick={onGetStarted}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E1B4B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Open Workspace' : 'Get Started'}
            </motion.button>
          </div>
        </div>
        {/* Scroll progress hairline */}
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
          className="h-[2px] bg-gradient-to-r from-[#4F46E5] via-[#7C3AED] to-[#0F172A]"
        />
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="text-xs font-medium tracking-wide text-[#5B21B6] mb-3"
              >
                Unified Business Networking &amp; Intelligence Ecosystem
              </motion.p>
              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.06, ease: EASE_OUT_EXPO }}
                className="font-display font-bold tracking-tight text-[#0F172A] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.1, textWrap: 'balance' }}
              >
                One Platform. Multiple Opportunities. Smarter Businesses.
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.14, ease: EASE_OUT_EXPO }}
                className="text-base md:text-lg text-slate-600 leading-relaxed mb-8 max-w-xl"
              >
                BIZCONNECT AI connects businesses, customers, investors, and job seekers through intelligent networking and AI-powered business insights.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="flex flex-wrap items-center gap-3"
              >
                <motion.button
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  onClick={onGetStarted}
                  className="group inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-[#0F172A] to-[#4F46E5] rounded-lg hover:shadow-lg hover:shadow-indigo-900/15 transition-shadow whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuthenticated ? 'Open Workspace' : 'Get Started'}
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </motion.button>
                {!isAuthenticated && (
                  <motion.button
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    onClick={onLogin}
                    className="px-5 py-3 text-sm font-semibold text-[#0F172A] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Login
                  </motion.button>
                )}
                <motion.button
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  onClick={onExploreBusinesses}
                  className="px-5 py-3 text-sm font-semibold text-[#5B21B6] bg-indigo-50/80 border border-indigo-200 rounded-lg hover:bg-indigo-100/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Businesses
                </motion.button>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1, ease: EASE_OUT_EXPO }}
              className="lg:col-span-6"
            >
              <div className="group h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                <SafeImage
                  src="/src/assets/images/hero_bizconnect_ecosystem_1797355250967.jpg"
                  alt="Business owners, investors, and partners collaborating in a modern hub"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  fallbackTitle="BIZCONNECT AI Hub"
                />
              </div>
            </motion.div>
          </div>

          {/* 4-Column Statistics Strip below hero */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10 pt-8 border-t border-slate-200">
            {displayStats.map((stat, idx) => (
              <Reveal key={stat.label} delay={idx * 0.06} y={14}>
                <motion.div
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="bg-white border border-slate-200 rounded-xl p-5 hover:border-indigo-200 hover:shadow-sm transition-colors h-full"
                >
                  <div className="flex items-baseline justify-between gap-2 mb-1">
                    <span className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
                      <AnimatedCounter value={stat.value} />
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-800">{stat.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{stat.detail}</p>
                </motion.div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Four Feature Cards */}
        <section id="features" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6">
            <Reveal className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-[#5B21B6] mb-2">Role-Integrated Ecosystem</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A]">
                Four connected workspaces running on a single shared platform
              </h2>
            </Reveal>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
              {featureCards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <Reveal key={card.num} delay={idx * 0.07} y={20} className="h-full">
                    <motion.div
                      whileHover={{ y: -4 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="group bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 flex flex-col justify-between h-full hover:bg-white hover:border-indigo-200 hover:shadow-md hover:shadow-slate-900/5 transition-colors"
                    >
                      <div>
                        <div
                          className={`w-10 h-10 rounded-lg ${card.iconBg} text-white flex items-center justify-center mb-5 transition-transform duration-200 group-hover:scale-110`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#0F172A] mb-2">
                          {card.num}
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <p className="text-xs text-slate-500 mt-5 pt-4 border-t border-slate-200">
                        {card.footer}
                      </p>
                    </motion.div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* BizTwin AI Section */}
        <section id="biztwin" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <Reveal y={22}>
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#312E81] text-white p-8 lg:p-12 border border-slate-800">
              {/* Subtle ambient compositor-only light pools */}
              <div
                aria-hidden="true"
                className="ambient-orb-a pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-indigo-500/20 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="ambient-orb-b pointer-events-none absolute -bottom-24 -left-16 w-80 h-80 rounded-full bg-violet-500/15 blur-3xl"
              />

              <div className="relative grid lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-6">
                  <p className="text-xs font-medium tracking-wide text-indigo-300 mb-3">
                    BizTwin AI Business Intelligence Module
                  </p>
                  <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight mb-4">
                    Turn daily sales, expenses, and stock logs into clear decisions
                  </h2>
                  <p className="text-sm md:text-base text-slate-200 leading-relaxed mb-6">
                    BizTwin AI ingests your actual INR sales, expenses, and inventory logs alongside live Customer Search &amp; View demand trends—never synthetic numbers—and delivers AI-assisted executive recommendations.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <motion.button
                      whileHover={{ y: -2, scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ duration: 0.15 }}
                      onClick={onGetStarted}
                      className="px-5 py-2.5 text-sm font-semibold text-[#0F172A] bg-white rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Launch BizTwin AI
                    </motion.button>
                  </div>
                </div>

                <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
                  {bizTwinCards.map((item, idx) => {
                    const Icon = item.icon;
                    return (
                      <Reveal key={item.title} delay={0.08 + idx * 0.06} y={14}>
                        <motion.div
                          whileHover={{ y: -3, backgroundColor: 'rgba(255,255,255,0.14)' }}
                          transition={{ duration: 0.18 }}
                          className="bg-white/10 border border-white/15 rounded-xl p-5 h-full"
                        >
                          <Icon className="w-5 h-5 text-indigo-300 mb-3" />
                          <h3 className="font-display font-semibold text-base mb-1">{item.title}</h3>
                          <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                        </motion.div>
                      </Reveal>
                    );
                  })}
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* About & How It Works */}
        <section id="about" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12">
            <Reveal className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#5B21B6] mb-2">About BIZCONNECT AI</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A] mb-4">
                Built to bridge local commerce, capital, and talent
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Small and mid-sized businesses often manage storefronts, hiring boards, investor outreach, and spreadsheets in disconnected tools. BIZCONNECT AI brings all four stakeholders into one real-time database.
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                When an owner updates product pricing or posts a job, customers and job seekers see it immediately—while investors evaluate verified business fundamentals and connect directly.
              </p>
            </Reveal>

            <div id="how-it-works" className="lg:col-span-7 grid sm:grid-cols-3 gap-6">
              {howItWorks.map((item, idx) => (
                <Reveal key={item.step} delay={idx * 0.08} y={18} className="h-full">
                  <motion.div
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.18 }}
                    className="border border-slate-200 rounded-xl p-5 bg-[#F8FAFC] h-full hover:bg-white hover:border-indigo-200 hover:shadow-sm transition-colors"
                  >
                    <span className="font-mono text-xs font-semibold text-[#5B21B6]">{item.step}</span>
                    <h3 className="font-display font-bold text-base text-[#0F172A] mt-2 mb-2">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                  </motion.div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Contact Section */}
        <section id="contact" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-start">
            <Reveal className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#5B21B6] mb-2">Contact Us</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A] mb-4">
                Questions about onboarding your local business network?
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Reach out to the BIZCONNECT AI ecosystem team for partnership inquiries, enterprise verification, or feedback.
              </p>
              <div className="space-y-3 text-sm text-slate-600">
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-[#4F46E5]" />
                  <span>support@bizconnect-ai.example</span>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-[#4F46E5]" />
                  <span>Bengaluru Commerce Innovation Hub, India</span>
                </div>
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#4F46E5]" />
                  <span>Verified Role-Based Access &amp; Private Data Isolation</span>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.1} className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 shadow-sm">
              <AnimatePresence mode="wait">
                {contactSent ? (
                  <motion.div
                    key="contact-sent"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                    className="py-8 text-center"
                  >
                    <motion.div
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: 0.08, type: 'spring', stiffness: 360, damping: 22 }}
                    >
                      <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
                    </motion.div>
                    <h3 className="font-display font-bold text-lg text-[#0F172A] mb-1">Inquiry Received</h3>
                    <p className="text-sm text-slate-600 mb-5">
                      Thank you for contacting BIZCONNECT AI. Our team will respond shortly.
                    </p>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={() => setContactSent(false)}
                      className="px-4 py-2 text-sm font-medium text-[#0F172A] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Send Another Message
                    </motion.button>
                  </motion.div>
                ) : (
                  <motion.form
                    key="contact-form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={handleContactSubmit}
                    className="space-y-4"
                  >
                    {contactError && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700"
                      >
                        {contactError}
                      </motion.div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
                        <input
                          type="text"
                          value={contactForm.name}
                          onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                          placeholder="Maya Lin"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4F46E5] transition-shadow"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
                        <input
                          type="email"
                          value={contactForm.email}
                          onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                          placeholder="maya@company.com"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4F46E5] transition-shadow"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Subject</label>
                      <input
                        type="text"
                        value={contactForm.subject}
                        onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                        placeholder="Business onboarding inquiry"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4F46E5] transition-shadow"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Message</label>
                      <textarea
                        rows={4}
                        value={contactForm.message}
                        onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                        placeholder="Tell us how we can support your business, investment, or hiring goals..."
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4F46E5] transition-shadow"
                        required
                      />
                    </div>
                    <motion.button
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      type="submit"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E1B4B] transition-colors cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      Send Message
                    </motion.button>
                  </motion.form>
                )}
              </AnimatePresence>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo />
          <div className="flex items-center gap-6 text-xs text-slate-500">
            <a href="#about" className="nav-link-underline hover:text-slate-900">About</a>
            <a href="#features" className="nav-link-underline hover:text-slate-900">Features</a>
            <a href="#biztwin" className="nav-link-underline hover:text-slate-900">BizTwin AI</a>
            <button onClick={onExploreBusinesses} className="nav-link-underline hover:text-slate-900 cursor-pointer">
              Explore Directory
            </button>
          </div>
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} BIZCONNECT AI</p>
        </div>
      </footer>
    </div>
  );
}

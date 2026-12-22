import type { CertificateItem } from '../types/index.ts';

export interface ProfileCompletionInput {
  fullName?: string;
  email?: string;
  mobile?: string;
  currentCity?: string;
  state?: string;
  preferredCity?: string;
  headline?: string;
  resumeSummary?: string;
  qualifications?: string;
  institutionName?: string;
  graduationYear?: string;
  experience?: string;
  preferredEmploymentType?: string;
  skills?: string[];
  nonTechnicalSkills?: string[];
  languages?: string[];
  photoUrl?: string;
  certificateItems?: CertificateItem[];
  certifications?: string;
}

export interface ProfileCompletionResult {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingSuggestions: string[];
}

export function computeProfileCompletion(input: ProfileCompletionInput): ProfileCompletionResult {
  const checks: { label: string; weight: number; done: boolean; suggestion: string }[] = [
    {
      label: 'Profile photo',
      weight: 12,
      done: Boolean(input.photoUrl?.trim()),
      suggestion: 'Upload a profile photograph.',
    },
    {
      label: 'Full name & contact',
      weight: 10,
      done: Boolean(input.fullName?.trim() && input.email?.trim() && input.mobile?.trim()),
      suggestion: 'Add your mobile number and email address.',
    },
    {
      label: 'Professional headline',
      weight: 8,
      done: Boolean(input.headline?.trim()),
      suggestion: 'Add a concise professional headline.',
    },
    {
      label: 'Location & preference',
      weight: 8,
      done: Boolean(input.currentCity?.trim() && (input.state?.trim() || input.preferredCity?.trim())),
      suggestion: 'Add your current city, state, and preferred job location.',
    },
    {
      label: 'Career summary',
      weight: 12,
      done: Boolean(input.resumeSummary?.trim() && input.resumeSummary.trim().length >= 15),
      suggestion: 'Complete your career summary / objective.',
    },
    {
      label: 'Educational details',
      weight: 12,
      done: Boolean(input.qualifications?.trim() && input.institutionName?.trim()),
      suggestion: 'Add educational details and college / institution name.',
    },
    {
      label: 'Work experience',
      weight: 8,
      done: Boolean(input.experience?.trim()),
      suggestion: 'Add your work experience or fresher status.',
    },
    {
      label: 'Professional skills',
      weight: 12,
      done: (input.skills?.filter(Boolean).length ?? 0) > 0 || (input.nonTechnicalSkills?.filter(Boolean).length ?? 0) > 0,
      suggestion: 'Add professional technical or non-technical skills.',
    },
    {
      label: 'Languages known',
      weight: 6,
      done: (input.languages?.filter(Boolean).length ?? 0) > 0,
      suggestion: 'Add languages you know.',
    },
    {
      label: 'Certificates',
      weight: 12,
      done: (input.certificateItems?.length ?? 0) > 0 || Boolean(input.certifications?.trim()),
      suggestion: 'Upload certificates (PDF or PNG/JPG).',
    },
  ];

  let earned = 0;
  let total = 0;
  let completedCount = 0;
  const missingSuggestions: string[] = [];

  for (const c of checks) {
    total += c.weight;
    if (c.done) {
      earned += c.weight;
      completedCount += 1;
    } else {
      missingSuggestions.push(c.suggestion);
    }
  }

  return {
    percent: total > 0 ? Math.round((earned / total) * 100) : 0,
    completedCount,
    totalCount: checks.length,
    missingSuggestions,
  };
}

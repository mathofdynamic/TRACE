import { redirect } from 'next/navigation';

/** Kept for sign-ins that still return here; there is nothing left to set up first. */
export default function OnboardingPage() {
  redirect('/app');
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import LegacyOnboarding from './LegacyOnboarding';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { createClient } from '@/lib/supabase/client';
import { ONBOARDING_COMPLETE_KEY } from '@/lib/onboarding';

export default function WelcomeRouteGate() {
  const router = useRouter();
  const [canShowWelcome, setCanShowWelcome] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const checkAccess = async () => {
      const isComplete = localStorage.getItem(ONBOARDING_COMPLETE_KEY) === 'true';
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!isMounted) return;
      if (isComplete || user) {
        router.replace('/');
        return;
      }

      setCanShowWelcome(true);
    };

    void checkAccess();
    return () => { isMounted = false; };
  }, [router]);

  if (!canShowWelcome) {
    return <LoadingScreen category="ClinicQ" headline="Welcome to ClinicQ..." subtext="Getting your workspace ready." progress={20} step="Starting ClinicQ" />;
  }

  return <LegacyOnboarding />;
}

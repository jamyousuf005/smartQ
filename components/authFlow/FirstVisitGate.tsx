'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import StartPage from './StartPage';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { createClient } from '@/lib/supabase/client';
import { ONBOARDING_COMPLETE_KEY } from '@/lib/onboarding';

export default function FirstVisitGate() {
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const checkFirstVisit = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!isMounted) return;

      if (!user && localStorage.getItem(ONBOARDING_COMPLETE_KEY) !== 'true') {
        router.replace('/welcome');
        return;
      }

      setIsReady(true);
    };

    void checkFirstVisit();
    return () => { isMounted = false; };
  }, [router]);

  if (!isReady) {
    return <LoadingScreen category="ClinicQ" headline="Welcome to ClinicQ..." subtext="Getting your workspace ready." progress={20} step="Starting ClinicQ" />;
  }

  return <StartPage />;
}

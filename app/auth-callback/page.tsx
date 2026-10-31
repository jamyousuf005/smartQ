'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

interface LoadingState {
  category: string;
  headline: string;
  subtext: string;
  progress: number;
  step: string;
}

export default function AuthCallback() {
  const supabase = createClient();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const [loadingState, setLoadingState] = useState<LoadingState>({
    category: "Session Security",
    headline: "Verifying Authentication...",
    subtext: "Validating cryptographic session and user credentials.",
    progress: 20,
    step: "Step 1 of 4: Session Handshake",
  });

  useEffect(() => {
    // Check if error or demo mode was passed in URL
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlError = params.get('error');
      if (urlError === 'role_mismatch') {
        setError('Role Mismatch: Your account is registered under a different role. Please sign in via the appropriate portal.');
        return;
      } else if (urlError === 'sync_failed') {
        setError('Database Sync Failed: Could not find or synchronize your profile in the database. Please try signing in again.');
        return;
      } else if (urlError) {
        setError(urlError);
        return;
      }
    }

    const setupAccount = async () => {
      let attempts = 0;
      while (attempts < 5) {
        try {
          // Event 1: Supabase Session & Token Check
          setLoadingState({
            category: "Supabase Authentication",
            headline: "Verifying ClinicQ Session...",
            subtext: "Validating JWT security token and Supabase Auth session credentials.",
            progress: 25,
            step: "Step 1 of 4: Supabase Session Handshake",
          });

          const { data: { session }, error: sessionError } = await supabase.auth.getSession();
          const { data: { user }, error: userError } = await supabase.auth.getUser();

          if (sessionError || userError || !user || !session) {
            router.push('/');
            return;
          }

          // In Development: Print the JWT token to the Next.js server terminal for Swagger testing
          if (process.env.NODE_ENV !== 'production') {
            try {
              await fetch('/api/dev/log-token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: session.access_token, email: user.email })
              });
            } catch (e) {}
          }

          // Event 2: Fetching User Record from Supabase 'profiles' table
          setLoadingState({
            category: "PostgreSQL Database Sync",
            headline: attempts === 0 
              ? "Querying User Profile & Clinic..." 
              : `Awaiting Profile Trigger (Attempt ${attempts + 1} of 5)...`,
            subtext: user.email 
              ? `Looking up profile for ${user.email} in Supabase profiles table.`
              : "Fetching user record and clinic association from PostgreSQL.",
            progress: 45 + (attempts * 7),
            step: "Step 2 of 4: Profiles Table Lookup",
          });

          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single();

          if (profileError || !profile) {
            attempts++;
            if (attempts >= 5) {
              await supabase.auth.signOut();
              setError('Unable to load your profile from the database. Please verify your credentials or try logging in again.');
              return;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
          }

          let role = profile.role;
          const selectedRole = localStorage.getItem('selectedRole');

          // If a new user signs up on the Web Admin portal via Google, promote them
          if (selectedRole === 'admin' && role === 'patient' && !profile.clinic_id) {
            setLoadingState({
              category: "Role-Based Access Control",
              headline: "Configuring Administrator Privileges...",
              subtext: "Elevating account privileges for clinic management.",
              progress: 70,
              step: "Step 3 of 4: Promoting Role",
            });

            const { error: updateError } = await supabase
              .from('profiles')
              .update({ role: 'admin' })
              .eq('id', user.id);

            if (!updateError) {
              role = 'admin';
            }
          }

          // Event 3: Authorize permissions
          setLoadingState({
            category: "Role-Based Access Control",
            headline: role === 'admin' ? "Authorizing Clinic Administrator..." : "Authorizing Patient Portal Access...",
            subtext: role === 'admin'
              ? "Checking clinic administration privileges and roster access."
              : "Configuring patient token queue and appointment privileges.",
            progress: 85,
            step: "Step 3 of 4: Role Assignment & Verification",
          });

          // Strict Security Check: If a registered user tries to log in under a different portal role, block access
          if (selectedRole && role !== selectedRole) {
            localStorage.removeItem('selectedRole');
            await supabase.auth.signOut();
            setError('Access Denied: Your account role does not match this portal.');
            return;
          }

          localStorage.setItem('userRole', role);
          localStorage.removeItem('selectedRole');

          // Event 4: Dispatch to Destination
          setLoadingState({
            category: "ClinicQ Live Routing",
            headline: role === 'admin' 
              ? "Launching Admin Queue Dashboard..." 
              : "Opening Patient Queue Portal...",
            subtext: role === 'admin'
              ? "Initializing live queue manager and real-time WebSocket connection."
              : "Preparing appointment booking and live token tracker.",
            progress: 100,
            step: "Step 4 of 4: Launching Dashboard",
          });

          // Small natural pause so the user sees the completed state before transition
          await new Promise(resolve => setTimeout(resolve, 350));

          if (role === 'admin') {
            router.push('/admin/dashboard');
          } else {
            router.push('/patient/home');
          }
          return;
        } catch (err: any) {
          await supabase.auth.signOut();
          setError(err?.message || 'Something went wrong while setting up your account.');
          return;
        }
      }
    };

    setupAccount();
  }, [router]);

  return (
    <LoadingScreen
      category={loadingState.category}
      headline={loadingState.headline}
      subtext={loadingState.subtext}
      progress={loadingState.progress}
      step={loadingState.step}
      error={error}
      onRetry={() => {
        window.location.href = '/';
      }}
    />
  );
}

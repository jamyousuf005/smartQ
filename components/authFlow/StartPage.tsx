'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import CustomSignUp from './CustomSignUp';
import CustomSignIn from './CustomSignIn';
import CustomForgotPassword from './CustomForgotPassword';

// Types
type FlowStep = 'sign-in' | 'sign-up' | 'forgot-password';

// Component: StartPage (Main Orchestrator)
export default function StartPage() {
  const router = useRouter();
  const supabase = createClient();
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsLoaded(true);
      if (user) setIsSignedIn(true);
    });
  }, [supabase]);

  const [step, setStep] = useState<FlowStep>('sign-in');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const stepParam = params.get('step') as FlowStep;
      const errorParam = params.get('error');

      if (stepParam && ['sign-in', 'sign-up', 'forgot-password'].includes(stepParam)) {
        setStep(stepParam);
      }

      if (errorParam === 'role_mismatch') {
        setAuthError('Please use a different email for admin access, or contact an administrator to upgrade your role.');
      } else if (errorParam === 'sync_failed') {
        setAuthError('Something went wrong while setting up your account. Please try again.');
      }

      // Clean URL params after reading
      if (stepParam || errorParam) {
        window.history.replaceState({}, '', '/');
      }
    }
  }, []);

  // Handle redirect if already signed in
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.push('/auth-callback');
    }
  }, [isLoaded, isSignedIn, router]);

  if (!isLoaded || isSignedIn) {
    return (
      <LoadingScreen
        category="ClinicQ Portal"
        headline={isSignedIn ? "Resuming Your Active Session..." : "Connecting to ClinicQ..."}
        subtext={isSignedIn ? "Routing you directly to your clinic dashboard." : "Initializing secure connection."}
        progress={isSignedIn ? 85 : 45}
        step={isSignedIn ? "Step 2 of 2: Directing to Dashboard" : "Step 1 of 2: Session Handshake"}
      />
    );
  }

  // Render current step
  switch (step) {
    case 'sign-up':
      return (
        <AuthSplitLayout>
          <CustomSignUp
            asCard
            onSignInClick={() => setStep('sign-in')}
            onBack={() => setStep('sign-in')}
          />
        </AuthSplitLayout>
      );
    case 'forgot-password':
      return <CustomForgotPassword onBack={() => setStep('sign-in')} />;
    case 'sign-in':
    default:
      return (
        <AuthSplitLayout>
          <CustomSignIn
            asCard
            onSignUpClick={() => setStep('sign-up')}
            onForgotPasswordClick={() => setStep('forgot-password')}
          />
        </AuthSplitLayout>
      );
  }
}

// ----------------------------------------------------------------------
// Sub-components: Shared Split Layout
// ----------------------------------------------------------------------

function AuthSplitLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-white">
      {/* Left Column: Full-height 3D Clinic Illustration */}
      <div className="hidden md:block md:w-1/2 h-full relative overflow-hidden bg-slate-900 border-r border-gray-100">
        <img
          src="/clinicq-reception.jpg"
          alt="ClinicQ Receptionist at Clinic Desk"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      </div>

      {/* Right Column: Dynamic Auth Form (Sign In / Create Account) */}
      <div className="w-full md:w-1/2 h-full bg-gradient-to-br from-teal-50/70 via-cyan-50/50 to-emerald-50/60 px-6 py-5 sm:px-10 sm:py-6 lg:px-16 lg:py-8 flex flex-col justify-between overflow-hidden relative">
        {/* Soft background ambient blur circles for modern depth */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-teal-200/30 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-cyan-200/25 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

        <div className="relative z-10" />

        {/* Center Auth Content */}
        <div className="w-full max-w-md mx-auto my-auto relative z-10">
          {children}
        </div>

        {/* Footer info */}
        <div className="text-center text-xs text-slate-500 pt-2 border-t border-teal-200/50 shrink-0 relative z-10">
          Need assistance? Contact{' '}
          <span className="text-teal-700 font-semibold">ClinicQ Support</span>
        </div>
      </div>
    </div>
  );
}

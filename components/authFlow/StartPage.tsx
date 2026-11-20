'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { Button } from '@/components/ui/button';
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
  const [verifyState, setVerifyState] = useState<{ isPending: boolean; changeEmail: () => void }>({
    isPending: false,
    changeEmail: () => {},
  });

  // Navigate to step and synchronize URL with browser history
  const navigateToStep = (newStep: FlowStep) => {
    setStep(newStep);
    if (typeof window !== 'undefined') {
      const url = newStep === 'sign-in' ? '/' : `/?step=${newStep}`;
      window.history.pushState({ step: newStep }, '', url);
    }
  };

  // Sync initial URL and listen for browser Back/Forward arrow clicks (popstate)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const readUrlStep = () => {
        const params = new URLSearchParams(window.location.search);
        const stepParam = params.get('step') as FlowStep;
        if (stepParam && ['sign-in', 'sign-up', 'forgot-password'].includes(stepParam)) {
          setStep(stepParam);
        } else {
          setStep('sign-in');
        }
      };

      // Read step on initial mount / refresh
      readUrlStep();

      const errorParam = new URLSearchParams(window.location.search).get('error');
      if (errorParam === 'role_mismatch') {
        setAuthError('Please use a different email for admin access, or contact an administrator to upgrade your role.');
      } else if (errorParam === 'sync_failed') {
        setAuthError('Something went wrong while setting up your account. Please try again.');
      }

      // Handle browser back/forward buttons
      const handlePopState = () => {
        readUrlStep();
      };

      window.addEventListener('popstate', handlePopState);
      return () => window.removeEventListener('popstate', handlePopState);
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
        <AuthSplitLayout
          imageSrc="/clinicq-signup.webp"
          imageAlt="ClinicQ Receptionist Welcoming Patients"
          onBack={verifyState.isPending ? verifyState.changeEmail : undefined}
          backLabel={verifyState.isPending ? "Change email" : undefined}
        >
          <CustomSignUp
            asCard
            onSignInClick={() => navigateToStep('sign-in')}
            onBack={() => navigateToStep('sign-in')}
            onPendingVerificationChange={(pending, changeEmailHandler) => {
              setVerifyState({ isPending: pending, changeEmail: changeEmailHandler });
            }}
          />
        </AuthSplitLayout>
      );
    case 'forgot-password':
      return (
        <AuthSplitLayout
          imageSrc="/clinicq-forgot-password.webp"
          imageAlt="ClinicQ Receptionist - Forgot Password Help"
          onBack={() => navigateToStep('sign-in')}
        >
          <CustomForgotPassword asCard onBack={() => navigateToStep('sign-in')} />
        </AuthSplitLayout>
      );
    case 'sign-in':
    default:
      return (
        <AuthSplitLayout imageSrc="/clinicq-signin.webp" imageAlt="ClinicQ Receptionist at Clinic Desk">
          <CustomSignIn
            asCard
            onSignUpClick={() => navigateToStep('sign-up')}
            onForgotPasswordClick={() => navigateToStep('forgot-password')}
          />
        </AuthSplitLayout>
      );
  }
}

// ----------------------------------------------------------------------
// Sub-components: Shared Split Layout
// ----------------------------------------------------------------------

function AuthSplitLayout({
  children,
  imageSrc,
  imageAlt,
  onBack,
  backLabel = "Back to Sign In",
}: {
  children: React.ReactNode;
  imageSrc: string;
  imageAlt: string;
  onBack?: () => void;
  backLabel?: string;
}) {
  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-white">
      {/* Left Column: Full-height 3D Clinic Illustration */}
      <div className="hidden md:block md:w-1/2 h-full relative overflow-hidden bg-white border-r border-gray-100">
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          sizes="(max-width: 768px) 0vw, 50vw"
          className="object-cover object-top"
          loading="eager"
        />
      </div>

      {/* Right Column: Dynamic Auth Form (Sign In / Create Account) */}
      <div className="w-full md:w-1/2 h-full bg-white px-6 py-5 sm:px-10 sm:py-6 lg:px-16 lg:py-8 flex flex-col justify-between overflow-hidden relative">
        {/* Top Header Row: Sits right in the seam between image and right panel */}
        <div className="relative z-10 h-7 flex items-center">
          {onBack && (
            <Button
              variant="link"
              type="button"
              onClick={onBack}
              className="text-xs text-teal-600 hover:text-teal-700 font-semibold px-0 h-auto inline-flex items-center cursor-pointer group"
            >
              <span className="p-1.5 rounded-lg group-hover:bg-teal-50 mr-1 text-teal-600 transition-colors">
                ←
              </span>
              {backLabel}
            </Button>
          )}
        </div>

        {/* Center Auth Content */}
        <div className="w-full max-w-md mx-auto my-auto relative z-10">
          {children}
        </div>

        {/* Footer info */}
        <div className="text-center text-xs text-slate-400 pt-2 border-t border-gray-100 shrink-0 relative z-10">
          Need assistance? Contact{' '}
          <span className="text-teal-600 font-semibold">ClinicQ Support</span>
        </div>
      </div>
    </div>
  );
}

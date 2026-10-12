'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

export default function AuthCallback() {
  const supabase = createClient();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const setupAccount = async () => {
      let attempts = 0;
      while (attempts < 5) {
        try {
          const { data: { session }, error: sessionError } = await supabase.auth.getSession();
          const { data: { user }, error: userError } = await supabase.auth.getUser();
          
          if (sessionError || userError || !user || !session) {
            router.push('/');
            return;
          }

          // In Development: Print the JWT token to the Next.js server terminal for Swagger testing
          try {
            await fetch('/api/dev/log-token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: session.access_token, email: user.email })
            });
          } catch (e) {}

          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single();

          if (profileError || !profile) {
            if (profileError?.code === 'PGRST116') {
              // The trigger failed to create the profile, or the profile was deleted manually.
              // Instead of looping, we must clear the broken session immediately.
              await supabase.auth.signOut();
              router.push('/?error=sync_failed');
              return;
            }
            attempts++;
            if (attempts >= 5) {
              await supabase.auth.signOut();
              router.push('/?error=sync_failed');
              return;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
          }

          let role = profile.role;
          const selectedRole = localStorage.getItem('selectedRole');

          // If a new user signs up on the Web Admin portal via Google (which defaults to 'patient' in the DB),
          // safely promote them to 'admin' as long as they don't already belong to another clinic.
          if (selectedRole === 'admin' && role === 'patient' && !profile.clinic_id) {
            const { error: updateError } = await supabase
              .from('profiles')
              .update({ role: 'admin' })
              .eq('id', user.id);

            if (!updateError) {
              role = 'admin';
            }
          }

          // Strict Security Check: If a registered user tries to log in under a different portal role, block access
          if (selectedRole && role !== selectedRole) {
            localStorage.removeItem('selectedRole');
            await supabase.auth.signOut();
            router.push('/?error=role_mismatch');
            return;
          }

          localStorage.setItem('userRole', role);
          localStorage.removeItem('selectedRole');

          if (role === 'admin') {
            router.push('/admin/dashboard');
          } else {
            router.push('/patient/home');
          }
          return;
        } catch (err: any) {
          await supabase.auth.signOut();
          router.push('/?error=sync_failed');
          return;
        }
      }
    };

    setupAccount();
  }, [router]); // Removed supabase to prevent re-renders triggering effect

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Something went wrong</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={() => window.location.href = '/'}
            className="w-full py-3 bg-teal-600 text-white rounded-xl font-medium hover:bg-teal-700 transition-colors"
          >
            Go Back Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center space-y-4">
        <div className="w-12 h-12 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-gray-600 font-medium">Setting up your account...</p>
        <p className="text-gray-400 text-sm">This may take a moment</p>
      </div>
    </div>
  );
}

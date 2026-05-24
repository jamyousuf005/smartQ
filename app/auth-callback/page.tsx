'use client';

import { useEffect, useState } from 'react';
import { useUser, useClerk } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';

export default function AuthCallback() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded) {
      console.log('[AUTH-CALLBACK] Waiting for user data to load...');
      return;
    }

    if (!isSignedIn || !user) {
      console.log('[AUTH-CALLBACK] User not signed in, redirecting to home');
      router.push('/');
      return;
    }

    console.log('[AUTH-CALLBACK] User loaded:', { 
      id: user.id, 
      email: user.primaryEmailAddress?.emailAddress,
      firstName: user.firstName,
      lastName: user.lastName
    });

    const syncUser = async () => {
      try {
        // Retrieve temporary role from local storage. 
        // Default to "patient" if somehow it is not set (fallback).
        const selectedRole = localStorage.getItem('selectedRole') || 'patient';
        console.log('[AUTH-CALLBACK] Selected role from localStorage:', selectedRole);
        
        const userData = {
          clerkId: user.id,
          name: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'User',
          email: user.primaryEmailAddress?.emailAddress,
          role: selectedRole,
        };
        
        console.log('[AUTH-CALLBACK] Syncing user data:', { ...userData, clerkId: userData.clerkId.slice(0, 8) + '...' });
        
        const response = await fetch('/api/user/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(userData),
        });

        const data = await response.json();
        console.log('[AUTH-CALLBACK] Sync response:', { status: response.status, success: data.success, role: data.user?.role });

        // Handle role mismatch (existing patient trying to access as admin)
        if (response.status === 403 && data.error === 'ROLE_MISMATCH') {
          console.warn('[AUTH-CALLBACK] Role mismatch detected:', data.message);
          setError('Role mismatch: This account is registered as a patient. Please use a different email for admin access.');
          await signOut();
          localStorage.removeItem('selectedRole');
          window.location.href = '/?step=admin-auth-landing&error=role_mismatch';
          return;
        }

        if (data.success && data.user) {
          const role = data.user.role;
          console.log('[AUTH-CALLBACK] User synced successfully with role:', role);

          // Store the actual role from DB as source of truth
          localStorage.setItem('userRole', role);
          localStorage.removeItem('selectedRole'); // Clean up temp role

          if (role === 'admin') {
            console.log('[AUTH-CALLBACK] Redirecting to admin dashboard');
            router.push('/admin/dashboard');
          } else {
            console.log('[AUTH-CALLBACK] Redirecting to patient home');
            router.push('/patient/home');
          }
        } else {
          console.error('[AUTH-CALLBACK] Failed to sync user:', data.error, data.details);
          setError(data.error || 'Failed to sync user');
          await signOut();
          localStorage.removeItem('selectedRole');
          window.location.href = '/?step=auth-landing&error=sync_failed';
        }
      } catch (error: any) {
        console.error('[AUTH-CALLBACK] Error in auth callback:', error);
        setError(error.message || 'Unknown error occurred');
        await signOut();
        localStorage.removeItem('selectedRole');
        window.location.href = '/?step=auth-landing&error=sync_failed';
      }
    };

    syncUser();
  }, [isLoaded, isSignedIn, user, router, signOut]);

  // Show error state if something went wrong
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

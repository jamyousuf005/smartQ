'use client';

import { useEffect } from 'react';
import { useUser, useClerk } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';

export default function AuthCallback() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn || !user) {
      router.push('/');
      return;
    }

    const syncUser = async () => {
      try {
        // Retrieve temporary role from local storage. 
        // Default to "patient" if somehow it is not set (fallback).
        const selectedRole = localStorage.getItem('selectedRole') || 'patient';
        
        const response = await fetch('/api/user/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            clerkId: user.id,
            name: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'User',
            email: user.primaryEmailAddress?.emailAddress,
            role: selectedRole,
          }),
        });

        const data = await response.json();

        if (data.success && data.user) {
          const role = data.user.role;

          // If a patient tries to sign in as a receptionist using Google (or any provider)
          if (selectedRole === 'admin' && role === 'patient') {
            await signOut();
            window.location.href = '/?step=auth-landing';
            return;
          }

          // After successful sync, we could update the role in localStorage to persist 
          // the source of truth if we want, or just redirect based on what the DB returned
          localStorage.setItem('userRole', role); // Use this for fast route guard

          if (role === 'admin') {
            router.push('/admin/dashboard');
          } else {
            router.push('/patient/home');
          }
        } else {
          console.error('Failed to sync user:', data.error);
          await signOut();
          window.location.href = '/?step=auth-landing';
        }
      } catch (error) {
        console.error('Error in auth callback:', error);
        await signOut();
        window.location.href = '/?step=auth-landing';
      }
    };

    syncUser();
  }, [isLoaded, isSignedIn, user, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center space-y-4">
        <div className="w-12 h-12 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-gray-600 font-medium">Setting up your account...</p>
      </div>
    </div>
  );
}

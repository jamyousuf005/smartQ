"use client";

import { useState, useEffect } from "react";
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Shield, ArrowLeft } from 'lucide-react';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { useSignUp } from "@clerk/nextjs";

export default function CustomVerify({ email, code, setCode, onVerify, error, loading, onChangeEmail }: any) {
  const { isLoaded, signUp } = useSignUp();
  const [timer, setTimer] = useState(59);
  const [canResend, setCanResend] = useState(false);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
      return () => clearInterval(interval);
    } else {
      setCanResend(true);
    }
  }, [timer]);

  const handleResend = async () => {
    if (!isLoaded || !signUp) return;
    try {
      console.log('[RESEND] Requesting new verification code...');
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      console.log('[RESEND] New code sent successfully');
      setTimer(59);
      setCanResend(false);
      setCode('');
      // Clear any previous errors
    } catch (err: any) {
      console.error('[RESEND] Error resending code:', err);
      const errorMessage = err.errors?.[0]?.message || 'Failed to resend code. Please try again.';
      alert(errorMessage);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        {/* Icon */}
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center shadow-lg">
            <Shield className="w-8 h-8 text-white" />
          </div>
        </div>

        {/* Heading */}
        <div className="text-center mb-8">
          <h1 className="text-2xl text-gray-900 mb-2">
            Verify your email
          </h1>
          <p className="text-gray-600">
            We've sent a 6-digit code to<br />
            <span className="font-medium text-gray-900">{email}</span>
          </p>
        </div>

        {/* OTP Input */}
        <div className="bg-white rounded-3xl shadow-xl p-8">
          <form onSubmit={onVerify} className="flex flex-col items-center space-y-6">
            <InputOTP
              maxLength={6}
              value={code}
              onChange={(value) => {
                console.log('[OTP] Code changed:', value);
                setCode(value);
              }}
              onComplete={(value) => {
                console.log('[OTP] Code complete:', value);
              }}
            >
              <InputOTPGroup className="gap-2">
                <InputOTPSlot index={0} className="w-12 h-12 text-lg border rounded-md" />
                <InputOTPSlot index={1} className="w-12 h-12 text-lg border rounded-md" />
                <InputOTPSlot index={2} className="w-12 h-12 text-lg border rounded-md" />
                <InputOTPSlot index={3} className="w-12 h-12 text-lg border rounded-md" />
                <InputOTPSlot index={4} className="w-12 h-12 text-lg border rounded-md" />
                <InputOTPSlot index={5} className="w-12 h-12 text-lg border rounded-md" />
              </InputOTPGroup>
            </InputOTP>
            
            {/* Debug: Show current code value */}
            {process.env.NODE_ENV === 'development' && (
              <p className="text-xs text-gray-400">Debug: Code entered: {code || 'none'}</p>
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg w-full">
                <p className="text-sm text-red-600 text-center font-medium">{error}</p>
                <p className="text-xs text-red-500 text-center mt-1">
                  Make sure you entered the 6-digit code from your email correctly.
                </p>
              </div>
            )}

            {/* Timer / Resend */}
            <div className="text-sm text-gray-600">
              {canResend ? (
                <Button
                  variant="link"
                  type="button"
                  onClick={handleResend}
                  className="text-teal-600 hover:text-teal-700 font-medium px-1 h-auto"
                >
                  Resend code
                </Button>
              ) : (
                <span>
                  Resend code in{' '}
                  <span className="font-medium">0:{timer.toString().padStart(2, '0')}</span>
                </span>
              )}
            </div>

            {/* Verify button */}
            <div className="space-y-3 w-full">
              <Button
                type="submit"
                disabled={code.length !== 6 || loading}
                className="w-full h-12 bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Verify'}
              </Button>

              {/* Change email */}
              <Button
                type="button"
                variant="ghost"
                onClick={onChangeEmail}
                className="w-full"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Change email
              </Button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

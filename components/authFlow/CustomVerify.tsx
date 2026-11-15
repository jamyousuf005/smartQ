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
import { createClient } from '@/lib/supabase/client';

export default function CustomVerify({
  email,
  code,
  setCode,
  onVerify,
  error,
  loading,
  onChangeEmail,
  asCard = false
}: any) {
  const supabase = createClient();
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
    try {
      console.log('[RESEND] Requesting new verification code...');
      await supabase.auth.resend({
        type: 'signup',
        email
      });
      console.log('[RESEND] New code sent successfully');
      setTimer(59);
      setCanResend(false);
      setCode('');
    } catch (err: any) {
      console.error('[RESEND] Error resending code:', err);
      alert(err.message || 'Failed to resend code. Please try again.');
    }
  };

  const formContent = (
    <div className={asCard ? "w-full max-w-sm mx-auto" : "bg-white rounded-3xl shadow-xl p-8"}>
      {/* Back / Change email button when NOT embedded asCard in split layout */}
      {!asCard && onChangeEmail && (
        <button
          type="button"
          onClick={onChangeEmail}
          className="inline-flex items-center text-xs font-medium text-gray-500 hover:text-teal-600 transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Change email
        </button>
      )}

      {/* Heading */}
      <div className="mb-6 text-center md:text-left">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
          Verify your email
        </h1>
        <p className="text-xs sm:text-sm text-gray-500">
          We&apos;ve sent a 6-digit confirmation code to <span className="font-semibold text-gray-800">{email}</span>
        </p>
      </div>

      <form onSubmit={onVerify} className="flex flex-col items-center space-y-5">
        <InputOTP
          maxLength={6}
          value={code}
          onChange={(value) => {
            setCode(value);
          }}
        >
          <InputOTPGroup className="gap-2">
            <InputOTPSlot index={0} className="w-10 h-11 text-base border rounded-lg" />
            <InputOTPSlot index={1} className="w-10 h-11 text-base border rounded-lg" />
            <InputOTPSlot index={2} className="w-10 h-11 text-base border rounded-lg" />
            <InputOTPSlot index={3} className="w-10 h-11 text-base border rounded-lg" />
            <InputOTPSlot index={4} className="w-10 h-11 text-base border rounded-lg" />
            <InputOTPSlot index={5} className="w-10 h-11 text-base border rounded-lg" />
          </InputOTPGroup>
        </InputOTP>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl w-full">
            <p className="text-xs text-red-600 text-center font-medium">{error}</p>
          </div>
        )}

        {/* Timer / Resend */}
        <div className="text-xs text-gray-500">
          {canResend ? (
            <Button
              variant="link"
              type="button"
              onClick={handleResend}
              className="text-teal-600 hover:text-teal-700 font-semibold px-1 h-auto text-xs"
            >
              Resend code
            </Button>
          ) : (
            <span>
              Resend code in{' '}
              <span className="font-semibold text-gray-700">0:{timer.toString().padStart(2, '0')}</span>
            </span>
          )}
        </div>

        {/* Verify button */}
        <div className="w-full">
          <Button
            type="submit"
            disabled={code.length !== 6 || loading}
            className="w-full h-11 bg-teal-500 hover:bg-teal-600 text-white rounded-xl shadow-md font-medium text-sm transition-all"
          >
            {loading ? 'Verifying...' : 'Verify Email'}
          </Button>
        </div>
      </form>
    </div>
  );

  if (asCard) {
    return formContent;
  }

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
            We&apos;ve sent a 6-digit code to<br />
            <span className="font-medium text-gray-900">{email}</span>
          </p>
        </div>

        {/* OTP Input Card */}
        {formContent}
      </motion.div>
    </div>
  );
}

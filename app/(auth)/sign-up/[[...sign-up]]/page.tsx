"use client";

import CustomSignUp from "@/components/authFlow/CustomSignUp";
import { useRouter } from "next/navigation";

export default function SignUpPage() {
    const router = useRouter();
    return (
        <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black p-4">
            <CustomSignUp onBack={() => router.back()} />
        </div>
    );
}

"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  
  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-5 text-white/90" />,
        info: <InfoIcon className="size-5 text-white/90" />,
        warning: <TriangleAlertIcon className="size-5 text-white/90" />,
        error: <OctagonXIcon className="size-5 text-white/90" />,
        loading: <Loader2Icon className="size-5 animate-spin text-teal-500" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-white dark:group-[.toaster]:bg-slate-950 group-[.toaster]:text-slate-900 dark:group-[.toaster]:text-slate-50 group-[.toaster]:border-slate-100 dark:group-[.toaster]:border-slate-800 shadow-xl font-sans rounded-xl overflow-hidden",
          description: "group-[.toast]:text-white/80 text-sm font-medium",
          title: "font-semibold text-base",
          actionButton:
            "group-[.toast]:bg-white group-[.toast]:text-slate-900 font-semibold rounded-lg",
          cancelButton:
            "group-[.toast]:bg-white/10 group-[.toast]:text-white hover:group-[.toast]:bg-white/20 transition-colors",
          error: "!bg-gradient-to-br !from-red-500 !to-rose-600 !text-white !border-0 !shadow-lg !shadow-red-500/25",
          success: "!bg-gradient-to-br !from-teal-500 !to-emerald-600 !text-white !border-0 !shadow-lg !shadow-teal-500/25",
          warning: "!bg-gradient-to-br !from-amber-400 !to-orange-500 !text-white !border-0 !shadow-lg !shadow-orange-500/25",
          info: "!bg-gradient-to-br !from-blue-500 !to-indigo-600 !text-white !border-0 !shadow-lg !shadow-blue-500/25",
        },
      }}
      //
      {...props}
    />
  )
}

export { Toaster}

"use client";

import React from "react";
import { CreditCard, Banknote, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type PaymentMethodOption = "Razorpay" | "COD";

interface PaymentMethodSelectorProps {
  value: PaymentMethodOption;
  onChange: (value: PaymentMethodOption) => void;
  totalAmount?: number;
  compact?: boolean;
  className?: string;
}

export function PaymentMethodSelector({
  value,
  onChange,
  compact = false,
  className,
}: PaymentMethodSelectorProps) {
  const options: Array<{
    id: PaymentMethodOption;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "Razorpay",
      title: "Pay Online",
      subtitle: "UPI, Cards, NetBanking & Wallets",
      icon: <CreditCard className="w-4 h-4 shrink-0" />,
    },
    {
      id: "COD",
      title: "Cash on Delivery",
      subtitle: "Pay with cash or UPI at your doorstep",
      icon: <Banknote className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className={cn("w-full space-y-2", className)}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
        Payment Method
      </p>
      <div className={cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2")}>
        {options.map((opt) => {
          const isSelected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-xl border-2 text-left transition-all",
                compact ? "p-2.5" : "p-3",
                isSelected
                  ? "border-black bg-gray-50 shadow-sm"
                  : "border-gray-200 bg-white hover:border-gray-400"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    "p-1.5 rounded-lg shrink-0",
                    isSelected ? "bg-black text-white" : "bg-gray-100 text-gray-600"
                  )}
                >
                  {opt.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 truncate">{opt.title}</div>
                  {!compact && (
                    <div className="text-[10px] text-gray-500 truncate">{opt.subtitle}</div>
                  )}
                </div>
              </div>
              {isSelected && (
                <div className="h-4 w-4 rounded-full bg-black text-white flex items-center justify-center shrink-0">
                  <Check className="w-2.5 h-2.5" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}


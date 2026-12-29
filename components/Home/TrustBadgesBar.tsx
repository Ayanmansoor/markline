"use client";

import React from "react";
import { Lock, Truck, IndianRupee, Wallet } from "lucide-react";
import { useConfiguration } from "@/Contexts/Configuration.context";
import { describeDeliveryRule, getCodFee, isCodEnabled } from "@/lib/pricing";

export default function TrustBadgesBar() {
  const { configuration } = useConfiguration();

  // Fixed charge or slabs, from the CMS
  const freeDeliverySubtitle = describeDeliveryRule(configuration);
  const codFee = getCodFee(configuration);

  const items = [
    {
      icon: Lock,
      title: "Secure Checkout",
      subtitle: "100% Safe & Secure",
    },
    {
      icon: Truck,
      title: "Free Delivery",
      subtitle: freeDeliverySubtitle,
    },
    ...(isCodEnabled(configuration)
      ? [{
          icon: IndianRupee,
          title: "Cash on Delivery",
          subtitle: codFee > 0
            ? `Pay at doorstep (+₹${codFee.toLocaleString("en-IN")} COD fee)`
            : "Pay with cash or UPI at doorstep",
        }]
      : []),
  ];

  return (
    <section
      aria-label="Store trust highlights"
      className="w-full border-y border-gray-200/80 bg-white py-6 md:py-8 px-5 lg:px-10 xl:px-20 2xl:px-40"
    >
      <div className="mx-auto max-w-6xl grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="flex items-center justify-start sm:justify-center gap-3.5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center text-[#0f766e]">
                <Icon className="h-7 w-7 stroke-[1.6]" />
              </div>
              <div className="flex flex-col text-left">
                <span className="text-sm font-semibold text-primary leading-snug">
                  {item.title}
                </span>
                <span className="text-xs text-muted-foreground leading-snug">
                  {item.subtitle}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}


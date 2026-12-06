"use client";

import React from "react";
import { Lock, Truck, IndianRupee, Wallet } from "lucide-react";
import { useConfiguration } from "@/Contexts/Configuration.context";

export default function TrustBadgesBar() {
  const { configuration } = useConfiguration();

  const shippingCharge = Number(configuration.shipping_charge || 0);
  const freeMin = Number(configuration.free_delivery_min_amount || 0);

  const freeDeliverySubtitle = !configuration.shipping_enabled
    ? "Free shipping on all orders"
    : configuration.free_delivery_enabled && freeMin > 0
      ? shippingCharge > 0
        ? `₹${shippingCharge.toLocaleString("en-IN")} below ₹${freeMin.toLocaleString("en-IN")} · Free above ₹${freeMin.toLocaleString("en-IN")}`
        : `On orders above ₹${freeMin.toLocaleString("en-IN")}`
      : `Standard delivery ₹${shippingCharge.toLocaleString("en-IN")}`;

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
    {
      icon: IndianRupee,
      title: "Cash on Delivery",
      subtitle: "Pay with cash or UPI at doorstep",
    },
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


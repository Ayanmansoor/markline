"use client";

import React from "react";
import { getTaxLabel } from "@/lib/pricing";

interface DialogOrderSummaryProps {
  subtotal: number;
  couponCode?: string | null;
  couponDiscount?: number;
  onlinePaymentDiscount?: number;
  taxEnabled?: boolean;
  taxRate?: number;
  taxAmount?: number;
  taxIncluded?: boolean;
  shippingEnabled?: boolean;
  shippingCharge?: number;
  /** Cash on Delivery fee, shown when above 0 */
  codFee?: number;
  totalPayable: number;
}

const fmt = (val: number) => `₹${Math.round(val).toLocaleString("en-IN")}`;

export function DialogOrderSummary({
  subtotal,
  couponCode,
  couponDiscount = 0,
  onlinePaymentDiscount = 0,
  taxEnabled = false,
  taxRate = 0,
  taxAmount = 0,
  taxIncluded = false,
  shippingEnabled = true,
  shippingCharge = 0,
  codFee = 0,
  totalPayable,
}: DialogOrderSummaryProps) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/90 p-3 text-xs space-y-1.5">
      <div className="flex justify-between items-center text-gray-600">
        <span>Item Subtotal</span>
        <span className="font-semibold text-gray-900">{fmt(subtotal)}</span>
      </div>

      {couponDiscount > 0 && (
        <div className="flex justify-between items-center text-[#006663]">
          <span>{couponCode ? `Offer (${couponCode})` : "Discount"}</span>
          <span className="font-semibold">-{fmt(couponDiscount)}</span>
        </div>
      )}

      {onlinePaymentDiscount > 0 && (
        <div className="flex justify-between items-center text-[#006663]">
          <span>Online Payment Offer</span>
          <span className="font-semibold">-{fmt(onlinePaymentDiscount)}</span>
        </div>
      )}

      {taxEnabled && !taxIncluded && taxAmount > 0 && (
        <div className="flex justify-between items-center text-gray-600">
          <span>{getTaxLabel(taxRate, taxIncluded)}</span>
          <span className="font-semibold text-gray-900">{taxIncluded ? "" : "+"}{fmt(taxAmount)}</span>
        </div>
      )}

      {shippingEnabled && (
        <div className="flex justify-between items-center text-gray-600">
          <span>Shipping Fee</span>
          {shippingCharge === 0 ? (
            <span className="font-bold text-emerald-600 uppercase text-[11px]">
              Free
            </span>
          ) : (
            <span className="font-semibold text-gray-900">
              +{fmt(shippingCharge)}
            </span>
          )}
        </div>
      )}

      {codFee > 0 && (
        <div className="flex justify-between items-center text-gray-600">
          <span>COD Fee</span>
          <span className="font-semibold text-gray-900">+{fmt(codFee)}</span>
        </div>
      )}

      <div className="border-t border-gray-200 pt-1.5 flex justify-between items-center font-bold text-gray-900">
        <span>Total Payable</span>
        <span>{fmt(totalPayable)}</span>
      </div>
      {taxEnabled && taxIncluded && (
        <p className="text-[11px] text-right text-gray-400">GST included in price</p>
      )}
    </div>
  );
}


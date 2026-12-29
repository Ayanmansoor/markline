'use client';

import React, { createContext, useContext, useEffect, ReactNode } from 'react';
import { useQuery } from 'react-query';
import { getStoreConfiguration, getActiveDiscounts } from '@/Supabase/SupabaseApi';
import { DiscountRecord } from '@/lib/pricing';
import type { ActiveCreatorOffer } from '@/lib/referrals';

export interface StoreConfiguration {
  id: number;
  shipping_enabled: boolean;
  free_delivery_enabled: boolean;
  free_delivery_min_amount: number;
  shipping_charge: number;
  shipping_charge_mode: 'FIXED' | 'DISTANCE' | 'SLABS';
  shipping_slabs?: { up_to: number | null; charge: number }[];
  cod_enabled?: boolean;
  cod_charge?: number;
  tax_enabled: boolean;
  tax_rate: number;
  prices_include_tax: boolean;
  created_at?: string;
  updated_at?: string;
}

export const DEFAULT_CONFIGURATION: StoreConfiguration = {
  id: 1,
  shipping_enabled: true,
  free_delivery_enabled: true,
  free_delivery_min_amount: 600,
  shipping_charge: 79,
  shipping_charge_mode: 'FIXED',
  tax_enabled: true,
  tax_rate: 5,
  prices_include_tax: true,
};

const SEVEN_DAYS_MS = 1000 * 60 * 60 * 24 * 7;

interface ConfigurationContextType {
  configuration: StoreConfiguration;
  discounts: DiscountRecord[];
  creatorOffer: ActiveCreatorOffer | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

const ConfigurationContext = createContext<ConfigurationContextType>({
  configuration: DEFAULT_CONFIGURATION,
  discounts: [],
  creatorOffer: null,
  isLoading: false,
  isError: false,
  refetch: () => {},
});

export const ConfigurationProvider = ({
  children,
  initialConfiguration,
  initialDiscounts = [],
}: {
  children: ReactNode;
  initialConfiguration?: StoreConfiguration | null;
  initialDiscounts?: DiscountRecord[];
}) => {
  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery<StoreConfiguration | null>({
    queryKey: ['store_configuration'],
    queryFn: getStoreConfiguration,
    initialData: initialConfiguration ?? undefined,
    staleTime: SEVEN_DAYS_MS,
    cacheTime: SEVEN_DAYS_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { data: discounts = initialDiscounts } = useQuery<DiscountRecord[]>({
    queryKey: ['store_discounts'],
    queryFn: getActiveDiscounts,
    initialData: initialDiscounts.length > 0 ? initialDiscounts : undefined,
    staleTime: 1000 * 60 * 10,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { data: creatorOfferData, refetch: refetchCreatorOffer } = useQuery<{
    hasAttribution: boolean;
    creatorOffer: ActiveCreatorOffer | null;
  }>({
    queryKey: ['creator_active_offer'],
    queryFn: async () => {
      const res = await fetch('/api/referrals/active-offer', { credentials: 'include' });
      if (!res.ok) return { hasAttribution: false, creatorOffer: null };
      return res.json();
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    const onReferralUpdated = () => {
      refetchCreatorOffer();
    };
    window.addEventListener('mkl-referral-updated', onReferralUpdated);
    return () => window.removeEventListener('mkl-referral-updated', onReferralUpdated);
  }, [refetchCreatorOffer]);

  const configuration = data || initialConfiguration || DEFAULT_CONFIGURATION;
  const creatorOffer = creatorOfferData?.creatorOffer || null;

  return (
    <ConfigurationContext.Provider
      value={{ configuration, discounts, creatorOffer, isLoading, isError, refetch }}
    >
      {children}
    </ConfigurationContext.Provider>
  );
};

export const useConfiguration = () => useContext(ConfigurationContext);
export const useDiscounts = () => useContext(ConfigurationContext).discounts;
export const useCreatorOffer = () => useContext(ConfigurationContext).creatorOffer;


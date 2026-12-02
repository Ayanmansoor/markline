'use client';

import React, { createContext, useContext, ReactNode } from 'react';
import { useQuery } from 'react-query';
import { getAllCollectionsBaseOnType } from '@/Supabase/SupabaseApi';

interface CollectionsContextType {
  collections: any[];
  isLoading: boolean;
  isError: boolean;
}

const CollectionsContext = createContext<CollectionsContextType>({
  collections: [],
  isLoading: true,
  isError: false,
});

export const CollectionsProvider = ({
  children,
  initialCollections,
}: {
  children: ReactNode;
  initialCollections?: any[];
}) => {
  const { data: collections = [], isLoading, isError } = useQuery<any>({
    queryKey: ['global_collections', 'ALL'],
    queryFn: () => getAllCollectionsBaseOnType('ALL'),
    initialData: initialCollections && initialCollections.length > 0 ? initialCollections : undefined,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return (
    <CollectionsContext.Provider value={{ collections, isLoading, isError }}>
      {children}
    </CollectionsContext.Provider>
  );
};

export const useCollections = () => useContext(CollectionsContext);

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

export const useAdminFetch = () => {
  const router = useRouter();

  return useCallback(
    async (path: `/api/admin/${string}`, init?: RequestInit) => {
      const res = await fetch(path, init);
      if (res.status === 404) {
        router.refresh();
        return null;
      }
      return res;
    },
    [router]
  );
};

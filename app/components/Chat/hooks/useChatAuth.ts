'use client';

import { useAppSelector } from '@/app/store/hooks';
import { useSignInLink } from '@/app/hooks/useSignInLink';

export const useChatAuth = () => {
  const email = useAppSelector((s) => s.chat.email);
  const isMaintainer = useAppSelector((s) => s.chat.isMaintainer);
  const usage = useAppSelector((s) => s.chat.usage);
  const signInLink = useSignInLink();

  return { email, isMaintainer, usage, signInLink };
};

'use client';

import { useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';
import { setSignInLinkSent } from '@/app/store/chatSlice';

const REFUSALS: Record<number, string> = {
  400: 'Enter a valid email address.',
  429: 'A link was just sent to this address. Check your email, or try again in 2 minutes.',
};

const SEND_FAILED = 'The email could not be sent. Try again.';

export const useSignInLink = () => {
  const dispatch = useAppDispatch();
  const sent = useAppSelector((s) => s.chat.signInLinkSent);
  const [address, setAddress] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!address || sending) return;
    setSending(true);
    setError(null);
    const response = await fetch('/api/chat/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: address }),
    }).catch(() => null);
    setSending(false);

    if (response?.ok) {
      setAddress('');
      dispatch(setSignInLinkSent(true));
      return;
    }
    setError(REFUSALS[response?.status ?? 0] ?? SEND_FAILED);
  };

  const useAnotherAddress = () => dispatch(setSignInLinkSent(false));

  return { address, setAddress, sending, sent, error, send, useAnotherAddress };
};

'use client';

import Image, { type ImageProps } from 'next/image';
import { useUIState } from '@/app/store/useUI';
import { cn } from '@/lib/utils';

interface TeamLogoProps extends Omit<ImageProps, 'src'> {
  src: string;
}

const TeamLogo = ({ src, className, alt, ...props }: TeamLogoProps) => {
  const { mode } = useUIState();

  return (
    <Image
      src={mode === 'dark' ? src.replace('/500/', '/500-dark/') : src}
      alt={alt}
      className={cn('team-logo object-contain', className)}
      {...props}
    />
  );
};

export default TeamLogo;

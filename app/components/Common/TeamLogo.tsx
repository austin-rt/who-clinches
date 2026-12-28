'use client';

import Image, { type ImageProps } from 'next/image';
import { useUIState } from '@/app/store/useUI';
import { cn } from '@/lib/utils';
import { darkLogo } from '@/lib/utils/darkLogo';

interface TeamLogoProps extends Omit<ImageProps, 'src'> {
  src: string;
}

const TeamLogo = ({ src, className, alt, ...props }: TeamLogoProps) => {
  const { mode } = useUIState();

  return (
    <Image
      src={mode === 'dark' ? darkLogo(src) : src}
      alt={alt}
      className={cn('team-logo object-contain', className)}
      {...props}
    />
  );
};

export default TeamLogo;

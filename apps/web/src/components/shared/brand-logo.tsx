'use client';

import Image from 'next/image';

interface BrandLogoProps {
  variant?: 'sidebar' | 'compact' | 'auth';
}

export function BrandLogo({ variant = 'sidebar' }: BrandLogoProps) {
  if (variant === 'compact') {
    return (
      <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white shadow-sm">
        <Image
          src="/brand/docstor-logo.png"
          alt="Docstor"
          width={48}
          height={32}
          className="h-8 w-auto scale-125 object-contain"
          priority
        />
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div className="inline-flex h-14 items-center justify-center overflow-hidden">
        <Image
          src="/brand/docstor-logo.png"
          alt="Docstor"
          width={210}
          height={140}
          className="h-24 w-auto object-contain"
          priority
        />
      </div>
    );
  }

  return (
    <div className="flex h-10 items-center justify-center overflow-hidden rounded-xl bg-white px-3 shadow-sm">
      <Image
        src="/brand/docstor-logo.png"
        alt="Docstor"
        width={180}
        height={120}
        className="h-18 w-auto object-contain"
        priority
      />
    </div>
  );
}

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
          width={64}
          height={43}
          className="h-10 w-auto max-w-none shrink-0 object-contain"
          priority
        />
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div className="inline-flex h-16 items-center justify-center overflow-hidden">
        <Image
          src="/brand/docstor-logo.png"
          alt="Docstor"
          width={260}
          height={173}
          className="h-32 w-auto max-w-none shrink-0 object-contain"
          priority
        />
      </div>
    )
  }

  return (
    <div className="flex h-12 items-center justify-center overflow-hidden rounded-xl bg-white px-2.5 shadow-sm">
      <Image
        src="/brand/docstor-logo.png"
        alt="Docstor"
        width={240}
        height={160}
        className="h-28 w-auto max-w-none shrink-0 object-contain"
        priority
      />
    </div>
  );
}

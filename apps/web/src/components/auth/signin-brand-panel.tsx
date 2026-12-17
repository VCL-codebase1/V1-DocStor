'use client';

import {
  FileTypeBadge,
  FolderIllustration,
  SmallFolderIcon,
} from '@/components/shared/brand-icons';
import { SIGNIN_PREVIEW_DATA } from '@/lib/demo-fixtures';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function SignInBrandPanel() {
  return (
    <aside
      aria-label="Docstor product overview"
      className="hidden lg:flex lg:w-1/2 lg:flex-col lg:justify-between lg:p-10 xl:p-14 text-white"
      style={{
        background: `linear-gradient(160deg, ${BRAND_COLORS.brownPrimary} 0%, ${BRAND_COLORS.brownDark} 100%)`,
      }}
    >
      <div className="my-auto rounded-2xl bg-[#FCF9F2] p-6 text-[#29251F] shadow-xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F5ECD9]">
            <SmallFolderIcon size={24} />
          </div>
          <div>
            <div className="text-base font-bold text-[#29251F]">{SIGNIN_PREVIEW_DATA.title}</div>
            <div className="text-xs text-[#5F5F5F]">{SIGNIN_PREVIEW_DATA.subtitle}</div>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3">
          {SIGNIN_PREVIEW_DATA.folders.map((folder) => (
            <div key={folder.name} className="rounded-xl border border-[#E8E4DD] bg-white p-3.5">
              <div className="mb-2.5 flex h-20 items-center justify-center rounded-lg bg-[#FCF9F2]">
                <FolderIllustration width={78} height={64} />
              </div>
              <div className="text-sm font-semibold text-[#29251F]">{folder.name}</div>
              <div className="text-xs text-[#5F5F5F]">{folder.countLabel}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#E8E4DD] bg-white px-4 py-3">
          <FileTypeBadge kind="pdf" size={32} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[#29251F]">
              {SIGNIN_PREVIEW_DATA.sampleFileName}
            </div>
            <div className="text-xs text-[#5F5F5F]">{SIGNIN_PREVIEW_DATA.sampleMeta}</div>
          </div>
        </div>
      </div>

      <div className="pt-8">
        <h1 className="m-0 text-3xl font-bold leading-tight tracking-tight text-white">
          Secure document management.
        </h1>
        <p className="mt-2.5 text-sm font-medium text-[#F5ECD9]">
          Store. Control. Secure. Retrieve. Comply.
        </p>
        <p className="mt-1 text-sm text-white/80">
          Every file, approval and version in one trusted workspace.
        </p>
        <p className="mt-4 text-xs text-white/65">{SIGNIN_PREVIEW_DATA.attribution}</p>
      </div>
    </aside>
  );
}

'use client';

import {
  FileTypeBadge,
  FolderIllustration,
  SmallFolderIcon,
} from '@/components/shared/brand-icons';
import { SIGNIN_PREVIEW_DATA } from '@/lib/demo-fixtures';

export function SignInBrandPanel() {
  return (
    <aside
      aria-label="Docstor product overview"
      className="hidden lg:flex lg:w-[49%] lg:flex-col lg:justify-between overflow-hidden bg-[#764E01] pt-12 pb-9 pl-9 pr-0 xl:pt-14 xl:pl-12 text-white"
    >
      <div className="my-auto rounded-l-3xl bg-[#FDF9F0] pt-7 pb-7 pl-7 pr-0 text-[#1F1C18] shadow-xl">
        <div className="flex items-center gap-4 pr-6">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5ECE0]">
            <SmallFolderIcon size={26} />
          </div>
          <div className="min-w-0">
            <div className="text-[20px] font-semibold leading-tight tracking-[-0.015em] text-[#1F1C18]">
              {SIGNIN_PREVIEW_DATA.title}
            </div>
            <div className="mt-1 text-[14px] font-normal text-[#7D756A]">
              {SIGNIN_PREVIEW_DATA.subtitle}
            </div>
          </div>
        </div>

        <div className="-mr-8 mt-6 grid grid-cols-2 gap-4 xl:gap-5">
          {SIGNIN_PREVIEW_DATA.folders.map((folder) => (
            <div
              key={folder.name}
              className="min-w-0 rounded-2xl border border-[#EBE5DA] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="flex h-28 items-center justify-center rounded-xl bg-[#FAF4E8]">
                <FolderIllustration width={116} height={96} />
              </div>
              <div className="mt-3.5 truncate text-[16px] font-semibold leading-snug text-[#1F1C18]">
                {folder.name}
              </div>
              <div className="mt-0.5 truncate text-[13px] font-normal text-[#7D756A]">
                {folder.countLabel}
              </div>
            </div>
          ))}
        </div>

        <div className="my-6 border-t border-[#EAE3D5]" />

        <div className="-mr-8 flex items-center gap-4 rounded-2xl border border-[#EBE5DA] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <FileTypeBadge kind="pdf" size={40} />
          <div className="min-w-0">
            <div className="truncate text-[17px] font-semibold leading-snug text-[#1F1C18]">
              {SIGNIN_PREVIEW_DATA.sampleFileName}
            </div>
            <div className="mt-0.5 text-[13px] font-normal text-[#7D756A]">
              {SIGNIN_PREVIEW_DATA.sampleMeta}
            </div>
          </div>
        </div>
      </div>

      <div className="pt-8 pr-9">
        <h1 className="m-0 text-[36px] xl:text-[42px] font-bold leading-[1.1] tracking-[-0.025em] text-white">
          Secure document
          <br />
          management.
        </h1>
        <p className="mt-5 mb-0 text-[15px] leading-relaxed text-[#E9DFC9]">
          Every file, approval and version in one trusted workspace.
        </p>
        <p className="mt-1.5 mb-0 text-[13px] font-medium text-[#DECBA6]">
          Store. Control. Secure. Retrieve. Comply.
        </p>
        <p className="mt-4 mb-0 text-[12px] text-[#C8B288]">{SIGNIN_PREVIEW_DATA.attribution}</p>
      </div>
    </aside>
  );
}

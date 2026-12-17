'use client';

import { useId } from 'react';
import type { FileKind } from '@/types/presentation';

interface FolderIllustrationProps {
  width?: number;
  height?: number;
}

export function FolderIllustration({ width = 88, height = 74 }: FolderIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const g0 = `${uid}-g0`;
  const g1 = `${uid}-g1`;
  const g2 = `${uid}-g2`;
  const g3 = `${uid}-g3`;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 180 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M32.8894 118.103H146.507C155.477 118.103 159.962 121.093 159.962 124.083C159.962 127.073 150.992 128.568 140.527 128.568H38.8693C28.4045 128.568 19.4347 127.073 19.4347 124.083C19.4347 121.093 23.9196 118.103 32.8894 118.103Z"
        fill="#744810"
        fillOpacity="0.08"
      />
      <path
        d="M34.3846 119.598H145.013C150.992 119.598 155.477 121.093 155.477 124.083C155.477 125.578 149.497 126.325 143.518 126.325H35.8796C29.8997 126.325 23.9198 125.578 23.9198 124.083C23.9198 121.093 28.4047 119.598 34.3846 119.598Z"
        fill="#744810"
        fillOpacity="0.07"
      />
      <path
        d="M22.4246 112.123V38.8693C22.4246 33.9359 26.461 29.8994 31.3944 29.8994H64.2838C67.8717 29.8994 69.9647 31.0954 72.2071 33.6369L79.5325 41.8592H148.002C152.936 41.8592 156.972 45.8956 156.972 50.8291V112.123C156.972 118.701 151.59 124.083 145.012 124.083H34.3843C27.8065 124.083 22.4246 118.701 22.4246 112.123Z"
        fill="#A96B12"
        strokeWidth="1.49497"
        strokeLinejoin="round"
        stroke="#A96B12"
      />
      <path
        d="M23.9196 62.7888V38.8693C23.9196 34.6833 27.2085 31.3944 31.3944 31.3944H64.2838C67.2737 31.3944 69.0677 32.4409 71.0112 34.6833L78.9345 43.3542H148.002C152.188 43.3542 155.477 46.6431 155.477 50.829V62.7888H23.9196Z"
        fill={`url(#${g0})`}
      />
      <path
        d="M25.4146 40.3642V38.8693C25.4146 35.5803 28.1055 32.8894 31.3944 32.8894H63.5363C66.2273 32.8894 67.8718 33.6369 69.5162 35.5803L77.4396 44.2512"
        strokeWidth="1.19598"
        strokeLinecap="round"
        stroke="#F7D483"
        strokeOpacity="0.65"
      />
      <path
        d="M40.3644 49.334H143.518C146.806 49.334 149.497 52.025 149.497 55.3139V70.2637H35.8795V53.819C35.8795 51.2775 37.823 49.334 40.3644 49.334Z"
        fill="#895510"
        fillOpacity="0.23"
      />
      <path
        d="M40.3643 47.0916H142.022C145.311 47.0916 148.002 49.7826 148.002 53.0715V70.2637H34.3844V53.0715C34.3844 49.7826 37.0753 47.0916 40.3643 47.0916Z"
        fill={`url(#${g1})`}
        strokeWidth="1.04648"
        stroke="#E4D3AA"
      />
      <path
        d="M38.8695 49.334H142.023C144.116 49.334 145.76 50.9785 145.76 53.0715"
        strokeWidth="1.19598"
        strokeLinecap="round"
        stroke="white"
        strokeOpacity="0.8"
      />
      <path
        d="M29.8994 56.8089H149.497C154.431 56.8089 158.467 60.8454 158.467 65.7788L155.776 114.814C155.477 120.046 151.291 124.083 146.059 124.083H33.3378C28.1054 124.083 23.9195 120.046 23.6205 114.814L20.9296 65.7788C20.9296 60.8454 24.966 56.8089 29.8994 56.8089Z"
        fill={`url(#${g2})`}
        strokeWidth="1.34547"
        stroke="#B98023"
      />
      <path
        d="M29.8987 58.7524H149.496C153.383 58.7524 156.523 61.8918 156.523 65.7787L153.832 114.664C153.533 118.85 150.244 122.139 146.058 122.139H33.3371C29.1512 122.139 25.8623 118.85 25.5633 114.664L22.8723 65.7787C22.8723 61.8918 26.0118 58.7524 29.8987 58.7524Z"
        strokeWidth="1.64447"
        stroke={`url(#${g3})`}
      />
      <path
        d="M29.899 121.242C30.9455 121.84 32.1415 122.139 33.3375 122.139H146.058C148.899 122.139 151.291 120.794 152.636 118.551"
        strokeWidth="1.19598"
        strokeLinecap="round"
        stroke="#A96B12"
        strokeOpacity="0.27"
      />
      <defs>
        <linearGradient
          id={g0}
          x1="59.7989"
          y1="29.8994"
          x2="59.7989"
          y2="64.2838"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#DCA641" />
          <stop offset="1" stopColor="#A96B12" />
        </linearGradient>
        <linearGradient
          id={g1}
          x1="89.6984"
          y1="46.3441"
          x2="89.6984"
          y2="64.2838"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFFCF0" />
          <stop offset="1" stopColor="#EDE2C6" />
        </linearGradient>
        <linearGradient
          id={g2}
          x1="73.2536"
          y1="55.314"
          x2="98.6681"
          y2="124.083"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#F5CF72" />
          <stop offset="0.48" stopColor="#E8B751" />
          <stop offset="1" stopColor="#CE962F" />
        </linearGradient>
        <linearGradient
          id={g3}
          x1="89.6976"
          y1="56.8089"
          x2="89.6976"
          y2="119.598"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFF0B8" stopOpacity="0.85" />
          <stop offset="0.52" stopColor="#FFE6A0" stopOpacity="0.22" />
          <stop offset="1" stopColor="#FFE6A0" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function SmallFolderIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 47 47"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M42.8248 36.985C42.8248 38.0175 42.4146 39.0077 41.6845 39.7378C40.9544 40.468 39.9641 40.8781 38.9316 40.8781H7.78634C6.75382 40.8781 5.76358 40.468 5.03347 39.7378C4.30336 39.0077 3.89319 38.0175 3.89319 36.985V9.73288C3.89319 8.70035 4.30336 7.71011 5.03347 6.98C5.76358 6.24989 6.75382 5.83972 7.78634 5.83972H17.5192L21.4124 11.6795H38.9316C39.9641 11.6795 40.9544 12.0896 41.6845 12.8197C42.4146 13.5498 42.8248 14.5401 42.8248 15.5726V36.985Z"
        strokeWidth="2.98994"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="#764E01"
      />
    </svg>
  );
}

const FILE_BADGE_THEME: Record<FileKind, { bg: string; fg: string; label: string }> = {
  pdf: { bg: '#FBE6E3', fg: '#B64537', label: 'PDF' },
  docx: { bg: '#DBEAFE', fg: '#1D4ED8', label: 'DOC' },
  xlsx: { bg: '#DCFCE7', fg: '#15803D', label: 'XLS' },
};

export function FileTypeBadge({ kind, size = 34 }: { kind: FileKind; size?: number }) {
  const palette = FILE_BADGE_THEME[kind];
  return (
    <svg
      width={size}
      height={Math.round((size * 75) / 64)}
      viewBox="0 0 64 75"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={`${palette.label} file`}
    >
      <rect width="63.5" height="74.7" rx="13" fill={palette.bg} />
      <path
        d="M42.5 20.5L34.5 12.5H23.5C22.4 12.5 21 13.5 21 15V37C21 38.4 22.1 39.5 23.5 39.5H40C41.4 39.5 42.5 38.4 42.5 37V20.5ZM34.5 12.5V20.5H42.5M37 27.5H26.5M37 33H26.5"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke={palette.fg}
      />
      <text
        x="32"
        y="60"
        textAnchor="middle"
        fill={palette.fg}
        fontSize="13.5"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        {palette.label}
      </text>
    </svg>
  );
}

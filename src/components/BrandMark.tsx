import React from 'react';

interface BrandMarkProps {
  tone?: 'dark' | 'light';
  size?: 'sm' | 'md';
}

export const BrandMark: React.FC<BrandMarkProps> = ({ tone = 'dark', size = 'md' }) => {
  const boxClass = size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl';
  const textClass = size === 'sm' ? 'text-[15px]' : 'text-[17px]';
  const markBg = tone === 'light' ? 'bg-white text-[#0B4D2B]' : 'bg-[#0B4D2B] text-white';
  const wordmark = tone === 'light' ? 'text-white' : 'text-[#0A120E]';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span className={`${boxClass} ${markBg} inline-flex items-center justify-center shrink-0`}>
        <svg
          width={size === 'sm' ? 15 : 17}
          height={size === 'sm' ? 15 : 17}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 3v18M16.5 7.5c0-1.657-2.015-3-4.5-3s-4.5 1.343-4.5 3 2.015 3 4.5 3 4.5 1.343 4.5 3-2.015 3-4.5 3-4.5-1.343-4.5-3"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className={`${textClass} ${wordmark} font-bold tracking-[-0.03em]`}>
        Cash App
      </span>
    </span>
  );
};

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#b8f34c" />
        <rect x="14" y="34" width="9" height="16" rx="2.5" fill="#0d1404" />
        <rect x="27.5" y="16" width="9" height="34" rx="2.5" fill="#0d1404" />
        <rect x="41" y="26" width="9" height="24" rx="2.5" fill="#0d1404" />
      </svg>
      <span className="leading-none">
        <span className="block text-[15px] font-bold tracking-tight">Ranking Studio</span>
        {!compact && <span className="block pt-1 text-[10px] font-semibold tracking-wider text-faint uppercase">Video factory · local</span>}
      </span>
    </span>
  );
}

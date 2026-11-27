export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex size-7 items-center justify-center rounded-lg bg-foreground text-background shadow-card">
        <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M3 4.5h6M3 8h10M3 11.5h4" />
          <circle cx="12" cy="4.5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      </div>
      <div className="leading-none">
        <div className="text-[13px] font-semibold tracking-tight">TaskFlow</div>
        <div className="mt-0.5 text-[10px] text-muted-foreground">job orchestration</div>
      </div>
    </div>
  );
}

/** A button cut from card stock: manila by default, red for a final action, dark for the main one. */
export function PaperButton({
  children,
  onClick,
  disabled,
  tiltDeg = 0,
  variant = 'plain',
  className = '',
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tiltDeg?: number;
  variant?: 'plain' | 'danger' | 'primary';
  className?: string;
}) {
  const colors = {
    plain: 'border-[#3d2716] bg-manila text-[#3d2716]',
    danger: 'border-[#7a1f14] bg-string text-paper',
    primary: 'border-ink bg-ink text-paper',
  }[variant];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={tiltDeg ? { transform: `rotate(${tiltDeg}deg)` } : undefined}
      className={`min-h-11 border-2 px-3 font-type text-xs sm:min-h-12 sm:text-sm tracking-wider uppercase shadow-[0_3px_6px_rgba(0,0,0,0.3)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45 sm:px-4 ${colors} ${className}`}
    >
      {children}
    </button>
  );
}

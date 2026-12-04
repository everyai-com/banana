import { cx } from './ui';

/** The app icon: a 🍌 on the dark hero tile, same as the PWA icon. */
export const Logo = ({ size = 36, className = '' }: { size?: number; className?: string }) => (
  <span className={cx('grid place-items-center rounded-[28%] bg-[radial-gradient(120%_120%_at_30%_20%,#2B2617_0%,#15130E_60%)] shadow-[inset_0_0_0_1px_rgba(255,255,255,.06),0_1px_2px_rgba(0,0,0,.2)] shrink-0', className)}
    style={{ width: size, height: size }} aria-hidden><img src="/banana.svg" alt="" className="w-[62%] h-[62%] -rotate-[8deg]" /></span>
);

// Every icon the app uses, imported one file each. The package's main entry re-exports all ~1,900 icons, which the
// dev server cannot tree-shake: every new browser then downloads 1.5 MB, slow enough to outlive a 3 s QR window in the
// E2E tests. A new icon is one more line here (file names: https://lucide.dev/icons).
export type { LucideIcon } from 'lucide-react';
export { default as ArrowLeft } from 'lucide-react/icons/arrow-left';
export { default as ChevronDown } from 'lucide-react/icons/chevron-down';
export { default as CircleAlert } from 'lucide-react/icons/circle-alert';
export { default as CircleCheck } from 'lucide-react/icons/circle-check';
export { default as Loader2 } from 'lucide-react/icons/loader-circle';
export { default as LogOut } from 'lucide-react/icons/log-out';
export { default as MonitorPlay } from 'lucide-react/icons/monitor-play';
export { default as ScanLine } from 'lucide-react/icons/scan-line';
export { default as ShieldCheck } from 'lucide-react/icons/shield-check';
export { default as Square } from 'lucide-react/icons/square';
export { default as TriangleAlert } from 'lucide-react/icons/triangle-alert';
export { default as Upload } from 'lucide-react/icons/upload';
export { default as UserRound } from 'lucide-react/icons/user-round';
export { default as X } from 'lucide-react/icons/x';

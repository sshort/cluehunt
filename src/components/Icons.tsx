import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 22): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  'aria-hidden': true,
});

export const IconClue = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M6 3h9l3 3v15H6z" /><path d="M9 10h6M9 14h6" /></svg>);
export const IconScan = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /></svg>);
export const IconQr = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><rect x="8" y="8" width="8" height="8" rx="1" /></svg>);
export const IconMeter = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 17a8 8 0 0 1 16 0" /><path d="M12 17l4-5" /></svg>);
export const IconRanks = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M6 20V11M12 20V5M18 20v-6" /></svg>);
export const IconBulb = ({ size, ...p }: P) => (<svg {...base(size)} stroke="#5E4210" {...p}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z" /></svg>);
export const IconNfc = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M7 7a7 7 0 0 1 0 10M10 9.5a3.5 3.5 0 0 1 0 5M4 4a11 11 0 0 1 0 16" /><rect x="14" y="4" width="7" height="16" rx="2" /></svg>);
export const IconCheck = ({ size, ...p }: P) => (<svg {...base(size)} strokeWidth={2} {...p}><path d="M5 12l4 4 10-10" /></svg>);
export const IconTorch = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M7 2h10l-2 7H9zM9 9v13h6V9M12 13v3" /></svg>);
export const IconLock = ({ size, ...p }: P) => (<svg {...base(size)} stroke="#5E4210" {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>);
export const IconSound = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /></svg>);
export const IconMute = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M17 9l5 6M22 9l-5 6" /></svg>);
export const IconUp = ({ size, ...p }: P) => (<svg {...base(size)} strokeWidth={2} {...p}><path d="M6 15l6-6 6 6" /></svg>);
export const IconDown = ({ size, ...p }: P) => (<svg {...base(size)} strokeWidth={2} {...p}><path d="M6 9l6 6 6-6" /></svg>);
export const IconAR = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>);
export const IconPerson = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>);
export const IconCamera = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>);
export const IconInfo = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>);
export const IconInstall = ({ size, ...p }: P) => (<svg {...base(size)} {...p}><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 19h14" /></svg>);

const primaryAction = '#418BFF';
const white = '#FFFFFF';

export const theme = {
  colors: {
    background: '#0B0D12',
    surface: '#161A22',
    surfaceRaised: '#202632',
    border: '#2A3240',
    text: '#F8FAFC',
    textMuted: '#A7B0BD',
    accent: primaryAction,
    focus: '#83B5FF',
    brandMark: white,
    qrSurface: white,
    qrInk: '#000000',
    persona: { professional: primaryAction, social: '#C65D9E', gaming: '#9675DF' },
  },
  glass: {
    primaryTint: 'rgba(22, 26, 34, 0.62)',
    secondaryTint: 'rgba(255, 255, 255, 0.05)',
    border: 'rgba(255, 255, 255, 0.12)',
    highlight: 'rgba(255, 255, 255, 0.08)',
    activeBorder: 'rgba(65, 139, 255, 0.45)',
    intensity: { soft: 18, regular: 24, strong: 30 },
    floatingRadius: 16,
  },
  typography: {
    largeTitle: { fontSize: 28, fontWeight: '700' },
    title: { fontSize: 24, fontWeight: '600' },
    heading: { fontSize: 18, fontWeight: '600' },
    body: { fontSize: 15, fontWeight: '400' },
    secondary: { fontSize: 13, fontWeight: '400' },
    caption: { fontSize: 12, fontWeight: '400' },
  },
  spacing: { xs: 4, sm: 8, compact: 12, md: 16, comfortable: 20, lg: 24, xl: 32, xxl: 40 },
  radius: { sm: 4, md: 8, lg: 12 },
  border: { width: 1 },
  icon: { sm: 16, md: 20, lg: 24, stroke: 1.5 },
  control: {
    minTouchTarget: 48,
    buttonHeight: 48,
    compactButtonHeight: 40,
    inputHeight: 48,
    inputPadding: 12,
  },
  camera: { dark: '#080A0E', bright: '#F8FAFC', guide: '#667487' },
  qr: { quietZoneModules: 4 },
} as const;

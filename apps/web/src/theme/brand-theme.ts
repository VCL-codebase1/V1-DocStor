import type { ThemeConfig } from 'antd';

/** Official V1-DocStor brand identity colours. */
export const BRAND_COLORS = {
  brownPrimary: '#764E01',
  brownPrimaryHover: '#5E3E01',
  brownDark: '#5A3A00',
  brownDeep: '#3D2700',
  sunsetYellow: '#CE962F',
  sunsetYellowSoft: '#F5ECD9',
  sunsetYellowInk: '#2B1B00',
  greyNeutral: '#5F5F5F',
} as const;

/** Supporting interface and semantic tokens paired with the design references. */
export const UI_COLORS = {
  background: '#F8F7F4',
  surface: '#FFFFFF',
  surfaceWarm: '#FCF9F2',
  surfaceSelected: '#FDF8EE',
  trackBg: '#F1EDE5',
  border: '#E8E4DD',
  textPrimary: '#29251F',
  textSecondary: BRAND_COLORS.greyNeutral,
  textMuted: '#5C564E',
  success: '#15803D',
  successBg: '#DCFCE7',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  error: '#B91C1C',
  errorBg: '#FEE2E2',
  info: '#1D4ED8',
  infoBg: '#DBEAFE',
  bulkBarBg: '#2A2118',
} as const;

export const v1DocStorTheme: ThemeConfig = {
  cssVar: {
    key: 'v1-docstor',
  },
  token: {
    colorPrimary: BRAND_COLORS.brownPrimary,
    colorPrimaryHover: BRAND_COLORS.brownPrimaryHover,
    colorLink: BRAND_COLORS.brownPrimary,
    colorLinkHover: BRAND_COLORS.brownPrimaryHover,
    colorText: UI_COLORS.textPrimary,
    colorTextSecondary: UI_COLORS.textSecondary,
    colorTextTertiary: UI_COLORS.textMuted,
    colorTextDescription: '#57534E',
    colorTextPlaceholder: '#635D55',
    colorBgLayout: UI_COLORS.background,
    colorBgContainer: UI_COLORS.surface,
    colorBorder: UI_COLORS.border,
    colorBorderSecondary: UI_COLORS.border,
    colorSuccess: UI_COLORS.success,
    colorWarning: UI_COLORS.warning,
    colorError: UI_COLORS.error,
    colorInfo: UI_COLORS.info,
    borderRadius: 10,
    borderRadiusLG: 14,
    controlHeight: 38,
    boxShadowSecondary: '0 1px 2px rgba(41, 37, 31, 0.04)',
    fontFamily:
      'var(--font-geist-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  components: {
    Layout: {
      bodyBg: UI_COLORS.background,
      headerBg: UI_COLORS.surface,
      siderBg: BRAND_COLORS.brownPrimary,
      headerPadding: '0 24px',
      headerHeight: 60,
    },
    Button: {
      primaryColor: '#FFFFFF',
      colorPrimaryHover: BRAND_COLORS.brownPrimaryHover,
      defaultBorderColor: UI_COLORS.border,
      defaultColor: UI_COLORS.textPrimary,
      borderRadius: 8,
    },
    Input: {
      activeBorderColor: BRAND_COLORS.brownPrimary,
      hoverBorderColor: BRAND_COLORS.sunsetYellow,
      activeShadow: '0 0 0 2px rgba(118, 78, 1, 0.14)',
      borderRadius: 10,
    },
    Select: {
      optionSelectedBg: BRAND_COLORS.sunsetYellowSoft,
      borderRadius: 8,
    },
    Card: {
      colorBorderSecondary: UI_COLORS.border,
      borderRadiusLG: 14,
      paddingLG: 20,
    },
    Table: {
      headerBg: UI_COLORS.surfaceWarm,
      headerColor: UI_COLORS.textSecondary,
      borderColor: UI_COLORS.border,
      rowSelectedBg: UI_COLORS.surfaceSelected,
      rowSelectedHoverBg: BRAND_COLORS.sunsetYellowSoft,
      cellPaddingBlockSM: 8,
      cellPaddingInlineSM: 12,
      cellFontSizeSM: 13,
    },
    Tag: {
      borderRadiusSM: 999,
    },
    Dropdown: {
      borderRadiusLG: 10,
    },
  },
};

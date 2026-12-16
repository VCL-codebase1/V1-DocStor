import type { ThemeConfig } from 'antd';

/**
 * Official V1-DocStor brand identity colours.
 */
export const BRAND_COLORS = {
  brownPrimary: '#764E01',
  brownPrimaryHover: '#5E3E01',
  brownPrimarySoft: '#FDF8EE',
  sunsetYellowSecondary: '#CE962F',
  sunsetYellowSoft: '#FEF7E6',
  sunsetYellowInk: '#2B1B00',
  greyNeutral: '#5F5F5F',
} as const;

/**
 * Supporting UI & semantic status colours (kept distinct from decorative brand accents).
 */
export const UI_COLORS = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E5E7EB',
  textPrimary: '#1F2937',
  textSecondary: BRAND_COLORS.greyNeutral,
  success: '#16A34A',
  warning: '#D97706',
  error: '#DC2626',
  info: '#2563EB',
} as const;

export const v1DocStorTheme: ThemeConfig = {
  cssVar: {
    key: 'v1-docstor',
  },
  token: {
    colorPrimary: BRAND_COLORS.brownPrimary,
    colorLink: BRAND_COLORS.brownPrimary,
    colorLinkHover: BRAND_COLORS.brownPrimaryHover,
    colorText: UI_COLORS.textPrimary,
    colorTextSecondary: UI_COLORS.textSecondary,
    colorBgLayout: UI_COLORS.background,
    colorBgContainer: UI_COLORS.surface,
    colorBorder: UI_COLORS.border,
    colorBorderSecondary: UI_COLORS.border,
    colorSuccess: UI_COLORS.success,
    colorWarning: UI_COLORS.warning,
    colorError: UI_COLORS.error,
    colorInfo: UI_COLORS.info,
    borderRadius: 8,
    fontFamily:
      'var(--font-inter), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  components: {
    Layout: {
      bodyBg: UI_COLORS.background,
      headerBg: UI_COLORS.surface,
      siderBg: UI_COLORS.surface,
      headerPadding: '0 24px',
      headerHeight: 64,
    },
    Menu: {
      itemBg: 'transparent',
      itemSelectedBg: BRAND_COLORS.brownPrimarySoft,
      itemSelectedColor: BRAND_COLORS.brownPrimary,
      itemHoverBg: '#F3F4F6',
      itemHoverColor: UI_COLORS.textPrimary,
      itemColor: BRAND_COLORS.greyNeutral,
      groupTitleColor: BRAND_COLORS.greyNeutral,
    },
    Button: {
      primaryColor: '#FFFFFF',
      colorPrimaryHover: BRAND_COLORS.brownPrimaryHover,
    },
    Card: {
      colorBorderSecondary: UI_COLORS.border,
    },
    Table: {
      headerBg: '#F9FAFB',
      headerColor: UI_COLORS.textPrimary,
      borderColor: UI_COLORS.border,
    },
  },
};

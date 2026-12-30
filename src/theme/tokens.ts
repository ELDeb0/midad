import type {ThemeMode} from '../types';

export interface ThemeTokenSpec {
  id: ThemeMode;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  isDark: boolean;
  canvasHex: string;
  surfaceHex: string;
  inkHex: string;
  secondaryInkHex: string;
  accentHex: string;
  activeWash: string;
  hairlineCss: string;
  metaThemeColor: string;
}

export const THEME_TOKENS: Record<ThemeMode, ThemeTokenSpec> = {
  night: {
    id: 'night',
    labelAr: 'حبر الليل',
    labelEn: 'Night Ink',
    descriptionAr: 'فحم دافئ هادئ مع عاج غير مبيّض ونحاس معتّق',
    isDark: true,
    canvasHex: '#111312',
    surfaceHex: '#181B19',
    inkHex: '#EDE6D6',
    secondaryInkHex: '#9B9E94',
    accentHex: '#C6A265',
    activeWash: 'rgba(198, 162, 101, 0.12)',
    hairlineCss: 'rgba(237, 230, 214, 0.09)',
    metaThemeColor: '#111312',
  },
  parchment: {
    id: 'parchment',
    labelAr: 'ورق المصحف',
    labelEn: 'Cotton Parchment',
    descriptionAr: 'ورق قطني نهاري بدرجة سمرة لطيفة ومريحة للعين',
    isDark: false,
    canvasHex: '#F6F1E7',
    surfaceHex: '#EFE8DA',
    inkHex: '#1E1A16',
    secondaryInkHex: '#6D665C',
    accentHex: '#8C6A32',
    activeWash: 'rgba(140, 106, 50, 0.10)',
    hairlineCss: '#E1D7C4',
    metaThemeColor: '#F6F1E7',
  },
  dawn: {
    id: 'dawn',
    labelAr: 'نسيم الفجر',
    labelEn: 'Dawn Sepia',
    descriptionAr: 'نغمة مخطوطية دافئة مع أخضر معدني عميق للسكينة',
    isDark: false,
    canvasHex: '#EDE3D2',
    surfaceHex: '#E4D8C4',
    inkHex: '#2B231D',
    secondaryInkHex: '#665B50',
    accentHex: '#2B5C52',
    activeWash: 'rgba(43, 92, 82, 0.11)',
    hairlineCss: 'rgba(43, 35, 29, 0.13)',
    metaThemeColor: '#EDE3D2',
  },
  oled: {
    id: 'oled',
    labelAr: 'سكون',
    labelEn: 'OLED Bedtime',
    descriptionAr: 'عتمة حانية وخافتة التوهّج لقراءة هادئة قبل النوم',
    isDark: true,
    canvasHex: '#060706',
    surfaceHex: '#0E100E',
    inkHex: '#D9D0BF',
    secondaryInkHex: '#8E8A80',
    accentHex: '#A6864F',
    activeWash: 'rgba(166, 134, 79, 0.13)',
    hairlineCss: 'rgba(217, 208, 191, 0.08)',
    metaThemeColor: '#060706',
  },
};

export const THEME_LIST: readonly ThemeTokenSpec[] = [
  THEME_TOKENS.night,
  THEME_TOKENS.parchment,
  THEME_TOKENS.dawn,
  THEME_TOKENS.oled,
];

/** The Noto fonts in public/fonts (SIL Open Font License), for letters that the PDF's built-in fonts do not have. */
export type FontFile = 'NotoSans-Regular' | 'NotoSans-Bold' | 'NotoSerif-Regular' | 'NotoSerif-Bold';
export type FontLoader = (file: FontFile) => Promise<Uint8Array>;

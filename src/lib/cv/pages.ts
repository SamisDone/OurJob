/**
 * Page height and page count of the CV preview sheet, as US Letter
 * (8.5 x 11 in, 0.3 in top and bottom margins at 612 pt wide).
 * Returns null while the sheet has no width yet (before layout, or hidden),
 * so callers keep their last value instead of dividing by zero.
 */
export function pageLayout(sheetWidth: number, contentHeight: number): { pageHeight: number; pages: number } | null {
  if (!(sheetWidth > 0)) return null;
  const pageHeight = (sheetWidth * 11) / 8.5;
  const verticalMargins = (sheetWidth / 612) * 21.6 * 2;
  const used = contentHeight + verticalMargins;
  return { pageHeight, pages: Math.max(1, Math.ceil(used / pageHeight - 0.002)) };
}

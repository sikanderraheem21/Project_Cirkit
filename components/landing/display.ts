// Type classes the landing sections share.

/**
 * Big display lines that are not headings. Urdu keeps its own typeface and the line height
 * Nastaliq needs, at a smaller size, so a line of it takes about the room the English one does.
 */
export const DISPLAY =
  "font-display font-semibold leading-[1.05] tracking-[-0.02em] rtl:font-urdu rtl:font-bold rtl:leading-[1.9] rtl:tracking-normal";

/** Section headings (h2, h3). The base styles set their typeface and line height. */
export const HEADING =
  "text-[2.25rem] text-balance sm:text-[3rem] rtl:text-[1.6rem] rtl:sm:text-[2.1rem]";

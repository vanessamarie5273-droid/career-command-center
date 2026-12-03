"use client";

/** Opens the browser's print dialog, where "Save as PDF" makes a one-page PDF. */
export default function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return <button className="btn-primary" onClick={() => window.print()}>{label}</button>;
}

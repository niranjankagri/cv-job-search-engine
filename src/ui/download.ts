/** Hands a file made in the browser to the user, and prints with a useful name for "Save as PDF". */
export function downloadFile(name: string, type: string, content: BlobPart): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The download has its own reference by the next task; without this the file would stay in memory.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Browsers suggest the page title as the name of the PDF. */
export function printAs(title: string): void {
  const before = document.title;
  document.title = title;
  window.addEventListener('afterprint', () => (document.title = before), { once: true });
  window.print();
}

/** Saves a text file on the reader's own computer. It's made on the page, so nothing is asked for. */
export function saveText({ name, text }: { name: string; text: string }) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers read the file only after the click is over.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

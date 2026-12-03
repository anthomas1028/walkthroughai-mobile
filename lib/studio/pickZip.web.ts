import { zipFileSource } from "../zip-photo-files";

export async function pickPhotoZip() {
  const file = await new Promise<File | undefined>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".zip,application/zip,application/x-zip-compressed";
    input.onchange = () => resolve(input.files?.[0]);
    input.oncancel = () => resolve(undefined);
    input.click();
  });
  return file ? { source: zipFileSource(file), close() {} } : null;
}

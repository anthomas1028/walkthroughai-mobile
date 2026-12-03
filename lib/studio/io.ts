import { File } from "expo-file-system";
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Picker from "expo-image-picker";
import type { Input } from "./model";
export async function storage(
  uid: string,
  key: string,
  write?: string | null,
): Promise<string | null> {
  if (!FS.documentDirectory) throw Error("Device storage unavailable.");
  const dir = FS.documentDirectory + "studio/" + uid + "/";
  await FS.makeDirectoryAsync(dir, { intermediates: true });
  const file = dir + key + ".json",
    bak = file + ".previous",
    tmp = file + ".next";
  const exists = async (p: string) => (await FS.getInfoAsync(p)).exists;
  const remove = (p: string) => FS.deleteAsync(p, { idempotent: true });
  if (!(await exists(file)) && (await exists(bak)))
    await FS.moveAsync({ from: bak, to: file });
  if (write === undefined)
    return (await exists(file)) ? FS.readAsStringAsync(file) : null;
  if (write === null) {
    await remove(bak);
    await remove(tmp);
    await remove(file);
    return null;
  }
  await FS.writeAsStringAsync(tmp, write);
  await remove(bak);
  if (await exists(file)) await FS.moveAsync({ from: file, to: bak });
  await FS.moveAsync({ from: tmp, to: file });
  await remove(bak);
  return null;
}
export async function select(mode: string, cleanup: boolean): Promise<Input[]> {
  if (cleanup || mode === "file") {
    let files;
    try {
      files = await File.pickFileAsync();
    } catch (e) {
      if (/cancel/i.test(String(e))) return [];
      throw e;
    }
    return (Array.isArray(files) ? files : [files])
      .filter(Boolean)
      .map((f) => ({
        name: decodeURIComponent(f.uri.split("/").pop() || "Source"),
        read: async () => {
          if (f.size > 12582912) throw Error("File exceeds 12 MB.");
          return f.base64();
        },
      }));
  }
  if (
    mode === "camera" &&
    !(await Picker.requestCameraPermissionsAsync()).granted
  )
    throw Error("Allow camera access in Settings.");
  const result =
    mode === "camera"
      ? await Picker.launchCameraAsync({
          quality: 0.95,
          mediaTypes: ["images"],
        })
      : await Picker.launchImageLibraryAsync({
          quality: 0.95,
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          selectionLimit: 500,
        });
  return (result.assets || []).map((a, i) => ({
    name: a.fileName || "Capture-" + (i + 1) + ".jpg",
    read: async () => {
      if ((a.fileSize || 0) > 12582912) throw Error("File exceeds 12 MB.");
      return FS.readAsStringAsync(a.uri, { encoding: FS.EncodingType.Base64 });
    },
  }));
}
export async function share(blob: Blob, name: string) {
  if (!FS.cacheDirectory || !(await Sharing.isAvailableAsync()))
    throw Error("Sharing unavailable on this device.");
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.readAsDataURL(blob);
  });
  const uri = FS.cacheDirectory + name;
  await FS.writeAsStringAsync(uri, data, { encoding: FS.EncodingType.Base64 });
  await Sharing.shareAsync(uri, {
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    UTI: "org.openxmlformats.spreadsheetml.sheet",
  });
}

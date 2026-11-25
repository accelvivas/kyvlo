const managedName = /^vault-[a-z0-9-]+\.(png|jpg|webp|heic)$/i;
const pickerName = /^(?:ImagePicker\/)?[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-z0-9]+$/i;

function nameIn(uri: string, directory: string) {
  const prefix = directory.replace(/\/$/, '') + '/';
  return uri.startsWith(prefix) ? uri.slice(prefix.length) : '';
}

export function managedVaultImageName(uri: string, directory: string) {
  const name = nameIn(uri, directory);
  return managedName.test(name) ? name : null;
}

export function isVaultPickerImage(uri: string, cache: string) {
  return pickerName.test(nameIn(uri, cache));
}

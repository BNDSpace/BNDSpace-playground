export interface Device {
  webgl2: boolean;
  reducedMotion: boolean;
  saveData: boolean;
}

export const liveAllowed = (device: Device) =>
  device.webgl2 && !device.reducedMotion && !device.saveData;

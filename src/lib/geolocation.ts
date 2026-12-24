import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Camera, CameraDirection, CameraResultType, CameraSource } from '@capacitor/camera';

export interface GeoCoords {
  lat: number;
  lng: number;
}

export async function getCurrentCoords(): Promise<GeoCoords> {
  if (Capacitor.isNativePlatform()) {
    await Geolocation.requestPermissions();
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
    });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  }

  if (!('geolocation' in navigator)) {
    throw new Error('GPS location is not supported on this device/browser.');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(new Error(err.message || 'Location permission denied.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 },
    );
  });
}

export async function captureNativeSelfieDataUrl(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }
  await Camera.requestPermissions({ permissions: ['camera'] });
  const photo = await Camera.getPhoto({
    quality: 80,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Camera,
    direction: CameraDirection.Front,
  });
  return photo.dataUrl ?? null;
}

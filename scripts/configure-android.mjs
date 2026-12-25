import fs from 'node:fs';
import path from 'node:path';

const versionCode = Number(process.env.VITE_APP_VERSION_CODE || '1');
const versionName = String(process.env.VITE_APP_VERSION_NAME || `1.0.${versionCode}`);

// 1. Update AndroidManifest.xml permissions
const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
  ];

  for (const perm of permissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !manifest.includes(nameMatch[1])) {
      manifest = manifest.replace('<application', `${perm}\n    <application`);
    }
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Updated AndroidManifest.xml permissions.');
}

// 2. Ensure FileProvider paths include cache apk_updates/
const filePathsXml = path.resolve('android/app/src/main/res/xml/file_paths.xml');
if (fs.existsSync(filePathsXml)) {
  let xml = fs.readFileSync(filePathsXml, 'utf8');
  if (!xml.includes('apk_updates')) {
    xml = xml.replace(
      '</paths>',
      '    <cache-path name="apk_updates" path="apk_updates/" />\n</paths>',
    );
    fs.writeFileSync(filePathsXml, xml, 'utf8');
    console.log('Added apk_updates cache-path to file_paths.xml.');
  }
} else {
  fs.mkdirSync(path.dirname(filePathsXml), { recursive: true });
  fs.writeFileSync(
    filePathsXml,
    `<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    <external-files-path name="my_images" path="Pictures" />\n    <cache-path name="apk_updates" path="apk_updates/" />\n</paths>\n`,
    'utf8',
  );
  console.log('Created file_paths.xml with apk_updates cache-path.');
}

// 3. Copy InAppUpdaterPlugin.java and register it in MainActivity.java
const javaPkgDir = path.resolve('android/app/src/main/java/com/empmanagement/app');
if (fs.existsSync(javaPkgDir)) {
  const srcPlugin = path.resolve('scripts/android/InAppUpdaterPlugin.java');
  const destPlugin = path.join(javaPkgDir, 'InAppUpdaterPlugin.java');
  fs.copyFileSync(srcPlugin, destPlugin);

  const mainActivityPath = path.join(javaPkgDir, 'MainActivity.java');
  const mainActivityContent = `package com.empmanagement.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(InAppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivityContent, 'utf8');
  console.log('Registered InAppUpdaterPlugin in MainActivity.java.');
}

// 4. Update versionCode & versionName and lock signing keystore in android/app/build.gradle
const buildGradlePath = path.resolve('android/app/build.gradle');
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  const releaseKeystorePath = process.env.ANDROID_KEYSTORE_PATH || '';
  const debugKeystorePath = process.env.ANDROID_DEBUG_KEYSTORE_PATH || '';

  if (releaseKeystorePath && !gradle.includes('signingConfigs')) {
    const signingBlock = `
    signingConfigs {
        release {
            storeFile file("${releaseKeystorePath.replace(/\\/g, '/')}")
            storePassword "${process.env.ANDROID_STORE_PASSWORD || ''}"
            keyAlias "${process.env.ANDROID_KEY_ALIAS || ''}"
            keyPassword "${process.env.ANDROID_KEY_PASSWORD || ''}"
        }
    }
    buildTypes {`;
    gradle = gradle.replace(/\n\s*buildTypes\s*\{/, signingBlock);
    gradle = gradle.replace(
      /release\s*\{/,
      'release {\n            signingConfig signingConfigs.release',
    );
  } else if (debugKeystorePath && !gradle.includes('signingConfigs')) {
    if (/buildTypes\s*\{[\s\S]*debug\s*\{/.test(gradle)) {
      gradle = gradle.replace(
        /(buildTypes\s*\{[\s\S]*?debug\s*\{)/,
        '$1\n            signingConfig signingConfigs.debug',
      );
    } else {
      gradle = gradle.replace(
        /buildTypes\s*\{/,
        'buildTypes {\n        debug {\n            signingConfig signingConfigs.debug\n        }',
      );
    }
    const signingBlock = `
    signingConfigs {
        debug {
            storeFile file("${debugKeystorePath.replace(/\\/g, '/')}")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
    buildTypes {`;
    gradle = gradle.replace(/\n\s*buildTypes\s*\{/, signingBlock);
  }

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log(`Updated build.gradle versionCode=${versionCode}, versionName=${versionName}.`);
}

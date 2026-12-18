package com.department.hourstracker;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

// Replaces the MainActivity that `npx cap add android` generates, only to
// register the app's own BackupFolder plugin (used by auto-backup).
// Copied into the Android project by .github/workflows/build-apk.yml.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackupFolderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

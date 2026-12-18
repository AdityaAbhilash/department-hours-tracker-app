package com.department.hourstracker;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Lets the app write its auto-backup file into a folder the user chose with
 * Android's system folder picker (Storage Access Framework). The folder
 * permission is persisted, so it survives app restarts and phone reboots.
 *
 * JS API (see src/utils/autoBackup.js):
 *   pickFolder()                      -> { uri, name }
 *   writeFile({ uri, fileName, data }) -> { fileUri }   (replaces existing file)
 *   checkAccess({ uri })               -> { ok }
 */
@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("Folder selection cancelled", "CANCELLED");
            return;
        }
        Uri treeUri = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            );
        } catch (SecurityException e) {
            call.reject("Could not keep access to that folder. Please choose another folder.", "NO_PERMISSION");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("uri", treeUri.toString());
        ret.put("name", readableName(treeUri));
        call.resolve(ret);
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        String uriStr = call.getString("uri");
        JSObject ret = new JSObject();
        ret.put("ok", uriStr != null && hasWriteAccess(Uri.parse(uriStr)));
        call.resolve(ret);
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String uriStr = call.getString("uri");
        String fileName = call.getString("fileName");
        String data = call.getString("data");
        if (uriStr == null || fileName == null || data == null) {
            call.reject("uri, fileName and data are required");
            return;
        }

        Uri treeUri = Uri.parse(uriStr);
        if (!hasWriteAccess(treeUri)) {
            call.reject("Access to the backup folder was lost. Please choose the folder again.", "NO_PERMISSION");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);

        try {
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
            Uri target = findChild(resolver, treeUri, treeDocId, fileName);
            boolean written = false;

            // 1) Overwrite the previous backup in place ("wt" = write + truncate).
            if (target != null) {
                try (OutputStream os = resolver.openOutputStream(target, "wt")) {
                    if (os == null) throw new Exception("No output stream");
                    os.write(bytes);
                    os.flush();
                    written = true;
                } catch (Exception overwriteFailed) {
                    // Some storage providers don't support truncate — replace
                    // the file instead (delete the old one, create a new one).
                    try {
                        DocumentsContract.deleteDocument(resolver, target);
                    } catch (Exception ignored) {
                        // fall through and try to create anyway
                    }
                }
            }

            // 2) No previous backup (or it couldn't be overwritten): create it.
            if (!written) {
                target = DocumentsContract.createDocument(resolver, parentDocUri, "application/json", fileName);
                if (target == null) throw new Exception("Could not create the backup file in that folder");
                try (OutputStream os = resolver.openOutputStream(target, "w")) {
                    if (os == null) throw new Exception("No output stream");
                    os.write(bytes);
                    os.flush();
                }
            }

            JSObject ret = new JSObject();
            ret.put("fileUri", target.toString());
            call.resolve(ret);
        } catch (SecurityException e) {
            call.reject("Access to the backup folder was lost. Please choose the folder again.", "NO_PERMISSION");
        } catch (Exception e) {
            call.reject("Backup failed: " + e.getMessage());
        }
    }

    private boolean hasWriteAccess(Uri treeUri) {
        for (UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
            if (p.getUri().equals(treeUri) && p.isWritePermission()) return true;
        }
        return false;
    }

    private Uri findChild(ContentResolver resolver, Uri treeUri, String parentDocId, String name) {
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME
        };
        try (Cursor c = resolver.query(childrenUri, projection, null, null, null)) {
            if (c == null) return null;
            while (c.moveToNext()) {
                if (name.equals(c.getString(1))) {
                    return DocumentsContract.buildDocumentUriUsingTree(treeUri, c.getString(0));
                }
            }
        } catch (Exception ignored) {
            // treat as "not found"
        }
        return null;
    }

    // "primary:Documents/Backups" -> "Internal storage/Documents/Backups"
    private String readableName(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            int colon = docId.indexOf(':');
            if (colon >= 0) {
                String volume = docId.substring(0, colon);
                String path = docId.substring(colon + 1);
                String root = "primary".equalsIgnoreCase(volume) ? "Internal storage" : "SD card (" + volume + ")";
                return path.isEmpty() ? root : root + "/" + path;
            }
            return docId;
        } catch (Exception e) {
            return treeUri.toString();
        }
    }
}

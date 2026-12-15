package it.dariotronic.ascolti;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Salva una copertina nella Galleria, in Immagini/Ascolti.
 *
 * Dal JavaScript (Capacitor.Plugins.ImageSaver):
 *  - save({ data, name, mime })  data: immagine in base64; name: nome del file senza estensione
 *                                → { path }: dove è stata salvata ("Pictures/Ascolti/…")
 * Da Android 10 passa da MediaStore (nessun permesso); prima scrive il file (serve il permesso della memoria,
 * che il JavaScript chiede prima) e lo fa vedere alla Galleria.
 */
@CapacitorPlugin(name = "ImageSaver")
public class ImageSaverPlugin extends Plugin {

    private static final String FOLDER = "Ascolti";

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        String name = call.getString("name", "copertina");
        String mime = call.getString("mime", "image/jpeg");
        if (data == null || data.isEmpty()) { call.reject("Nessuna immagine"); return; }
        if (!mime.startsWith("image/")) { call.reject("Non è un'immagine"); return; }
        String ext = mime.contains("png") ? ".png" : mime.contains("webp") ? ".webp" : ".jpg";
        String file = name.replaceAll("[\\\\/:*?\"<>|]+", " ").trim();
        if (file.isEmpty()) file = "copertina";
        if (file.length() > 100) file = file.substring(0, 100).trim();
        file += ext;

        byte[] bytes;
        try {
            int comma = data.indexOf(',');
            bytes = Base64.decode(comma >= 0 && data.startsWith("data:") ? data.substring(comma + 1) : data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Immagine non valida");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, file);
                v.put(MediaStore.Images.Media.MIME_TYPE, mime);
                v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + FOLDER);
                v.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri uri = cr.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
                if (uri == null) throw new Exception("MediaStore non disponibile");
                try (OutputStream out = cr.openOutputStream(uri)) {
                    if (out == null) throw new Exception("Non riesco a scrivere");
                    out.write(bytes);
                } catch (Exception e) {
                    cr.delete(uri, null, null);
                    throw e;
                }
                v.clear();
                v.put(MediaStore.Images.Media.IS_PENDING, 0);
                cr.update(uri, v, null, null);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), FOLDER);
                if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("Non riesco a creare la cartella");
                File out = new File(dir, file);
                // Stesso nome già presente: "Titolo (2).jpg", come fa Android con MediaStore
                String base = file.substring(0, file.length() - ext.length());
                for (int i = 2; out.exists(); i++) out = new File(dir, base + " (" + i + ")" + ext);
                try (FileOutputStream os = new FileOutputStream(out)) { os.write(bytes); }
                MediaScannerConnection.scanFile(getContext(), new String[] { out.getAbsolutePath() }, new String[] { mime }, null);
                file = out.getName();
            }
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Errore", e);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("path", Environment.DIRECTORY_PICTURES + "/" + FOLDER + "/" + file);
        call.resolve(ret);
    }
}

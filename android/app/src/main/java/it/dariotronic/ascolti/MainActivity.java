package it.dariotronic.ascolti;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugin dell'app: aggiornamento dentro l'app, "Condividi → Ascolti" e copertine salvate in Galleria
        registerPlugin(ApkUpdaterPlugin.class);
        registerPlugin(ShareReceiverPlugin.class);
        registerPlugin(ImageSaverPlugin.class);
        super.onCreate(savedInstanceState);
        ShareReceiverPlugin.handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        ShareReceiverPlugin.handleIntent(intent);
    }
}

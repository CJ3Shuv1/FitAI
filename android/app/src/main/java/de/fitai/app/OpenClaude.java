package de.fitai.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/** Öffnet den Link einer Kachel in der Claude-App, sonst im Browser. */
public class OpenClaude extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int slot = getIntent().getIntExtra("slot", -1);
        String url = slot < 0 || slot >= ClaudeLinks.COUNT ? "" : ClaudeLinks.target(this, slot);
        if (url.startsWith("https://")) {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE);
            try {
                startActivity(new Intent(view).setPackage("com.anthropic.claude"));
            } catch (ActivityNotFoundException noApp) {
                try {
                    startActivity(view);
                } catch (ActivityNotFoundException noBrowser) {
                    Toast.makeText(this, "Keine App kann diesen Link öffnen.", Toast.LENGTH_LONG).show();
                }
            }
        }
        finish();
    }
}

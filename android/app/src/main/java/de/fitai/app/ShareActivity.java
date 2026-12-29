package de.fitai.app;

import android.content.Intent;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Text aus „Teilen“ landet im Eingabefeld der To-do-Liste; gespeichert wird erst dort. */
public class ShareActivity extends LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        String title = getIntent().getStringExtra(Intent.EXTRA_SUBJECT);
        CharSequence text = getIntent().getCharSequenceExtra(Intent.EXTRA_TEXT);
        Uri.Builder url = new Uri.Builder().scheme("https").authority(getString(R.string.host)).path("/todo");
        if (title != null) url.appendQueryParameter("title", cut(title));
        if (text != null) url.appendQueryParameter("text", cut(text));
        return url.build();
    }

    private static String cut(CharSequence s) {
        return s.subSequence(0, Math.min(s.length(), 500)).toString();
    }
}

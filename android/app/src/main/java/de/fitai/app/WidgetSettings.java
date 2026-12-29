package de.fitai.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.LinearLayout;

/** Namen und Links der Claude-Kacheln; erscheint beim Hinzufügen und über das Zahnrad. */
public class WidgetSettings extends Activity {
    private final EditText[] names = new EditText[ClaudeLinks.COUNT];
    private final EditText[] links = new EditText[ClaudeLinks.COUNT];
    private int id;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setResult(RESULT_CANCELED, result());
        setContentView(R.layout.settings);
        LinearLayout list = findViewById(R.id.list);
        for (int i = 0; i < ClaudeLinks.COUNT; i++) {
            names[i] = field(list, ClaudeLinks.icon(i) + " Name (leer = keine Kachel)", ClaudeLinks.name(this, i), 24,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
            links[i] = field(list, "Link, z. B. claude.ai/project/…", ClaudeLinks.link(this, i), 0,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        }
        findViewById(R.id.save).setOnClickListener(this::save);
    }

    private EditText field(LinearLayout list, String hint, String value, int top, int type) {
        EditText e = new EditText(this);
        e.setId(View.generateViewId());
        e.setHint(hint);
        e.setText(value);
        e.setInputType(type);
        e.setSingleLine(true);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = Math.round(top * getResources().getDisplayMetrics().density);
        list.addView(e, p);
        return e;
    }

    private void save(View button) {
        String[] n = new String[ClaudeLinks.COUNT], l = new String[ClaudeLinks.COUNT];
        for (int i = 0; i < ClaudeLinks.COUNT; i++) {
            n[i] = names[i].getText().toString().trim();
            l[i] = ClaudeLinks.clean(links[i].getText().toString());
            if (l[i] == null) {
                links[i].setError("Nur Links von claude.ai");
                links[i].requestFocus();
                return;
            }
        }
        ClaudeLinks.save(this, n, l);
        FitWidget.updateAll(this);
        setResult(RESULT_OK, result());
        finish();
    }

    private Intent result() {
        return new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
    }
}

package de.fitai.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Startbildschirm-Widget: oben Bereiche von FitAI, unten Claude-Projekte. */
public class FitWidget extends AppWidgetProvider {
    private static final String[][] APP = {
        {"✅", "To-do", "/todo?neu=1"},
        {"🛒", "Einkauf", "/todo?liste=Einkauf"},
        {"🏋️", "Training", "/training"},
        {"🍽️", "Ernährung", "/nutrition"},
        {"🏍️", "Bikes", "/bikes"},
        {"🌙", "Schlaf", "/sleep"},
        {"📚", "Bücher", "/reading"},
        {"🧰", "Beruf", "/work"},
    };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) update(c, m, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        update(c, m, id);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, FitWidget.class))) update(c, m, id);
    }

    private static void update(Context c, AppWidgetManager m, int id) {
        // Im Hochformat gilt die größte gemeldete Höhe
        int height = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        m.updateAppWidget(id, build(c, height == 0 ? 250 : height));
    }

    static RemoteViews build(Context c, int height) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.removeAllViews(R.id.rows);
        v.setOnClickPendingIntent(R.id.title, app(c, "/hub"));
        v.setOnClickPendingIntent(R.id.settings, activity(c, new Intent(c, WidgetSettings.class), "settings"));

        int rows = height >= 230 ? 2 : 1;
        for (int r = 0; r < rows; r++) {
            RemoteViews row = row(c);
            for (int i = r * 4; i < r * 4 + 4; i++) row.addView(R.id.row, tile(c, R.layout.widget_tile, APP[i][0], APP[i][1], app(c, APP[i][2])));
            v.addView(R.id.rows, row);
        }
        if (height >= 130) {
            RemoteViews row = row(c);
            for (int i = 0; i < ClaudeLinks.COUNT; i++) {
                String target = ClaudeLinks.target(c, i);
                if (target.isEmpty()) continue;
                PendingIntent open = target.startsWith("/")
                    ? app(c, target)
                    : activity(c, new Intent(c, OpenClaude.class).putExtra("slot", i), "claude" + i);
                row.addView(R.id.row, tile(c, R.layout.widget_tile_claude, ClaudeLinks.icon(i), ClaudeLinks.name(c, i), open));
            }
            v.addView(R.id.rows, row);
        }
        return v;
    }

    private static RemoteViews row(Context c) {
        return new RemoteViews(c.getPackageName(), R.layout.widget_row);
    }

    private static RemoteViews tile(Context c, int layout, String icon, String name, PendingIntent open) {
        RemoteViews t = new RemoteViews(c.getPackageName(), layout);
        t.setTextViewText(R.id.icon, icon);
        t.setTextViewText(R.id.name, name);
        t.setOnClickPendingIntent(R.id.tile, open);
        return t;
    }

    private static PendingIntent app(Context c, String path) {
        Uri url = Uri.parse("https://" + c.getString(R.string.host) + path);
        return activity(c, new Intent(c, LauncherActivity.class).setAction(Intent.ACTION_VIEW).setData(url), path);
    }

    private static PendingIntent activity(Context c, Intent i, String key) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, key.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}

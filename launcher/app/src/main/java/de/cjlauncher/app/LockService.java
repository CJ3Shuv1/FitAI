package de.cjlauncher.app;

import android.accessibilityservice.AccessibilityService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Misst die Zeit in begrenzten Apps und sperrt sie. Speichert nur Minuten, keine Inhalte. */
public class LockService extends AccessibilityService {
    private static final String[] ADDRESS_BARS = {"url_bar", "location_bar_edit_text", "mozac_browser_toolbar_url_view", "omnibarTextInput", "url_field"};
    private final Set<String> browsers = new HashSet<>();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable tick = this::check;
    /** Browser → begrenzte Seite, auch wenn die Adresszeile gerade weggescrollt ist. */
    private final Map<String, String> sites = new HashMap<>();
    private Limits limits;
    private WindowManager wm;
    private View wall, cover;
    private String front = "", running;
    private long last;
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) {
                running = null;
                ui.removeCallbacks(tick);
                wall = remove(wall);
            } else check();
        }
    };

    static boolean enabled(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (s == null) return false;
        ComponentName me = new ComponentName(c, LockService.class);
        for (String x : s.split(":")) if (me.equals(ComponentName.unflattenFromString(x))) return true;
        return false;
    }

    @Override
    protected void onServiceConnected() {
        limits = new Limits(this);
        limits.started();
        wm = getSystemService(WindowManager.class);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(screen, f);
        check();
    }

    @Override
    public void onDestroy() {
        ui.removeCallbacks(tick);
        wall = remove(wall);
        cover = remove(cover);
        if (limits != null) unregisterReceiver(screen);
        super.onDestroy();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (limits == null) return;
        String pkg = e.getPackageName() == null ? "" : e.getPackageName().toString();
        int type = e.getEventType();
        if (type == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && !pkg.isEmpty()) front = pkg;
        if (system(pkg)) guard(getRootInActiveWindow());
        // Inhalte ändern sich ständig; nur bei Browsern zählt das (neue Adresse)
        if (type != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED || browsers.contains(pkg)) check();
    }

    // ---------- Messen ----------

    private void check() {
        ui.removeCallbacks(tick);
        if (!getSystemService(PowerManager.class).isInteractive()) {
            running = null;
            return;
        }
        String found = null, app = null;
        Rect small = null;
        boolean any = false;
        List<AccessibilityWindowInfo> windows = getWindows();
        for (AccessibilityWindowInfo w : windows) {
            if (w.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
            AccessibilityNodeInfo root = w.getRoot();
            if (root == null || root.getPackageName() == null) continue;
            any = true;
            String pkg = root.getPackageName().toString(), key = limited(pkg, root);
            if (key == null) continue;
            boolean pip = w.isInPictureInPictureMode();
            // Ein gesperrtes Fenster geht vor, sonst das große
            if (found == null || (limits.left(key) == 0 && limits.left(found) > 0) || (small != null && !pip && limits.left(found) > 0)) {
                found = key;
                app = pkg;
                small = null;
                if (pip) w.getBoundsInScreen(small = new Rect());
            }
        }
        if (!any && (found = limited(front, null)) != null) app = front;
        measure(found);
        boolean over = found != null && limits.left(found) == 0;
        cover(over ? small : null);
        if (over) {
            pause(app);
            if (small == null && wall == null) block(found, app);
        }
        if (found != null) ui.postDelayed(tick, 1000);
    }

    void measure(String now) {
        long t = SystemClock.elapsedRealtime();
        if (running != null) limits.add(running, Math.min(t - last, 5000));
        running = now;
        last = t;
    }

    private String limited(String pkg, AccessibilityNodeInfo root) {
        String key = pkg, address = root == null ? null : address(pkg, root);
        if (address != null) sites.put(pkg, Limits.site(address));
        if (sites.get(pkg) != null) key = sites.get(pkg);
        int[] r = limits.rule(key);
        return r[0] > 0 || r[1] > 0 ? key : null;
    }

    /** Geöffnete Seite im Browser; null ohne sichtbare Adresszeile und beim Tippen. */
    String address(String pkg, AccessibilityNodeInfo root) {
        for (String id : ADDRESS_BARS) {
            List<AccessibilityNodeInfo> n = root.findAccessibilityNodeInfosByViewId(pkg + ":id/" + id);
            if (n == null || n.isEmpty()) continue;
            browsers.add(pkg);
            return n.get(0).isFocused() || n.get(0).getText() == null ? null : n.get(0).getText().toString();
        }
        return null;
    }

    // ---------- Sperren ----------

    private void block(String key, String app) {
        String name = Limits.name(key);
        try {
            name = getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(key, 0)).toString();
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            // Nur im Browser genutzt: der bekannte Name reicht
        }
        wall(name, "Deine Zeit ist um. Weiter geht es " + limits.again(key) + ".");
        if (!app.equals(key)) {
            // Neuer Tab, sonst bliebe der ganze Browser an der gesperrten Seite hängen
            sites.remove(app);
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com")).setPackage(app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (RuntimeException e) {
                // Dann eben nur zur Startseite
            }
            ui.postDelayed(() -> performGlobalAction(GLOBAL_ACTION_HOME), 900);
        } else performGlobalAction(GLOBAL_ACTION_HOME);
    }

    private void pause(String app) {
        try {
            for (MediaController m : getSystemService(MediaSessionManager.class).getActiveSessions(new ComponentName(this, MusicAccess.class)))
                if (m.getPackageName().equals(app)) m.getTransportControls().pause();
        } catch (SecurityException e) {
            // Ohne Musikzugriff läuft der Ton im Bild-im-Bild weiter
        }
    }

    private void wall(String title, String text) {
        if (wall != null) return;
        LinearLayout l = Ui.box(this, true);
        l.setBackgroundColor(0xFF0B0C0D);
        l.setGravity(Gravity.CENTER_VERTICAL);
        int pad = Ui.dp(this, 32);
        l.setPadding(pad, pad, pad, pad);
        l.addView(Ui.text(this, title, 34, Color.WHITE));
        TextView t = Ui.text(this, text, 18, Ui.DIM);
        t.setPadding(0, Ui.dp(this, 12), 0, Ui.dp(this, 32));
        l.addView(t);
        l.addView(Ui.tap(this, "Zur Startseite", 20, Color.WHITE, () -> {
            performGlobalAction(GLOBAL_ACTION_HOME);
            wall = remove(wall);
            ui.postDelayed(tick, 1000);
        }));
        WindowManager.LayoutParams p = params(0);
        p.width = p.height = WindowManager.LayoutParams.MATCH_PARENT;
        wall = add(l, p);
    }

    /** Bild-im-Bild lässt sich nicht schließen, also schwarz abdecken; Wegwischen geht weiter. */
    private void cover(Rect r) {
        if (r == null) {
            cover = remove(cover);
            return;
        }
        WindowManager.LayoutParams p = params(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        p.gravity = Gravity.TOP | Gravity.LEFT;
        p.x = r.left;
        p.y = r.top;
        p.width = r.width();
        p.height = r.height();
        if (cover != null) {
            wm.updateViewLayout(cover, p);
            return;
        }
        View v = new View(this);
        v.setBackgroundColor(Color.BLACK);
        cover = add(v, p);
    }

    private static WindowManager.LayoutParams params(int flags) {
        return new WindowManager.LayoutParams(0, 0, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            flags | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT);
    }

    private View add(View v, WindowManager.LayoutParams p) {
        try {
            wm.addView(v, p);
            return v;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private View remove(View v) {
        if (v != null) wm.removeView(v);
        return null;
    }

    // ---------- Schutz vor dem Ausschalten ----------

    private static boolean system(String pkg) {
        return pkg.equals("com.android.settings") || pkg.equals("com.samsung.accessibility") || pkg.endsWith(".packageinstaller");
    }

    private void guard(AccessibilityNodeInfo root) {
        if (root == null || root.getPackageName() == null || !system(root.getPackageName().toString()) || !limits.guarded()) return;
        StringBuilder s = new StringBuilder();
        read(root, s, new int[] {400});
        if (!offSwitch(s.toString(), getString(R.string.lock_description))) return;
        performGlobalAction(GLOBAL_ACTION_HOME);
        wall("Gesperrt", "Der Schutz ist an. Aufheben kannst du ihn im Launcher unter „Zeitlimits“, das dauert 24 Stunden.");
    }

    /** Seite des Dienstes, App-Info oder Deinstallieren dieser App; Updates bleiben möglich. */
    static boolean offSwitch(String page, String description) {
        if (page.contains(description.substring(0, 37))) return true;
        String low = page.toLowerCase(Locale.ROOT);
        return page.contains("CJLauncher 2") && (low.contains("deinstall") || low.contains("uninstall") || low.contains("force stop") || low.contains("stoppen erzwingen") || low.contains("beenden erzwingen"));
    }

    private static void read(AccessibilityNodeInfo n, StringBuilder s, int[] budget) {
        if (n == null || budget[0]-- <= 0) return;
        if (n.getText() != null) s.append(n.getText()).append('\n');
        for (int i = 0; i < n.getChildCount(); i++) read(n.getChild(i), s, budget);
    }
}

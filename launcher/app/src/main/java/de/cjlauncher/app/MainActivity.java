package de.cjlauncher.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;
import androidx.viewpager.widget.PagerAdapter;
import androidx.viewpager.widget.ViewPager;
import java.text.Collator;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Der Startbildschirm: zwei Seiten, darüber App-Liste, Wetter und Einstellungen. */
public class MainActivity extends Activity {
    private static final String[][] AREAS = {
        {"Training", "/training"}, {"Ernährung", "/nutrition"}, {"Schlaf", "/sleep"},
        {"Finanzen", "/finance"}, {"Bikes", "/bikes"}, {"Sammlung", "/collection"},
        {"Bücher", "/reading"}, {"Beruf", "/work"}, {"Meine Welt", "/world"}, {"Analyse", "/analysis"},
    };
    /** Komponente → Name, alphabetisch. */
    Map<String, String> apps = new LinkedHashMap<>();
    Store store;
    private Limits limits;
    private FitAi fitai;
    private String draft = "";
    private JSONObject waiting;
    private LinearLayout answer;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root, over;
    private View shade;
    private ViewPager pager;
    private LinearLayout favs, music, low, list;
    private TextView weatherLine, song, play;
    private Month month;
    private Weather weather;
    private String tab = "To-do", query = "", screen = "";
    private final Set<String> openGroups = new HashSet<>();
    private MediaController player;
    private boolean musicSeen;
    private final MediaController.Callback playerChanges = new MediaController.Callback() {
        @Override
        public void onPlaybackStateChanged(PlaybackState s) {
            showMusic();
        }

        @Override
        public void onMetadataChanged(MediaMetadata m) {
            showMusic();
        }

        @Override
        public void onSessionDestroyed() {
            findPlayer();
        }
    };
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions = l -> findPlayer();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        store = new Store(this);
        limits = new Limits(this);
        fitai = new FitAi(this);
        root = new FrameLayout(this);
        shade = new View(this);
        shade.setBackgroundColor(Color.BLACK);
        root.addView(shade);
        pager = new ViewPager(this);
        pager.setAdapter(new Pages(page1(), page2()));
        pager.addOnPageChangeListener(new ViewPager.SimpleOnPageChangeListener() {
            @Override
            public void onPageScrolled(int page, float offset, int px) {
                shade(page + offset);
            }
        });
        root.addView(pager);
        over = new FrameLayout(this);
        over.setBackgroundColor(0xFF0B0C0D);
        over.setClickable(true);
        over.setVisibility(View.GONE);
        root.addView(over);
        setContentView(root);
        edgeToEdge();
        shade(0);
        String cached = store.p.getString("weather", null);
        if (cached != null) setWeather(cached);
    }

    @SuppressWarnings("deprecation")
    private void edgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int t, b, l, r;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                t = i.top;
                b = i.bottom;
                l = i.left;
                r = i.right;
            } else {
                t = in.getSystemWindowInsetTop();
                b = in.getSystemWindowInsetBottom();
                l = in.getSystemWindowInsetLeft();
                r = in.getSystemWindowInsetRight();
            }
            pager.setPadding(l, t, r, b);
            over.setPadding(l + dp(24), t + dp(12), r + dp(24), b);
            return in;
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        loadApps();
        if (screen.equals("limits")) openLimits();
        else if (screen.equals("apps")) showList();
        month.refresh();
        loadTodos();
        loadWeather(false);
        try {
            getSystemService(MediaSessionManager.class).addOnActiveSessionsChangedListener(sessions, musicAccess());
        } catch (SecurityException e) {
            // Noch nicht erlaubt: dann gibt es keine Musikzeile
        }
        findPlayer();
    }

    @Override
    protected void onStop() {
        super.onStop();
        getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(sessions);
        if (player != null) player.unregisterCallback(playerChanges);
        player = null;
        musicSeen = false;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        close();
        pager.setCurrentItem(0);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (over.getVisibility() == View.VISIBLE) close();
        else pager.setCurrentItem(0);
    }

    // ---------- Seite 1 ----------

    private View page1() {
        GestureDetector up = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onFling(MotionEvent a, MotionEvent b, float vx, float vy) {
                if (vy > -dp(500) || Math.abs(vy) < Math.abs(vx) * 1.5f) return false;
                openApps();
                return true;
            }
        });
        FrameLayout page = new FrameLayout(this) {
            @Override
            public boolean dispatchTouchEvent(MotionEvent e) {
                // Nach dem Wischen darf die App unter dem Finger nicht mehr starten
                if (up.onTouchEvent(e) && e.getActionMasked() == MotionEvent.ACTION_UP) e.setAction(MotionEvent.ACTION_CANCEL);
                return super.dispatchTouchEvent(e);
            }
        };
        page.setOnLongClickListener(v -> {
            openSettings();
            return true;
        });
        LinearLayout l = Ui.box(this, true);
        l.setPadding(dp(28), dp(36), dp(28), 0);
        TextClock clock = Ui.style(new TextClock(this), 84, Color.WHITE);
        clock.setFormat24Hour("H:mm");
        clock.setFormat12Hour("h:mm");
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        clock.setLetterSpacing(-0.04f);
        clock.setIncludeFontPadding(false);
        TextClock date = Ui.style(new TextClock(this), 17, Color.WHITE);
        date.setFormat24Hour("EEEE, d. MMMM");
        date.setFormat12Hour("EEEE, d. MMMM");
        date.setPadding(0, dp(6), 0, 0);
        weatherLine = Ui.tap(this, "Wetter einrichten", 17, Color.WHITE, this::openWeather);
        l.addView(clock);
        l.addView(date);
        l.addView(weatherLine, Ui.lp(-2, -2, 0));
        l.addView(new View(this), Ui.lp(-1, 0, 1));
        music = Ui.box(this, false);
        music.setGravity(Gravity.CENTER_VERTICAL);
        song = Ui.tap(this, "", 15, Color.WHITE, this::openPlayer);
        song.setSingleLine(true);
        song.setEllipsize(TextUtils.TruncateAt.END);
        play = Ui.tap(this, "", 15, Color.WHITE, this::toggleMusic);
        play.setTypeface(Typeface.DEFAULT_BOLD);
        play.setPadding(dp(14), 0, dp(14), 0);
        TextView skip = Ui.tap(this, "Weiter", 15, Color.WHITE, () -> {
            if (player != null) player.getTransportControls().skipToNext();
        });
        skip.setContentDescription("Nächster Titel");
        music.addView(song, Ui.lp(0, -2, 1));
        music.addView(play);
        music.addView(skip);
        music.setVisibility(View.GONE);
        favs = Ui.box(this, true);
        l.addView(favs);
        l.addView(music, Ui.lp(-1, -2, 0));
        l.addView(Ui.tap(this, "Eintragen oder fragen", 17, Ui.DIM, this::openInput), Ui.lp(-1, -2, 0));
        FrameLayout handle = new FrameLayout(this);
        View bar = new View(this);
        bar.setBackgroundColor(0xA0FFFFFF);
        handle.addView(bar, new FrameLayout.LayoutParams(dp(36), dp(4), Gravity.CENTER));
        Ui.press(handle, this::openApps);
        handle.setContentDescription("Alle Apps");
        l.addView(handle, Ui.lp(-1, dp(48), 0));
        page.addView(l);
        return page;
    }

    private void showFavs() {
        List<String> chosen = store.favs();
        if (chosen == null) store.favs(chosen = defaults());
        favs.removeAllViews();
        for (String id : chosen) {
            if (!apps.containsKey(id)) continue;
            TextView t = Ui.tap(this, apps.get(id), 26, Color.WHITE, () -> launch(id));
            t.setSingleLine(true);
            t.setEllipsize(TextUtils.TruncateAt.END);
            t.setOnLongClickListener(v -> {
                favMenu(id);
                return true;
            });
            favs.addView(t, Ui.lp(-1, dp(52), 0));
        }
        if (favs.getChildCount() == 0) favs.addView(Ui.tap(this, "Apps auswählen", 20, Color.WHITE, this::pickFavs));
    }

    private List<String> defaults() {
        List<String> l = new ArrayList<>();
        for (Intent i : new Intent[] {new Intent(Intent.ACTION_DIAL), getPackageManager().getLaunchIntentForPackage("com.whatsapp"), new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)}) {
            ComponentName c = i == null ? null : i.resolveActivity(getPackageManager());
            if (c == null) continue;
            for (String id : apps.keySet())
                if (id.startsWith(c.getPackageName() + "/") && !l.contains(id)) {
                    l.add(id);
                    break;
                }
        }
        return l;
    }

    private void favMenu(String id) {
        menu(apps.get(id), new String[] {"Nach oben", "Von der Startseite nehmen", "Schnellauswahl ändern"}, i -> {
            List<String> l = store.favs();
            int at = l.indexOf(id);
            if (i == 0 && at > 0) l.add(at - 1, l.remove(at));
            if (i == 1) l.remove(id);
            store.favs(l);
            showFavs();
            if (i == 2) pickFavs();
        });
    }

    private void pickFavs() {
        List<String> old = store.favs();
        pick("Schnellauswahl (höchstens " + Store.MAX_FAVS + ")", old == null ? new ArrayList<>() : old, Store.MAX_FAVS, l -> {
            store.favs(l);
            showFavs();
        });
    }

    // ---------- Wetter ----------

    private void loadWeather(boolean force) {
        String lat = store.p.getString("lat", null), lon = store.p.getString("lon", null);
        if (lat == null || (!force && System.currentTimeMillis() - store.p.getLong("weatherAt", 0) < 20 * 60_000)) return;
        new Thread(() -> {
            try {
                String json = Weather.get(Weather.url(lat, lon));
                Weather.parse(json);
                ui.post(() -> {
                    store.p.edit().putString("weather", json).putLong("weatherAt", System.currentTimeMillis()).apply();
                    setWeather(json);
                });
            } catch (Exception e) {
                // Kein Netz: Altes verschwindet nach drei Stunden, damit nichts Falsches stehen bleibt
                ui.post(() -> {
                    if (System.currentTimeMillis() - store.p.getLong("weatherAt", 0) > 3 * 3600_000) weatherLine.setText("Wetter nicht erreichbar");
                });
            }
        }).start();
    }

    void setWeather(String json) {
        try {
            weather = Weather.parse(json);
            weatherLine.setText(weather.now);
        } catch (org.json.JSONException e) {
            weather = null;
        }
    }

    private void openWeather() {
        if (store.p.getString("lat", null) == null) {
            askPlace();
            return;
        }
        LinearLayout l = open("weather", store.p.getString("place", "Wetter"), "Ort", this::askPlace);
        if (weather == null) l.addView(Ui.text(this, "Noch keine Daten.", 17, Ui.DIM));
        else for (String[] h : weather.hours) l.addView(Ui.row(this, h[0] + "   " + h[1], h[2] + (h[3].isEmpty() ? "" : ", " + h[3]), () -> {}));
        l.addView(Ui.text(this, "Prozent = Regenwahrscheinlichkeit. Daten: Open-Meteo.com", 13, Ui.DIM));
    }

    private void askPlace() {
        ask("Ort für das Wetter", new String[] {"Ort"}, new String[] {store.p.getString("place", "")}, v -> {
            if (v[0].isEmpty()) return;
            new Thread(() -> {
                String[] found = null;
                String problem = "Ort nicht gefunden.";
                try {
                    found = Weather.find(v[0]);
                } catch (Exception e) {
                    problem = "Keine Verbindung.";
                }
                String[] f = found;
                String p = problem;
                ui.post(() -> {
                    if (f == null) {
                        say(p);
                        return;
                    }
                    store.p.edit().putString("place", f[0]).putString("lat", f[1]).putString("lon", f[2]).remove("weather").apply();
                    weather = null;
                    weatherLine.setText("…");
                    close();
                    loadWeather(true);
                });
            }).start();
        });
    }

    // ---------- Musik ----------

    private ComponentName musicAccess() {
        return new ComponentName(this, MusicAccess.class);
    }

    private void findPlayer() {
        MediaController found = null;
        try {
            for (MediaController c : getSystemService(MediaSessionManager.class).getActiveSessions(musicAccess())) {
                if (found == null || (playing(c) && !playing(found))) found = c;
            }
        } catch (SecurityException e) {
            // Nicht erlaubt
        }
        if (player != null) player.unregisterCallback(playerChanges);
        player = found;
        if (player != null) player.registerCallback(playerChanges, ui);
        showMusic();
    }

    private static boolean playing(MediaController c) {
        PlaybackState s = c.getPlaybackState();
        return s != null && (s.getState() == PlaybackState.STATE_PLAYING || s.getState() == PlaybackState.STATE_BUFFERING);
    }

    private void showMusic() {
        boolean on = player != null && playing(player);
        // Nach „Pause“ bleibt die Zeile stehen, damit man weiterhören kann
        musicSeen = on || (musicSeen && player != null);
        music.setVisibility(musicSeen ? View.VISIBLE : View.GONE);
        if (!musicSeen) return;
        MediaMetadata m = player.getMetadata();
        String title = m == null ? null : m.getString(MediaMetadata.METADATA_KEY_TITLE), artist = m == null ? null : m.getString(MediaMetadata.METADATA_KEY_ARTIST);
        song.setText(title == null ? "Musik" : artist == null || artist.isEmpty() ? title : title + ", " + artist);
        play.setText(on ? "Pause" : "Abspielen");
    }

    private void toggleMusic() {
        if (player == null) return;
        if (playing(player)) player.getTransportControls().pause();
        else player.getTransportControls().play();
    }

    private void openPlayer() {
        Intent i = player == null ? null : getPackageManager().getLaunchIntentForPackage(player.getPackageName());
        if (i != null) start(i);
    }

    // ---------- Seite 2 ----------

    private View page2() {
        LinearLayout l = Ui.box(this, true);
        l.setPadding(dp(20), dp(8), dp(20), 0);
        month = new Month(this);
        l.addView(month, Ui.lp(-1, 0, 1));
        View line = new View(this);
        line.setBackgroundColor(Ui.LINE);
        LinearLayout.LayoutParams p = Ui.lp(-1, dp(1), 0);
        p.topMargin = dp(8);
        l.addView(line, p);
        low = Ui.box(this, true);
        l.addView(low, Ui.lp(-1, 0, 1));
        showLow();
        return l;
    }

    private void showLow() {
        low.removeAllViews();
        LinearLayout tabs = Ui.box(this, false);
        for (String t : new String[] {"To-do", "FitAI", "Claude"}) {
            TextView v = Ui.tap(this, t, 16, t.equals(tab) ? Color.WHITE : Ui.DIM, () -> {
                tab = t;
                showLow();
            });
            if (t.equals(tab)) v.setTypeface(Typeface.DEFAULT_BOLD);
            v.setSelected(t.equals(tab));
            v.setPadding(0, 0, dp(28), 0);
            tabs.addView(v);
        }
        low.addView(tabs);
        LinearLayout body = scroll(low);
        if (tab.equals("FitAI")) {
            LinearLayout row = null;
            for (int i = 0; i < AREAS.length; i++) {
                if (i % 2 == 0) body.addView(row = Ui.box(this, false));
                String[] a = AREAS[i];
                row.addView(Ui.tap(this, a[0], 17, Color.WHITE, () -> fitai(a[1])), Ui.lp(0, -2, 1));
            }
        } else if (tab.equals("Claude")) {
            body.addView(Ui.row(this, "Frage stellen", "neuer Chat", () -> claude("https://claude.ai/new")));
            List<Store.Link> links = store.links();
            for (int i = 0; i < links.size(); i++) {
                Store.Link x = links.get(i);
                int at = i;
                View v = Ui.row(this, x.name, x.note, () -> {
                    if (x.url.isEmpty() && x.note.equals("Projekt")) editLink(at);
                    else claude(x.url);
                });
                v.setOnLongClickListener(w -> {
                    editLink(at);
                    return true;
                });
                body.addView(v);
            }
            body.addView(Ui.tap(this, "Projekt hinzufügen", 15, Ui.DIM, () -> editLink(-1)));
        } else {
            todos(body);
        }
    }

    private void editLink(int at) {
        List<Store.Link> l = store.links();
        Store.Link x = at < 0 ? new Store.Link("", "Projekt", "") : l.get(at);
        ask(at < 0 ? "Neues Projekt" : x.name + " (Name leeren = löschen)", new String[] {"Name", "Hinweis", "Link: Projekt auf claude.ai öffnen, Adresse kopieren"}, new String[] {x.name, x.note, x.url}, v -> {
            String url = cleanLink(v[2]);
            if (url == null) {
                say("Das ist kein Link von claude.ai.");
                return;
            }
            if (v[0].isEmpty()) {
                if (at >= 0) l.remove(at);
            } else {
                Store.Link n = new Store.Link(v[0], v[1], url);
                if (at < 0) l.add(n);
                else l.set(at, n);
            }
            store.links(l);
            showLow();
        });
    }

    /** "" für leer, null wenn der Link nicht zu claude.ai gehört. */
    static String cleanLink(String input) {
        String s = input.trim();
        if (s.isEmpty()) return "";
        if (!s.contains("://")) s = "https://" + s;
        Uri u = Uri.parse(s);
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        return "https".equalsIgnoreCase(u.getScheme()) && u.getUserInfo() == null && (host.equals("claude.ai") || host.equals("www.claude.ai")) ? s : null;
    }

    private void claude(String url) {
        String pkg = "com.anthropic.claude";
        if (url.isEmpty()) {
            Intent app = getPackageManager().getLaunchIntentForPackage(pkg);
            if (app != null) {
                start(app);
                return;
            }
            url = "https://claude.ai";
        }
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(new Intent(view).setPackage(pkg));
        } catch (RuntimeException e) {
            start(view);
        }
    }

    private void fitai(String path) {
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(FitAi.base + path)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(new Intent(view).setClassName("de.fitai.app", "com.google.androidbrowserhelper.trusted.LauncherActivity"));
        } catch (RuntimeException e) {
            start(view);
        }
    }

    // ---------- To-dos aus FitAI ----------

    private void loadTodos() {
        if (!fitai.signedIn()) return;
        fitai.call(json("op", "list"), (ok, error) -> {
            // Abgemeldet oder neue Liste; ohne Netz bleibt die alte stehen
            if (tab.equals("To-do") && (ok != null || !fitai.signedIn())) showLow();
        });
    }

    private void todos(LinearLayout body) {
        if (!fitai.signedIn()) {
            body.addView(Ui.row(this, "Mit FitAI anmelden", "", this::login));
            body.addView(Ui.text(this, "Danach stehen hier deine To-dos.", 14, Ui.DIM));
            return;
        }
        body.addView(Ui.tap(this, "Neu …", 17, Ui.DIM, this::openInput));
        JSONObject list = fitai.cached();
        JSONArray a = list.optJSONArray("todos");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            LinearLayout r = Ui.box(this, false);
            TextView tick = Ui.tap(this, "○", 22, Color.WHITE, () -> {});
            tick.setContentDescription("Erledigt: " + t.optString("titel"));
            tick.setGravity(Gravity.CENTER_VERTICAL);
            tick.setPadding(0, 0, dp(12), 0);
            LinearLayout text = Ui.row(this, t.optString("titel"), t.optString("note"), () -> fitai(t.optBoolean("bike") ? "/bikes" : "/todo"));
            if (t.optBoolean("wichtig")) ((TextView) text.getChildAt(0)).setTypeface(Typeface.DEFAULT_BOLD);
            tick.setOnClickListener(v -> finish(t, tick, text));
            r.addView(tick);
            r.addView(text, Ui.lp(0, -2, 1));
            body.addView(r);
        }
        if (a != null && a.length() == 0) body.addView(Ui.text(this, "Alles erledigt.", 17, Ui.DIM));
        int shop = list.optInt("shopping");
        body.addView(Ui.row(this, "Einkaufsliste", shop == 0 ? "leer" : String.valueOf(shop), () -> fitai("/todo?liste=Einkauf")));
    }

    private void finish(JSONObject t, TextView tick, View row) {
        tick.setText("●");
        tick.setEnabled(false);
        row.setAlpha(0.5f);
        JSONObject body = json("op", "done", "id", t.optString("id"), "bike", t.optBoolean("bike"));
        fitai.call(body, (ok, error) -> {
            if (ok == null) {
                say(error);
                showLow();
                return;
            }
            // Kurz stehen lassen: noch ein Tipp nimmt es zurück
            tick.setEnabled(true);
            tick.setContentDescription("Rückgängig: " + t.optString("titel"));
            Runnable reload = this::loadTodos;
            tick.setOnClickListener(v -> {
                ui.removeCallbacks(reload);
                tick.setEnabled(false);
                fitai.call(json("op", "undo", "undo", ok.optJSONArray("undo")), (o, e) -> {
                    if (e != null) say(e);
                    loadTodos();
                });
            });
            ui.postDelayed(reload, 4000);
        });
    }

    private void login() {
        LinearLayout l = open("login", "FitAI-Konto", null, null);
        EditText mail = input("E-Mail", ""), pass = input("Passwort", "");
        mail.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        mail.setAutofillHints(View.AUTOFILL_HINT_EMAIL_ADDRESS);
        pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        pass.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
        l.addView(mail);
        l.addView(pass);
        TextView go = Ui.tap(this, "Anmelden", 20, Color.WHITE, () -> {});
        go.setOnClickListener(v -> {
            go.setEnabled(false);
            go.setText("Anmelden …");
            fitai.login(mail.getText().toString().trim(), pass.getText().toString(), (ok, error) -> {
                if (ok == null) {
                    say(error);
                    go.setEnabled(true);
                    go.setText("Anmelden");
                    return;
                }
                close();
                showLow();
                loadTodos();
                if (!draft.isEmpty()) openInput();
            });
        });
        l.addView(go);
        l.addView(Ui.text(this, "Dieselben Daten wie in der FitAI-App. Das Passwort wird nicht gespeichert.", 13, Ui.DIM));
    }

    // ---------- Eingabezeile ----------

    private void openInput() {
        if (!fitai.signedIn()) {
            login();
            return;
        }
        LinearLayout l = open("input", "Eintragen oder fragen", null, null);
        EditText e = input("Schule Donnerstag 9 Uhr", draft);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES | InputType.TYPE_TEXT_FLAG_AUTO_CORRECT);
        e.setImeOptions(EditorInfo.IME_ACTION_SEND);
        e.setSelection(draft.length());
        e.setOnEditorActionListener((v, id, k) -> {
            // Bei echten Tastaturen kommt Enter zweimal an (drücken, loslassen)
            if (k == null || k.getAction() == android.view.KeyEvent.ACTION_DOWN) send(e);
            return true;
        });
        l.addView(e);
        l.addView(Ui.tap(this, "Senden", 20, Color.WHITE, () -> send(e)));
        answer = Ui.box(this, true);
        l.addView(answer);
        l.addView(Ui.text(this, "Zum Beispiel:\nZahnarzt 15.1. um 9\nMilch und Eier kaufen\nBankdrücken 80 kg 3x8\nDöner gegessen\nUrlaub 3.2. bis 7.2.\nWie lange kocht Reis?\n\nMit „Alltag: …“ geht es immer an dieses Claude-Projekt, mit „Todo: …“ immer in die To-dos.", 14, Ui.DIM));
        e.requestFocus();
        e.postDelayed(() -> getSystemService(InputMethodManager.class).showSoftInput(e, 0), 150);
    }

    private void send(EditText e) {
        String text = e.getText().toString().trim();
        if (text.isEmpty() || !e.isEnabled()) return;
        draft = text;
        e.setEnabled(false);
        answer.removeAllViews();
        answer.addView(Ui.text(this, "Wird eingetragen …", 17, Ui.DIM));
        JSONArray names = new JSONArray();
        for (Store.Link x : store.links()) if (x.note.equals("Projekt")) names.put(x.name);
        LinearLayout box = answer;
        fitai.call(json("op", "add", "text", text, "projects", names), (ok, error) -> {
            e.setEnabled(true);
            box.removeAllViews();
            if (ok == null) {
                box.addView(Ui.text(this, error, 17, Color.WHITE));
                if (!fitai.signedIn()) box.addView(Ui.tap(this, "Anmelden", 17, Color.WHITE, this::login));
                return;
            }
            draft = "";
            e.setText("");
            e.requestFocus();
            JSONObject claude = ok.optJSONObject("claude");
            if (claude != null) {
                close();
                ask(claude.isNull("project") ? null : claude.optString("project"), claude.optString("text"));
                return;
            }
            loadTodos();
            JSONObject event = ok.optJSONObject("calendar");
            if (event == null) {
                result(box, ok, null, null);
                return;
            }
            if (canWrite()) enter(box, ok);
            else {
                waiting = ok;
                requestPermissions(new String[] {Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR}, 2);
            }
        });
    }

    private boolean canWrite() {
        return checkSelfPermission(Manifest.permission.WRITE_CALENDAR) == PackageManager.PERMISSION_GRANTED
            && checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    /** Termin in den Kalender schreiben, sonst das ausgefüllte Formular öffnen. */
    private void enter(LinearLayout box, JSONObject ok) {
        JSONObject event = ok.optJSONObject("calendar");
        Uri u = canWrite() ? Events.add(this, event) : null;
        month.refresh();
        result(box, ok, u, u != null ? "Steht im Kalender." : "Im Kalender noch speichern.");
        if (u == null) start(Events.form(event));
    }

    private void result(LinearLayout box, JSONObject ok, Uri event, String note) {
        box.removeAllViews();
        box.addView(Ui.text(this, ok.optString("message"), 20, Color.WHITE));
        if (note != null) box.addView(Ui.text(this, note, 14, Ui.DIM));
        JSONArray undo = ok.optJSONArray("undo");
        if (undo == null && event == null) return;
        box.addView(Ui.tap(this, "Rückgängig", 17, Color.WHITE, () -> {
            box.removeAllViews();
            if (undo == null) {
                Events.remove(this, event);
                month.refresh();
                box.addView(Ui.text(this, "Rückgängig gemacht.", 17, Ui.DIM));
                return;
            }
            fitai.call(json("op", "undo", "undo", undo), (o, error) -> {
                if (error != null) {
                    say(error);
                    result(box, ok, event, note);
                    return;
                }
                if (event != null) Events.remove(this, event);
                month.refresh();
                loadTodos();
                box.addView(Ui.text(this, "Rückgängig gemacht.", 17, Ui.DIM));
            });
        }));
    }

    /** Projekt mit Link: öffnen und Frage in die Zwischenablage. Sonst neuer Chat mit der Frage darin. */
    private void ask(String project, String text) {
        for (Store.Link x : store.links()) {
            if (!x.name.equals(project) || x.url.isEmpty()) continue;
            getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Frage", text));
            say("Frage kopiert: In „" + x.name + "“ einfügen und senden.");
            claude(x.url);
            return;
        }
        claude("https://claude.ai/new?q=" + Uri.encode(text));
    }

    private static JSONObject json(Object... pairs) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < pairs.length; i += 2) o.put((String) pairs[i], pairs[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return o;
    }

    // ---------- Alle Apps ----------

    void loadApps() {
        PackageManager pm = getPackageManager();
        new Thread(() -> {
            List<String[]> l = new ArrayList<>();
            for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
                if (r.activityInfo.packageName.equals(getPackageName())) continue;
                l.add(new String[] {new ComponentName(r.activityInfo.packageName, r.activityInfo.name).flattenToString(), r.loadLabel(pm).toString()});
            }
            Collator order = Collator.getInstance(Locale.GERMAN);
            l.sort((a, b) -> order.compare(a[1], b[1]));
            Map<String, String> m = new LinkedHashMap<>();
            for (String[] a : l) m.put(a[0], a[1]);
            ui.post(() -> {
                if (m.equals(apps) && favs.getChildCount() > 0) return;
                apps = m;
                showFavs();
                if (screen.equals("apps")) showList();
            });
        }).start();
    }

    private void openApps() {
        query = "";
        LinearLayout l = open("apps", "Apps", "Neue Gruppe", this::newGroup);
        EditText q = input("Suchen", "");
        q.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        q.setImeOptions(EditorInfo.IME_ACTION_GO);
        q.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int a, int b, int c) {}

            @Override
            public void onTextChanged(CharSequence s, int a, int b, int c) {
                query = s.toString().trim().toLowerCase(Locale.GERMAN);
                showList();
            }

            @Override
            public void afterTextChanged(Editable s) {}
        });
        q.setOnEditorActionListener((v, id, e) -> {
            if (!query.isEmpty() && list.getChildCount() > 0) list.getChildAt(0).performClick();
            return true;
        });
        ((LinearLayout) over.getChildAt(0)).addView(q, 1);
        list = l;
        showList();
    }

    private void showList() {
        list.removeAllViews();
        if (!query.isEmpty()) {
            for (String id : apps.keySet()) if (apps.get(id).toLowerCase(Locale.GERMAN).contains(query)) list.addView(appRow(id, 0));
            for (String[] a : AREAS) if (a[0].toLowerCase(Locale.GERMAN).contains(query)) list.addView(Ui.row(this, a[0], "FitAI", () -> fitai(a[1])));
            for (Store.Link x : store.links())
                if (x.name.toLowerCase(Locale.GERMAN).contains(query)) list.addView(Ui.row(this, x.name, "Claude", () -> claude(x.url)));
            if (list.getChildCount() == 0) list.addView(Ui.text(this, "Nichts gefunden.", 17, Ui.DIM));
            return;
        }
        Set<String> grouped = new HashSet<>();
        for (Store.Group g : store.groups()) {
            List<String> in = new ArrayList<>();
            for (String id : apps.keySet()) if (g.apps.contains(id)) in.add(id);
            grouped.addAll(in);
            boolean open = openGroups.contains(g.name);
            LinearLayout r = Ui.row(this, g.name, (open ? "▾ " : "▸ ") + in.size(), () -> {
                if (!openGroups.remove(g.name)) openGroups.add(g.name);
                showList();
            });
            ((TextView) r.getChildAt(0)).setTypeface(Typeface.DEFAULT_BOLD);
            r.setContentDescription("Gruppe " + g.name + ", " + in.size() + " Apps, " + (open ? "offen" : "zu"));
            r.setOnLongClickListener(v -> {
                groupMenu(g);
                return true;
            });
            list.addView(r);
            if (open) for (String id : in) list.addView(appRow(id, dp(20)));
        }
        for (String id : apps.keySet()) if (!grouped.contains(id)) list.addView(appRow(id, 0));
    }

    private View appRow(String id, int indent) {
        View r = Ui.row(this, apps.get(id), limits.note(pkg(id)), () -> launch(id));
        r.setPadding(indent, 0, 0, 0);
        r.setOnLongClickListener(v -> {
            appMenu(id);
            return true;
        });
        return r;
    }

    private void appMenu(String id) {
        List<String> f = store.favs() == null ? new ArrayList<>() : store.favs();
        boolean on = f.contains(id);
        menu(apps.get(id), new String[] {on ? "Von der Startseite nehmen" : "Auf die Startseite", "In eine Gruppe", "Zeitlimit", "App-Info", "Deinstallieren"}, i -> {
            Uri pkg = Uri.fromParts("package", ComponentName.unflattenFromString(id).getPackageName(), null);
            if (i == 0) {
                if (on) f.remove(id);
                else if (f.size() < Store.MAX_FAVS) f.add(id);
                else say("Vorne sind schon " + Store.MAX_FAVS + " Apps. Nimm erst eine heraus.");
                store.favs(f);
                showFavs();
            } else if (i == 1) groupFor(id);
            else if (i == 2) editLimit(pkg(id), apps.get(id));
            else start(new Intent(i == 3 ? Settings.ACTION_APPLICATION_DETAILS_SETTINGS : Intent.ACTION_DELETE, pkg));
        });
    }

    private void groupFor(String id) {
        List<String> names = new ArrayList<>();
        for (Store.Group g : store.groups()) names.add(g.name);
        int own = names.size();
        names.add("Neue Gruppe …");
        names.add("Keine Gruppe");
        menu(apps.get(id), names.toArray(new String[0]), i -> {
            if (i == own) ask("Neue Gruppe", new String[] {"Name, z. B. Entertainment"}, new String[] {""}, v -> {
                if (!v[0].isEmpty()) store.move(id, v[0]);
                showList();
            });
            else {
                store.move(id, i < own ? names.get(i) : null);
                showList();
            }
        });
    }

    private void newGroup() {
        ask("Neue Gruppe", new String[] {"Name, z. B. Entertainment"}, new String[] {""}, v -> {
            if (!v[0].isEmpty()) fillGroup(v[0], new ArrayList<>());
        });
    }

    private void fillGroup(String name, List<String> old) {
        pick(name, old, Integer.MAX_VALUE, chosen -> {
            for (String id : old) if (!chosen.contains(id)) store.move(id, null);
            for (String id : chosen) if (!old.contains(id)) store.move(id, name);
            openGroups.add(name);
            showList();
        });
    }

    private void groupMenu(Store.Group g) {
        menu(g.name, new String[] {"Apps auswählen", "Umbenennen", "Gruppe auflösen"}, i -> {
            if (i == 0) fillGroup(g.name, g.apps);
            else if (i == 1) ask("Umbenennen", new String[] {"Name"}, new String[] {g.name}, v -> {
                if (v[0].isEmpty()) return;
                for (String id : g.apps) store.move(id, v[0]);
                showList();
            });
            else {
                for (String id : g.apps) store.move(id, null);
                showList();
            }
        });
    }

    private void launch(String id) {
        start(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(ComponentName.unflattenFromString(id)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED));
        close();
    }

    // ---------- Einstellungen ----------

    private void openSettings() {
        LinearLayout l = open("settings", "Einstellungen", null, null);
        l.addView(Ui.row(this, "Hintergrund wählen", "eigenes Foto", () -> start(Intent.createChooser(new Intent(Intent.ACTION_SET_WALLPAPER), "Hintergrund wählen"))));
        l.addView(Ui.text(this, "Hintergrund abdunkeln", 17, Color.WHITE));
        SeekBar dim = new SeekBar(this);
        dim.setMax(80);
        dim.setProgress(store.p.getInt("dim", 20));
        dim.setContentDescription("Hintergrund abdunkeln");
        dim.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar s, int v, boolean user) {
                store.p.edit().putInt("dim", v).apply();
                shade(pager.getCurrentItem());
                over.setBackgroundColor(user ? Color.TRANSPARENT : 0xFF0B0C0D);
            }

            @Override
            public void onStartTrackingTouch(SeekBar s) {}

            @Override
            public void onStopTrackingTouch(SeekBar s) {
                over.setBackgroundColor(0xFF0B0C0D);
            }
        });
        l.addView(dim, Ui.lp(-1, dp(48), 0));
        l.addView(Ui.row(this, "Zeitlimits und Sperre", LockService.enabled(this) ? "an" : "aus", this::openLimits));
        l.addView(Ui.row(this, "Schnellauswahl", "Apps auf Seite 1", this::pickFavs));
        l.addView(Ui.row(this, "Ort für das Wetter", store.p.getString("place", "fehlt"), this::askPlace));
        boolean cal = checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
        l.addView(Ui.row(this, "Termine im Kalender zeigen", cal ? "erlaubt" : "erlauben", () -> {
            if (!cal) requestPermissions(new String[] {Manifest.permission.READ_CALENDAR}, 1);
        }));
        String on = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        l.addView(Ui.row(this, "Musik steuern", on != null && on.contains(getPackageName() + "/") ? "erlaubt" : "erlauben", () -> menu("Musik steuern",
            new String[] {"Zugriff erlauben", "Ist der Schalter grau? App-Info öffnen, dann ⋮ und „Eingeschränkte Einstellungen zulassen“"},
            i -> start(i == 0 ? new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))))));
        l.addView(Ui.row(this, "FitAI-Konto", fitai.signedIn() ? "abmelden" : "anmelden", () -> {
            if (!fitai.signedIn()) {
                login();
                return;
            }
            fitai.signOut();
            showLow();
            openSettings();
        }));
        l.addView(Ui.row(this, "Als Startbildschirm festlegen", "", () -> start(new Intent(Settings.ACTION_HOME_SETTINGS))));
        l.addView(Ui.text(this, "Android gibt Musik nur an Apps mit Benachrichtigungszugriff weiter. Benachrichtigungen werden nicht gelesen oder gespeichert.", 13, Ui.DIM));
    }

    // ---------- Zeitlimits ----------

    private static String pkg(String id) {
        return ComponentName.unflattenFromString(id).getPackageName();
    }

    private String label(String pkg) {
        for (String id : apps.keySet()) if (pkg(id).equals(pkg)) return apps.get(id);
        return Limits.name(pkg);
    }

    private void openLimits() {
        LinearLayout l = open("limits", "Zeitlimits", "App hinzufügen", this::addLimit);
        boolean on = LockService.enabled(this);
        l.addView(Ui.row(this, "Sperre", on ? "an" : "einschalten", () -> {
            if (!on) menu("Sperre einschalten", new String[] {"Eingabehilfe öffnen und „CJLauncher 2 Sperre“ einschalten", "Ist der Schalter grau? App-Info öffnen, dann ⋮ und „Eingeschränkte Einstellungen zulassen“"},
                i -> start(i == 0 ? new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));
        }));
        l.addView(Ui.row(this, "Jetzt", limits.state(), () -> {
            if (!limits.calendarAllowed()) requestPermissions(new String[] {Manifest.permission.READ_CALENDAR}, 1);
        }));
        for (String p : limits.packages()) l.addView(Ui.row(this, label(p), limits.describe(p), () -> editLimit(p, label(p))));
        if (on) l.addView(Ui.row(this, "Schutz vor dem Ausschalten", limits.protection(), () -> menu("Schutz aufheben",
            new String[] {limits.unlockAsked() ? "Doch nicht aufheben" : "In 24 Stunden aufheben"}, i -> {
                limits.askUnlock(!limits.unlockAsked());
                openLimits();
            })));
        l.addView(Ui.text(this, "Montag bis Freitag von 7 bis 19 Uhr sind die Apps frei und zählen nicht. Am Wochenende und an Tagen mit „Urlaub“ im Kalender gelten die Limits den ganzen Tag.\n\nStrenger gilt sofort, lockerer erst nach 24 Stunden.", 13, Ui.DIM));
    }

    private void addLimit() {
        List<String> ids = new ArrayList<>(), names = new ArrayList<>();
        for (String id : apps.keySet()) if (limits.allowed(this, pkg(id)) && !limits.packages().contains(pkg(id))) {
            ids.add(pkg(id));
            names.add(apps.get(id));
        }
        menu("App begrenzen", names.toArray(new String[0]), i -> editLimit(ids.get(i), names.get(i)));
    }

    private void editLimit(String pkg, String name) {
        if (!limits.allowed(this, pkg)) {
            say("Diese App lässt sich nicht begrenzen, damit du immer telefonieren und dein Handy einstellen kannst.");
            return;
        }
        int[] r = limits.rule(pkg);
        ask(name, new String[] {"Minuten pro Stunde (leer = kein Limit)", "Minuten am Tag (leer = kein Limit)"}, new String[] {r[0] == 0 ? "" : "" + r[0], r[1] == 0 ? "" : "" + r[1]}, v -> {
            int[] n = new int[2];
            for (int i = 0; i < 2; i++) {
                if (v[i].isEmpty()) continue;
                if (!v[i].matches("[0-9]{1,4}") || Integer.parseInt(v[i]) == 0) {
                    say("Bitte eine Zahl ab 1 eingeben oder leer lassen.");
                    return;
                }
                n[i] = Integer.parseInt(v[i]);
            }
            if (!limits.set(pkg, n[0], n[1])) say("Lockerer gilt erst in 24 Stunden.");
            openLimits();
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        month.refresh();
        if (code == 2) {
            JSONObject ok = waiting;
            waiting = null;
            if (ok != null && answer != null) enter(answer, ok);
            return;
        }
        if (!screen.equals("settings") && !screen.equals("limits")) return;
        // Nach zweimal „Nein“ fragt Android nicht mehr, dann hilft nur die App-Info
        if (results.length > 0 && results[0] != PackageManager.PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(names[0]))
            start(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
        if (screen.equals("limits")) openLimits();
        else openSettings();
    }

    // ---------- Ebene über den Seiten, Dialoge ----------

    private interface Got<T> {
        void take(T v);
    }

    private LinearLayout open(String name, String title, String extra, Runnable action) {
        screen = name;
        over.removeAllViews();
        LinearLayout l = Ui.box(this, true), head = Ui.box(this, false);
        head.addView(Ui.text(this, title, 24, Color.WHITE), Ui.lp(0, dp(52), 1));
        if (extra != null) {
            TextView t = Ui.tap(this, extra, 15, Ui.DIM, action);
            t.setPadding(0, 0, dp(18), 0);
            head.addView(t);
        }
        head.addView(Ui.tap(this, "Fertig", 15, Ui.DIM, this::close));
        l.addView(head);
        LinearLayout body = scroll(l);
        over.addView(l);
        over.setVisibility(View.VISIBLE);
        return body;
    }

    private LinearLayout scroll(LinearLayout parent) {
        ScrollView s = new ScrollView(this);
        s.setVerticalScrollBarEnabled(false);
        LinearLayout body = Ui.box(this, true);
        body.setPadding(0, 0, 0, dp(16));
        s.addView(body);
        parent.addView(s, Ui.lp(-1, 0, 1));
        return body;
    }

    private void close() {
        screen = "";
        over.setVisibility(View.GONE);
        over.removeAllViews();
        getSystemService(InputMethodManager.class).hideSoftInputFromWindow(root.getWindowToken(), 0);
    }

    private void menu(String title, String[] items, Got<Integer> then) {
        new AlertDialog.Builder(this).setTitle(title).setItems(items, (d, i) -> then.take(i)).show();
    }

    private void ask(String title, String[] hints, String[] values, Got<String[]> then) {
        LinearLayout l = Ui.box(this, true);
        l.setPadding(dp(24), dp(8), dp(24), 0);
        EditText[] e = new EditText[hints.length];
        for (int i = 0; i < hints.length; i++) {
            l.addView(Ui.text(this, hints[i], 13, Ui.DIM));
            l.addView(e[i] = input("", values[i]));
            e[i].setContentDescription(hints[i]);
        }
        AlertDialog d = new AlertDialog.Builder(this).setTitle(title).setView(l).setNegativeButton("Abbrechen", null).setPositiveButton("Speichern", (x, w) -> {
            String[] v = new String[e.length];
            for (int i = 0; i < v.length; i++) v[i] = e[i].getText().toString().trim();
            then.take(v);
        }).create();
        d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        d.show();
    }

    private EditText input(String hint, String value) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setText(value);
        e.setSingleLine(true);
        e.setTextSize(18);
        e.setMinHeight(dp(48));
        return e;
    }

    /** Mehrfachauswahl aus allen Apps; Gewähltes behält seine Reihenfolge. */
    private void pick(String title, List<String> chosen, int max, Got<List<String>> then) {
        List<String> ids = new ArrayList<>(apps.keySet()), now = new ArrayList<>(chosen);
        now.retainAll(ids);
        String[] names = apps.values().toArray(new String[0]);
        boolean[] on = new boolean[names.length];
        for (int i = 0; i < on.length; i++) on[i] = now.contains(ids.get(i));
        new AlertDialog.Builder(this).setTitle(title).setMultiChoiceItems(names, on, (d, i, yes) -> {
            if (!yes) now.remove(ids.get(i));
            else if (now.size() < max) now.add(ids.get(i));
            else {
                on[i] = false;
                ((AlertDialog) d).getListView().setItemChecked(i, false);
                say("Höchstens " + max + " Apps.");
            }
        }).setNegativeButton("Abbrechen", null).setPositiveButton("Speichern", (d, w) -> then.take(now)).show();
    }

    void start(Intent i) {
        try {
            startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            say("Dafür ist keine App installiert.");
        }
    }

    private void say(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    /** Seite 2 ist dunkler, damit der Kalender auf jedem Bild lesbar bleibt. */
    private void shade(float page) {
        float dim = store.p.getInt("dim", 20) / 100f;
        shade.setAlpha(dim + (Math.max(dim, 0.8f) - dim) * Math.min(1, page));
    }

    private int dp(float v) {
        return Ui.dp(this, v);
    }

    private static final class Pages extends PagerAdapter {
        private final View[] pages;

        Pages(View... pages) {
            this.pages = pages;
        }

        @Override
        public int getCount() {
            return pages.length;
        }

        @Override
        public Object instantiateItem(ViewGroup box, int i) {
            box.addView(pages[i]);
            return pages[i];
        }

        @Override
        public void destroyItem(ViewGroup box, int i, Object page) {
            box.removeView((View) page);
        }

        @Override
        public boolean isViewFromObject(View v, Object page) {
            return v == page;
        }
    }
}

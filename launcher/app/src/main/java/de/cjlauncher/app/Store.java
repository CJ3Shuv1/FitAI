package de.cjlauncher.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Alles, was man einstellt. Bleibt auf dem Handy. */
final class Store {
    static final int MAX_FAVS = 6;

    /** Gruppe in der App-Liste. */
    static final class Group {
        String name;
        final List<String> apps = new ArrayList<>();
    }

    /** Eintrag im Claude-Bereich; ohne Link öffnet er die Claude-App. */
    static final class Link {
        String name, note, url;

        Link(String name, String note, String url) {
            this.name = name;
            this.note = note;
            this.url = url;
        }
    }

    final SharedPreferences p;
    private final String first;

    Store(Context c) {
        p = c.getSharedPreferences("launcher", Context.MODE_PRIVATE);
        first = firstLinks(c);
    }

    /** Eigene Startliste aus assets/links.json; die Datei liegt nicht im Repo. */
    private static String firstLinks(Context c) {
        try (InputStream in = c.getAssets().open("links.json")) {
            byte[] b = new byte[in.available()];
            int n = in.read(b);
            return new String(b, 0, Math.max(n, 0), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "[]";
        }
    }

    /** null, solange nie etwas gewählt wurde. */
    List<String> favs() {
        String s = p.getString("favs", null);
        if (s == null) return null;
        List<String> l = new ArrayList<>();
        for (String x : s.split("\n")) if (!x.isEmpty()) l.add(x);
        return l;
    }

    void favs(List<String> l) {
        p.edit().putString("favs", String.join("\n", l)).apply();
    }

    List<Group> groups() {
        List<Group> l = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(p.getString("groups", "[]"));
            for (int i = 0; i < a.length(); i++) {
                Group g = new Group();
                g.name = a.getJSONObject(i).getString("name");
                JSONArray apps = a.getJSONObject(i).getJSONArray("apps");
                for (int k = 0; k < apps.length(); k++) g.apps.add(apps.getString(k));
                l.add(g);
            }
        } catch (JSONException e) {
            l.clear();
        }
        return l;
    }

    void groups(List<Group> l) {
        JSONArray a = new JSONArray();
        try {
            for (Group g : l) if (!g.apps.isEmpty()) a.put(new JSONObject().put("name", g.name).put("apps", new JSONArray(g.apps)));
        } catch (JSONException e) {
            return;
        }
        p.edit().putString("groups", a.toString()).apply();
    }

    /** Steckt die App in genau eine Gruppe; name null holt sie heraus. */
    void move(String app, String name) {
        List<Group> l = groups();
        Group target = null;
        for (Group g : l) {
            g.apps.remove(app);
            if (g.name.equalsIgnoreCase(name)) target = g;
        }
        if (name != null) {
            if (target == null) {
                target = new Group();
                target.name = name;
                l.add(target);
            }
            target.apps.add(app);
        }
        groups(l);
    }

    List<Link> links() {
        List<Link> l = new ArrayList<>();
        String s = p.getString("links", null);
        if (s == null) s = first;
        try {
            JSONArray a = new JSONArray(s);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                l.add(new Link(o.getString("name"), o.optString("note"), o.optString("url")));
            }
        } catch (JSONException e) {
            l.clear();
        }
        return l;
    }

    void links(List<Link> l) {
        JSONArray a = new JSONArray();
        try {
            for (Link x : l) a.put(new JSONObject().put("name", x.name).put("note", x.note).put("url", x.url));
        } catch (JSONException e) {
            return;
        }
        p.edit().putString("links", a.toString()).apply();
    }
}

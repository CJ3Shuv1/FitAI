package de.fitai.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

/** Die vier Claude-Kacheln: Name und Link, nur auf dem Handy gespeichert. */
final class ClaudeLinks {
    static final int COUNT = 4;
    private static final String[] ICONS = {"💶", "🃏", "✨", "📁"};
    private static final String[] NAMES = {"Finanzen", "Pokémon", "Fragen", ""};
    /** Ohne eigenen Link: Seite in FitAI oder ein neuer Chat. */
    private static final String[] FALLBACK = {"/finance", "/collection", "https://claude.ai/new", ""};

    private ClaudeLinks() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("claude", Context.MODE_PRIVATE);
    }

    static String icon(int i) {
        return ICONS[i];
    }

    static String name(Context c, int i) {
        return prefs(c).getString("name" + i, NAMES[i]);
    }

    static String link(Context c, int i) {
        return prefs(c).getString("link" + i, "");
    }

    /** Link nach Claude, Pfad in FitAI oder leer (Kachel bleibt weg). */
    static String target(Context c, int i) {
        if (name(c, i).isEmpty()) return "";
        String link = link(c, i);
        return link.isEmpty() ? FALLBACK[i] : link;
    }

    static void save(Context c, String[] names, String[] links) {
        SharedPreferences.Editor e = prefs(c).edit();
        for (int i = 0; i < COUNT; i++) e.putString("name" + i, names[i]).putString("link" + i, links[i]);
        e.apply();
    }

    /** Bereinigter Link, "" für leer, null wenn er nicht zu claude.ai gehört. */
    static String clean(String input) {
        String s = input.trim();
        if (s.isEmpty()) return "";
        if (!s.contains("://")) s = "https://" + s;
        Uri u = Uri.parse(s);
        boolean ok = "https".equalsIgnoreCase(u.getScheme())
            && ("claude.ai".equalsIgnoreCase(u.getHost()) || "www.claude.ai".equalsIgnoreCase(u.getHost()))
            && u.getUserInfo() == null;
        return ok ? s : null;
    }
}

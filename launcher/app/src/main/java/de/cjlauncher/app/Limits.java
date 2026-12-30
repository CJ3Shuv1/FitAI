package de.cjlauncher.app;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.CalendarContract;
import android.provider.Settings;
import android.telecom.TelecomManager;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Pattern;

/** Zeitlimits: Regeln, verbrauchte Zeit, freie Zeit. Eine Regel ist {Minuten je Stunde, Minuten je Tag}, 0 = kein Limit. */
final class Limits {
    static final int FROM = 7, TO = 19;
    private static final long DAY = 24 * 3600_000L;
    private static final Pattern VACATION = Pattern.compile("(?iu)(^|[^\\p{L}])urlaub($|[^\\p{L}])");
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("EEE H:mm", Locale.GERMAN);
    /** Paket, Name, Webseiten: dieselbe Uhr für App und Browser. */
    private static final String[][] KNOWN = {
        {"com.instagram.android", "Instagram", "instagram.com"}, {"com.google.android.youtube", "YouTube", "youtube.com", "youtu.be"},
        {"com.zhiliaoapp.musically", "TikTok", "tiktok.com"}, {"com.facebook.katana", "Facebook", "facebook.com"},
        {"com.twitter.android", "X", "x.com", "twitter.com"}, {"com.reddit.frontpage", "Reddit", "reddit.com"},
        {"com.snapchat.android", "Snapchat", "snapchat.com"}, {"com.netflix.mediaclient", "Netflix", "netflix.com"},
        {"tv.twitch.android.app", "Twitch", "twitch.tv"}, {"com.pinterest", "Pinterest", "pinterest.com", "pinterest.de"},
    };
    private static long calendarRead;

    private final Context c;
    final SharedPreferences p;

    Limits(Context c) {
        this.c = c.getApplicationContext();
        p = c.getSharedPreferences("limits", Context.MODE_PRIVATE);
        if (!p.contains("apps")) p.edit().putString("apps", "com.instagram.android\ncom.google.android.youtube")
            .putString("r:com.instagram.android", "10 90").putString("r:com.google.android.youtube", "0 90").apply();
    }

    long now() {
        return System.currentTimeMillis();
    }

    private LocalDateTime time() {
        return LocalDateTime.ofInstant(Instant.ofEpochMilli(now()), ZoneId.systemDefault());
    }

    private static String when(long ms) {
        return WHEN.format(Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()));
    }

    // ---------- Regeln ----------

    List<String> packages() {
        List<String> l = new ArrayList<>();
        for (String s : p.getString("apps", "").split("\n")) if (!s.isEmpty() && (limited(rule(s)) || p.contains("n:" + s))) l.add(s);
        return l;
    }

    private static boolean limited(int[] r) {
        return r[0] > 0 || r[1] > 0;
    }

    private static int[] read(String s) {
        String[] a = s.split(" ");
        return new int[] {Integer.parseInt(a[0]), Integer.parseInt(a[1])};
    }

    /** Die Regel, die jetzt gilt; ein fälliger Wunsch nach „lockerer“ wird dabei übernommen. */
    int[] rule(String pkg) {
        String wish = p.getString("n:" + pkg, null);
        if (wish != null && clockOk()) {
            int cut = wish.lastIndexOf(' ');
            if (now() >= Long.parseLong(wish.substring(cut + 1))) p.edit().putString("r:" + pkg, wish.substring(0, cut)).remove("n:" + pkg).apply();
        }
        return read(p.getString("r:" + pkg, "0 0"));
    }

    /** false, wenn ein Teil erst nach 24 Stunden gilt. */
    boolean set(String pkg, int hour, int day) {
        int[] old = rule(pkg), now = {strict(old[0], hour), strict(old[1], day)};
        SharedPreferences.Editor e = p.edit().putString("r:" + pkg, now[0] + " " + now[1]);
        String apps = p.getString("apps", "");
        if (!("\n" + apps + "\n").contains("\n" + pkg + "\n")) e.putString("apps", apps + "\n" + pkg);
        boolean done = now[0] == hour && now[1] == day;
        if (done) e.remove("n:" + pkg);
        else e.putString("n:" + pkg, hour + " " + day + " " + (now() + DAY));
        e.apply();
        return done;
    }

    private static int strict(int a, int b) {
        return a == 0 ? b : b == 0 ? a : Math.min(a, b);
    }

    boolean allowed(Context c, String pkg) {
        String dialer = c.getSystemService(TelecomManager.class) == null ? null : c.getSystemService(TelecomManager.class).getDefaultDialerPackage();
        return !pkg.equals(c.getPackageName()) && !pkg.equals(dialer) && !pkg.equals("com.android.settings") && !pkg.equals("com.android.phone");
    }

    static String name(String pkg) {
        for (String[] k : KNOWN) if (k[0].equals(pkg)) return k[1];
        return pkg;
    }

    /** Paket zur Webseite in der Adresszeile, sonst null. */
    static String site(String address) {
        String h = address.trim().toLowerCase(Locale.ROOT).replaceFirst("^https?://", "").replaceFirst("[/?#:].*$", "");
        for (String[] k : KNOWN) for (int i = 2; i < k.length; i++) if (h.equals(k[i]) || h.endsWith("." + k[i])) return k[0];
        return null;
    }

    // ---------- Freie Zeit ----------

    /** Von Hand gestellte Uhr: keine freie Zeit und kein neues Guthaben. */
    boolean clockOk() {
        return Settings.Global.getInt(c.getContentResolver(), Settings.Global.AUTO_TIME, 1) == 1
            && Settings.Global.getInt(c.getContentResolver(), Settings.Global.AUTO_TIME_ZONE, 1) == 1;
    }

    boolean calendarAllowed() {
        return c.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean workTime(LocalDateTime t) {
        DayOfWeek d = t.getDayOfWeek();
        return d != DayOfWeek.SATURDAY && d != DayOfWeek.SUNDAY && t.getHour() >= FROM && t.getHour() < TO;
    }

    boolean free() {
        return clockOk() && workTime(time()) && calendarAllowed() && !vacation();
    }

    /** Einmal als Urlaub erkannt, bleibt der Tag Urlaub, auch wenn der Termin gelöscht wird. */
    boolean vacation() {
        LocalDate today = time().toLocalDate();
        if (today.toString().equals(p.getString("vacation", ""))) return true;
        String key = "checked";
        long up = SystemClock.elapsedRealtime();
        if (today.toString().equals(p.getString(key, "")) && calendarRead > 0 && up - calendarRead < 60_000) return false;
        calendarRead = up;
        boolean yes = vacationOn(today);
        SharedPreferences.Editor e = p.edit().putString(key, today.toString());
        if (yes) e.putString("vacation", today.toString());
        e.apply();
        return yes;
    }

    /** Ganztägiger Termin oder einer ab vier Stunden mit dem Wort „Urlaub“ im Titel. */
    boolean vacationOn(LocalDate day) {
        ZoneId zone = ZoneId.systemDefault();
        long from = day.atStartOfDay(zone).toInstant().toEpochMilli(), to = day.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
        Uri.Builder u = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(u, from - DAY);
        ContentUris.appendId(u, to + DAY);
        String[] cols = {CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END, CalendarContract.Instances.ALL_DAY};
        try (Cursor q = c.getContentResolver().query(u.build(), cols, null, null, null)) {
            while (q != null && q.moveToNext()) {
                if (q.isNull(0) || !VACATION.matcher(q.getString(0)).find()) continue;
                long begin = q.getLong(1), end = q.getLong(2);
                if (q.getInt(3) == 1) {
                    // Ganztägige Termine stehen in UTC im Kalender
                    long utc = day.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli();
                    if (begin < utc + DAY && end > utc) return true;
                } else if (end - begin >= 4 * 3600_000L && begin < to && end > from) return true;
            }
        } catch (RuntimeException e) {
            return false;
        }
        return false;
    }

    // ---------- Verbrauch ----------

    private long used(String kind, String pkg) {
        String[] a = p.getString(kind + pkg, " 0").split(" ");
        return !clockOk() || a[0].equals(period(kind)) ? Long.parseLong(a[1]) : 0;
    }

    private String period(String kind) {
        LocalDateTime t = time();
        return kind.equals("h:") ? t.truncatedTo(ChronoUnit.HOURS).toString() : t.toLocalDate().toString();
    }

    void add(String pkg, long ms) {
        if (free() || !limited(rule(pkg))) return;
        SharedPreferences.Editor e = p.edit();
        for (String kind : new String[] {"h:", "d:"}) {
            String old = p.getString(kind + pkg, " 0").split(" ")[0];
            e.putString(kind + pkg, (clockOk() || old.isEmpty() ? period(kind) : old) + " " + (used(kind, pkg) + ms));
        }
        e.apply();
    }

    /** Millisekunden bis zur Sperre; Long.MAX_VALUE ohne Limit. */
    long left(String pkg) {
        int[] r = rule(pkg);
        long l = Long.MAX_VALUE;
        if (!limited(r) || free()) return l;
        if (r[0] > 0) l = r[0] * 60_000L - used("h:", pkg);
        if (r[1] > 0) l = Math.min(l, r[1] * 60_000L - used("d:", pkg));
        return Math.max(0, l);
    }

    /** Wann es weitergeht. */
    String again(String pkg) {
        if (!clockOk()) return "sobald die automatische Uhrzeit wieder an ist";
        LocalDateTime t = time();
        int[] r = rule(pkg);
        LocalDateTime next = t.toLocalDate().plusDays(1).atStartOfDay();
        if (r[1] == 0 || used("d:", pkg) < r[1] * 60_000L) next = t.truncatedTo(ChronoUnit.HOURS).plusHours(1);
        LocalDateTime work = t.toLocalDate().atTime(FROM, 0);
        if (t.isBefore(work) && work.isBefore(next) && workTime(work) && calendarAllowed() && !vacation()) next = work;
        return next.toLocalDate().equals(t.toLocalDate()) ? "ab " + next.getHour() + " Uhr" : "ab Mitternacht";
    }

    // ---------- Texte ----------

    String note(String pkg) {
        if (!limited(rule(pkg)) || !LockService.enabled(c)) return "";
        if (free()) return "frei bis " + TO + " Uhr";
        long l = left(pkg);
        return l == 0 ? again(pkg) : "noch " + (l + 59_999) / 60_000 + " Min";
    }

    String describe(String pkg) {
        String s = words(rule(pkg)), wish = p.getString("n:" + pkg, null);
        if (wish == null) return s;
        return s + "\n" + when(Long.parseLong(wish.substring(wish.lastIndexOf(' ') + 1))) + ": " + words(read(wish));
    }

    private static String words(int[] r) {
        if (!limited(r)) return "kein Limit";
        return (r[0] > 0 ? r[0] + " Min/Std" : "") + (r[0] > 0 && r[1] > 0 ? ", " : "") + (r[1] > 0 ? r[1] + " Min/Tag" : "");
    }

    String state() {
        if (!clockOk()) return "Automatische Uhrzeit einschalten";
        if (!calendarAllowed()) return "Limits gelten, Kalender erlauben";
        if (vacation()) return "Urlaub, Limits gelten";
        return free() ? "frei bis " + TO + " Uhr" : "Limits gelten";
    }

    // ---------- Schutz vor dem Ausschalten ----------

    /** Beginnt einen Tag nach dem ersten Einschalten, damit man bei Problemen noch herauskommt. */
    void started() {
        if (!p.contains("guard")) p.edit().putLong("guard", now() + DAY).apply();
    }

    boolean unlockAsked() {
        long u = p.getLong("unlock", 0);
        return u > 0 && now() < u + DAY;
    }

    void askUnlock(boolean yes) {
        p.edit().putLong("unlock", yes ? now() + DAY : 0).apply();
    }

    boolean guarded() {
        if (now() < p.getLong("guard", Long.MAX_VALUE) && clockOk()) return false;
        long u = p.getLong("unlock", 0);
        return !clockOk() || u == 0 || now() < u || now() >= u + DAY;
    }

    String protection() {
        long g = p.getLong("guard", 0), u = p.getLong("unlock", 0);
        if (now() < g) return "ab " + when(g);
        if (!unlockAsked()) return "an";
        return now() < u ? "aus ab " + when(u) : "aus bis " + when(u + DAY);
    }
}

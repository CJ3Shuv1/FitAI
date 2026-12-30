package de.cjlauncher.app;

import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.json.JSONObject;

/** Trägt Termine in den Kalender auf dem Handy ein; Google gleicht ihn von dort ab. */
final class Events {
    private Events() {}

    private static ContentValues values(JSONObject e) {
        LocalDate from = LocalDate.parse(e.optString("von")), to = LocalDate.parse(e.optString("bis"));
        String time = e.isNull("uhrzeit") ? null : e.optString("uhrzeit"), repeat = e.isNull("wiederholung") ? null : e.optString("wiederholung");
        ContentValues v = new ContentValues();
        v.put(CalendarContract.Events.TITLE, e.optString("titel"));
        ZoneId zone = time == null ? ZoneOffset.UTC : ZoneId.systemDefault();
        long start = from.atTime(time == null ? LocalTime.MIDNIGHT : LocalTime.parse(time)).atZone(zone).toInstant().toEpochMilli();
        v.put(CalendarContract.Events.DTSTART, start);
        v.put(CalendarContract.Events.EVENT_TIMEZONE, time == null ? "UTC" : zone.getId());
        v.put(CalendarContract.Events.ALL_DAY, time == null ? 1 : 0);
        if (repeat != null) {
            String f = repeat.equals("tag") ? "DAILY" : repeat.equals("woche") ? "WEEKLY" : repeat.equals("monat") ? "MONTHLY" : "YEARLY";
            v.put(CalendarContract.Events.RRULE, "FREQ=" + f);
            // Serien verlangen eine Dauer statt eines Endes
            v.put(CalendarContract.Events.DURATION, time == null ? "P1D" : "PT1H");
        } else v.put(CalendarContract.Events.DTEND, time == null ? to.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() : start + 3600_000);
        return v;
    }

    /** Hauptkalender von Google, sonst der erste beschreibbare; -1 ohne. */
    private static long calendar(Context c) {
        String[] cols = {CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.VISIBLE};
        long best = -1;
        int points = -1;
        try (Cursor q = c.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, cols,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=" + CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR, null, null)) {
            while (q != null && q.moveToNext()) {
                int n = ("com.google".equals(q.getString(1)) ? 4 : 0) + (q.getInt(2) == 1 ? 2 : 0) + (q.getInt(3) == 1 ? 1 : 0);
                if (n > points) {
                    points = n;
                    best = q.getLong(0);
                }
            }
        }
        return best;
    }

    /** null, wenn es nicht ging. */
    static Uri add(Context c, JSONObject e) {
        try {
            long id = calendar(c);
            if (id < 0) return null;
            ContentValues v = values(e);
            v.put(CalendarContract.Events.CALENDAR_ID, id);
            return c.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
        } catch (RuntimeException x) {
            return null;
        }
    }

    static void remove(Context c, Uri u) {
        try {
            c.getContentResolver().delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, ContentUris.parseId(u)), null, null);
        } catch (RuntimeException x) {
            // Schon weg oder kein Zugriff mehr
        }
    }

    /** Ohne Erlaubnis: ausgefülltes Formular in der Kalender-App. */
    static Intent form(JSONObject e) {
        ContentValues v = values(e);
        Intent i = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, v.getAsString(CalendarContract.Events.TITLE))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, v.getAsLong(CalendarContract.Events.DTSTART))
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, v.getAsInteger(CalendarContract.Events.ALL_DAY) == 1);
        if (v.containsKey(CalendarContract.Events.DTEND)) i.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, v.getAsLong(CalendarContract.Events.DTEND));
        if (v.containsKey(CalendarContract.Events.RRULE)) i.putExtra(CalendarContract.Events.RRULE, v.getAsString(CalendarContract.Events.RRULE));
        return i;
    }
}

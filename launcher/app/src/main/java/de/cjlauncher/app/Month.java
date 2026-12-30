package de.cjlauncher.app;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.provider.CalendarContract;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Monat mit Punkten an Tagen mit Terminen; ein Tipp öffnet die Kalender-App. */
final class Month extends LinearLayout {
    private static final DateTimeFormatter TITLE = DateTimeFormatter.ofPattern("LLLL yyyy", Locale.GERMAN),
        SPOKEN = DateTimeFormatter.ofPattern("EEEE, d. MMMM", Locale.GERMAN);
    private final MainActivity a;
    private final TextView title;
    private final LinearLayout grid;
    private int offset;
    private int request;

    Month(MainActivity a) {
        super(a);
        this.a = a;
        setOrientation(VERTICAL);
        LinearLayout head = Ui.box(a, false);
        title = Ui.tap(a, "", 20, Color.WHITE, () -> show(0));
        head.addView(title, Ui.lp(0, -2, 1));
        TextView back = Ui.tap(a, "‹", 24, Color.WHITE, () -> show(offset - 1)), next = Ui.tap(a, "›", 24, Color.WHITE, () -> show(offset + 1));
        back.setContentDescription("Voriger Monat");
        next.setContentDescription("Nächster Monat");
        back.setGravity(Gravity.CENTER);
        next.setGravity(Gravity.CENTER);
        head.addView(back);
        head.addView(next);
        addView(head);
        grid = Ui.box(a, true);
        addView(grid, Ui.lp(-1, 0, 1));
    }

    void show(int newOffset) {
        offset = newOffset;
        YearMonth m = YearMonth.now().plusMonths(offset);
        title.setText(TITLE.format(m));
        LocalDate first = m.atDay(1), start = first.minusDays(first.getDayOfWeek().getValue() - 1);
        int weeks = (int) Math.ceil((first.getDayOfWeek().getValue() - 1 + m.lengthOfMonth()) / 7.0);
        draw(m, start, weeks, new HashSet<>());
        if (a.checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) return;
        int id = ++request;
        Context app = a.getApplicationContext();
        new Thread(() -> {
            Set<LocalDate> days = events(app, start, start.plusWeeks(weeks));
            post(() -> {
                if (id == request) draw(m, start, weeks, days);
            });
        }).start();
    }

    void refresh() {
        show(offset);
    }

    static Set<LocalDate> events(Context c, LocalDate from, LocalDate to) {
        Set<LocalDate> days = new HashSet<>();
        ZoneId zone = ZoneId.systemDefault();
        android.net.Uri.Builder u = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(u, from.atStartOfDay(zone).toInstant().toEpochMilli());
        ContentUris.appendId(u, to.atStartOfDay(zone).toInstant().toEpochMilli());
        String[] cols = {CalendarContract.Instances.BEGIN, CalendarContract.Instances.END, CalendarContract.Instances.ALL_DAY};
        try (Cursor q = c.getContentResolver().query(u.build(), cols, CalendarContract.Instances.VISIBLE + "=1", null, null)) {
            while (q != null && q.moveToNext()) {
                // Ganztägige Termine stehen in UTC im Kalender
                ZoneId z = q.getInt(2) == 1 ? ZoneOffset.UTC : zone;
                LocalDate d = Instant.ofEpochMilli(q.getLong(0)).atZone(z).toLocalDate(),
                    last = Instant.ofEpochMilli(Math.max(q.getLong(0), q.getLong(1) - 1)).atZone(z).toLocalDate();
                for (; !d.isAfter(last) && d.isBefore(to); d = d.plusDays(1)) days.add(d);
            }
        } catch (RuntimeException e) {
            // Manche Hersteller sperren den Kalender trotz Erlaubnis: dann eben ohne Punkte
        }
        return days;
    }

    private void draw(YearMonth m, LocalDate start, int weeks, Set<LocalDate> events) {
        grid.removeAllViews();
        LinearLayout names = Ui.box(a, false);
        for (String s : new String[] {"Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"}) {
            TextView t = Ui.text(a, s, 13, Ui.DIM);
            t.setGravity(Gravity.CENTER);
            names.addView(t, Ui.lp(0, -2, 1));
        }
        grid.addView(names);
        LocalDate today = LocalDate.now();
        for (int w = 0; w < weeks; w++) {
            LinearLayout row = Ui.box(a, false);
            for (int i = 0; i < 7; i++) {
                LocalDate d = start.plusDays(w * 7L + i);
                Day v = new Day(a, d.equals(today), events.contains(d));
                Ui.style(v, 16, d.equals(today) ? Color.BLACK : YearMonth.from(d).equals(m) ? Color.WHITE : 0x70FFFFFF);
                v.setText(String.valueOf(d.getDayOfMonth()));
                v.setGravity(Gravity.CENTER);
                v.setContentDescription(SPOKEN.format(d) + (events.contains(d) ? ", Termin" : ""));
                v.setOnClickListener(x -> open(d));
                row.addView(v, Ui.lp(0, -1, 1));
            }
            grid.addView(row, Ui.lp(-1, 0, 1));
        }
    }

    private void open(LocalDate d) {
        long noon = d.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        a.start(new Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(CalendarContract.CONTENT_URI.buildUpon().appendPath("time").build(), noon)));
    }

    /** Kreis für heute, Punkt für Termine. */
    private static final class Day extends TextView {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final boolean today, event;

        Day(Context c, boolean today, boolean event) {
            super(c);
            this.today = today;
            this.event = event;
            paint.setColor(Color.WHITE);
        }

        @Override
        protected void onDraw(Canvas c) {
            float x = getWidth() / 2f, y = getHeight() / 2f, r = Ui.dp(getContext(), 16);
            if (today) c.drawCircle(x, y, r, paint);
            if (event) c.drawCircle(x, Math.min(y + r + Ui.dp(getContext(), 4), getHeight() - Ui.dp(getContext(), 2)), Ui.dp(getContext(), 2), paint);
            super.onDraw(c);
        }
    }
}

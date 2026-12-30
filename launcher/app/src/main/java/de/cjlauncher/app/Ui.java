package de.cjlauncher.app;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Bausteine: Text, Zeile, Spalte. */
final class Ui {
    static final int DIM = 0xB8FFFFFF, LINE = 0x26FFFFFF;

    private Ui() {}

    static int dp(Context c, float v) {
        return Math.round(v * c.getResources().getDisplayMetrics().density);
    }

    static LinearLayout box(Context c, boolean vertical) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        return l;
    }

    static <T extends TextView> T style(T t, float sp, int color) {
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER_VERTICAL);
        t.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        return t;
    }

    static TextView text(Context c, CharSequence s, float sp, int color) {
        TextView t = style(new TextView(c), sp, color);
        t.setText(s);
        return t;
    }

    static TextView tap(Context c, CharSequence s, float sp, int color, Runnable r) {
        TextView t = text(c, s, sp, color);
        t.setMinHeight(dp(c, 48));
        t.setMinWidth(dp(c, 48));
        press(t, r);
        return t;
    }

    static void press(View v, Runnable r) {
        v.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), null, new ColorDrawable(Color.WHITE)));
        v.setOnClickListener(x -> r.run());
    }

    /** Zeile mit Text links und kleinem Hinweis rechts. */
    static LinearLayout row(Context c, CharSequence s, CharSequence note, Runnable r) {
        LinearLayout l = box(c, false);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setMinimumHeight(dp(c, 48));
        TextView t = text(c, s, 17, Color.WHITE);
        t.setMaxLines(2);
        t.setEllipsize(TextUtils.TruncateAt.END);
        l.addView(t, new LinearLayout.LayoutParams(0, -2, 1));
        if (note != null && note.length() > 0) l.addView(text(c, note, 14, DIM));
        press(l, r);
        return l;
    }

    static LinearLayout.LayoutParams lp(int w, int h, float weight) {
        return new LinearLayout.LayoutParams(w, h, weight);
    }
}
